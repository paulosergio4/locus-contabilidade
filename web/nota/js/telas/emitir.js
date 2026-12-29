/**
 * Emitir nota: passo a passo com uma pergunta simples por tela, para quem nunca emitiu.
 *   1. Serviço ou produto? (só para quem vende produto)
 *   2. Para quem foi?
 *   3. O que você fez (ou vendeu)?
 *   4. Quanto você cobrou?
 *   5. Confere e emite. A parte técnica (código do serviço, cidade, regime) o app preenche.
 * "Emitir de novo" (#/emitir/<id da nota>) já abre no passo 5, com tudo igual à nota antiga.
 */
import { CONFIG } from "../../../compartilhado/js/config.js";
import {
  centavosDeTexto,
  cnpjValido,
  cpfValido,
  documentoBR,
  reais,
  soDigitos,
} from "../../../compartilhado/js/formatos.js";
import { html, pintar } from "../../../compartilhado/js/html.js";
import { avisar, comCarregando } from "../../../compartilhado/js/ui.js";
import { attrs, campo } from "../../../app/js/componentes.js";
import { db, mensagemDeErro } from "../banco.js";
import { fraseDaNota, nomeDoTipo, pedidoDeNovo, totalDosItens } from "../calculo.js";
import { carregarSaldo, contaId, ehGestor, estado, planoEmpresa, semSaldo } from "../estado.js";
import { abrirPacotes } from "../pacotes.js";
import { abrirAutorizacao, podeEmitir } from "../procuracao.js";
import { buscarCnpj } from "../receita.js";
import { sugerirServico } from "../servicos.js";

/**
 * @typedef {import("../../../tipos").NotaCliente} NotaCliente
 * @typedef {import("../../../tipos").NotaItemCadastro} NotaItemCadastro
 * @typedef {import("../../../tipos").NotaItem} NotaItem
 * @typedef {import("../../../tipos").NotaTomador} NotaTomador
 * @typedef {import("../../../tipos").NotaEmitida} NotaEmitida
 * @typedef {"tipo" | "cliente" | "oque" | "valor" | "conferir" | "pronta"} Passo
 */

/** O pedido sendo montado. Fica aqui enquanto a pessoa anda pelos passos. */
const pedido = {
  /** @type {Passo} */
  passo: "cliente",
  /** @type {"servico" | "produto"} */
  tipo: "servico",
  /** @type {string | null} */
  cliente_id: null,
  /** @type {NotaTomador} */
  tomador: {},
  /** @type {NotaItem} */
  item: { descricao: "", quantidade: 1, valor_unitario_centavos: 0 },
  /** O item veio do cadastro de serviços e produtos? */
  itemDoCadastro: false,
  /** @type {string | null} */
  descricao: null,
  /** @type {string | null} */
  refeita_de: null,
  guardarCliente: true,
  guardarItem: true,
  /** @type {string | null} */
  notaPronta: null,
  /** Cliente novo sendo digitado (para não abrir o formulário vazio de novo). */
  clienteNovo: false,
};

/** Dados carregados ao abrir a tela. */
const base = {
  /** @type {NotaCliente[]} */
  clientes: [],
  /** @type {NotaItemCadastro[]} */
  itens: [],
  primeira: false,
};

/** Quem vende produto vê a primeira pergunta (serviço ou produto). */
const perguntaTipo = () => planoEmpresa() && Boolean(estado.empresa?.vende_produto);

/** @returns {Passo[]} */
function passosDoPedido() {
  return /** @type {Passo[]} */ ([
    ...(perguntaTipo() ? ["tipo"] : []),
    "cliente",
    "oque",
    "valor",
    "conferir",
  ]);
}

function recomecar() {
  Object.assign(pedido, {
    passo: perguntaTipo() ? "tipo" : "cliente",
    tipo: "servico",
    cliente_id: null,
    tomador: {},
    item: { descricao: "", quantidade: 1, valor_unitario_centavos: 0 },
    itemDoCadastro: false,
    descricao: null,
    refeita_de: null,
    guardarCliente: true,
    guardarItem: true,
    notaPronta: null,
    clienteNovo: false,
  });
}

/** Código do serviço que vai na nota: o do item, o padrão da empresa ou o sugerido pela atividade. */
function codigoDoServico() {
  return (
    pedido.item.servico_codigo ||
    estado.empresa?.servico_codigo ||
    sugerirServico(estado.empresa?.cnae)?.codigo ||
    null
  );
}

/** Barrinhas de progresso no topo. */
function progresso() {
  const passos = passosDoPedido();
  const atual = passos.indexOf(pedido.passo);
  return html`<div class="passos" aria-label="Passo ${atual + 1} de ${passos.length}">
    ${passos.map((_, i) => html`<i class="${i <= atual ? "feito" : ""}"></i>`)}
  </div>`;
}

/** Botão de voltar um passo (ou sair do passo a passo no primeiro). */
function voltar() {
  const passos = passosDoPedido();
  const i = passos.indexOf(pedido.passo);
  return i > 0
    ? html`<button type="button" class="link" data-acao="voltar">Voltar</button>`
    : html`<button type="button" class="link" data-ir="inicio">Cancelar</button>`;
}

/* --------------------------------------------------------------- passos */

function telaTipo() {
  return html`${progresso()}
    <h2 class="pergunta">O que você vai emitir?</h2>
    <div class="opcoes">
      <button type="button" class="opcao" data-acao="tipo" data-valor="servico">
        <b>Nota de serviço</b><span>Você fez um trabalho para alguém: conserto, aula, corte, consultoria…</span>
      </button>
      <button type="button" class="opcao" data-acao="tipo" data-valor="produto">
        <b>Nota de produto</b><span>Você vendeu uma mercadoria.</span>
      </button>
    </div>
    ${voltar()}`;
}

function telaCliente() {
  const titulo = pedido.tipo === "produto" ? "Para quem você vendeu?" : "Para quem foi o serviço?";
  if (pedido.clienteNovo || !base.clientes.length) {
    return html`${progresso()}
      <h2 class="pergunta">${titulo}</h2>
      <form id="form-cliente" novalidate>
        ${campo({
          nome: "documento",
          rotulo: "CPF ou CNPJ do cliente",
          obrigatorio: pedido.tipo === "produto",
          modo: "numeric",
          valor: pedido.tomador.documento ? documentoBR(pedido.tomador.documento) : null,
        })}
        ${campo({ nome: "nome", rotulo: "Nome do cliente", obrigatorio: true, max: 200, valor: pedido.tomador.nome })}
        ${campo({ nome: "telefone", rotulo: "WhatsApp do cliente", modo: "tel", max: 30, dica: "para mandar a nota", valor: pedido.tomador.telefone })}
        ${campo({ nome: "email", rotulo: "E-mail do cliente", tipo: "email", modo: "email", max: 200, valor: pedido.tomador.email })}
        <button class="btn" type="submit">Continuar</button>
        <p class="erro-form" role="alert"></p>
      </form>
      ${
        pedido.tipo === "servico"
          ? html`<button type="button" class="btn ghost" data-acao="sem-cpf">O cliente não quis dar o CPF</button>`
          : ""
      }
      ${base.clientes.length ? html`<button type="button" class="link" data-acao="lista-clientes">Escolher um cliente já cadastrado</button>` : ""}
      ${voltar()}`;
  }
  return html`${progresso()}
    <h2 class="pergunta">${titulo}</h2>
    ${base.clientes.length > 5 ? campo({ nome: "busca", rotulo: "Procurar cliente", dica: "nome ou CPF/CNPJ" }) : ""}
    <div class="opcoes" id="lista-clientes">
      <button type="button" class="opcao" data-acao="cliente-novo"><b>+ Cliente novo</b><span>Cadastrar agora</span></button>
      ${base.clientes.map(
        (c) =>
          html`<button type="button" class="opcao" data-acao="cliente" data-valor="${c.id}" data-busca="${`${c.nome} ${c.documento ?? ""}`.toLowerCase()}">
            <b>${c.nome}</b><span>${c.documento ? documentoBR(c.documento) : "sem CPF/CNPJ"}</span>
          </button>`,
      )}
      ${
        pedido.tipo === "servico"
          ? html`<button type="button" class="opcao" data-acao="sem-cpf"><b>Cliente não quis dar o CPF</b><span>A nota sai sem identificar o cliente</span></button>`
          : ""
      }
    </div>
    ${voltar()}`;
}

function telaOque() {
  const doTipo = base.itens.filter((i) => i.tipo === pedido.tipo && i.ativo);
  const produto = pedido.tipo === "produto";
  const sugestao = !produto && !pedido.item.descricao ? (estado.empresa?.servico_descricao ?? "") : "";
  return html`${progresso()}
    <h2 class="pergunta">${produto ? "O que você vendeu?" : "O que você fez?"}</h2>
    <p class="s">${produto ? "Escreva o nome do produto." : "Escreva do jeito que o cliente entende. Ex.: Corte de cabelo, Conserto da geladeira."}</p>
    ${
      doTipo.length
        ? html`<div class="opcoes">
          ${doTipo.map(
            (i) =>
              html`<button type="button" class="opcao" data-acao="item" data-valor="${i.id}">
                <b>${i.descricao}</b><span>${i.valor_centavos ? reais(i.valor_centavos) : "valor na hora"}</span>
              </button>`,
          )}
        </div>
        <h3 class="sec">Ou escreva outro</h3>`
        : ""
    }
    <form id="form-oque" novalidate>
      ${campo({ nome: "descricao", rotulo: produto ? "Produto" : "Serviço", obrigatorio: true, max: 300, valor: pedido.item.descricao || sugestao })}
      ${
        produto
          ? campo({
              nome: "ncm",
              rotulo: "Código NCM (8 números)",
              obrigatorio: true,
              modo: "numeric",
              max: 10,
              dica: "está na nota de compra do fornecedor",
              valor: pedido.item.ncm,
            })
          : ""
      }
      <button class="btn" type="submit">Continuar</button>
      <p class="erro-form" role="alert"></p>
    </form>
    ${voltar()}`;
}

function telaValor() {
  const produto = pedido.tipo === "produto";
  const valor = pedido.item.valor_unitario_centavos
    ? reais(pedido.item.valor_unitario_centavos).replace("R$ ", "")
    : null;
  return html`${progresso()}
    <h2 class="pergunta">${produto ? "Quanto custou?" : "Quanto você cobrou?"}</h2>
    <p class="s">${pedido.item.descricao}</p>
    <form id="form-valor" novalidate>
      ${produto ? campo({ nome: "quantidade", rotulo: "Quantidade", obrigatorio: true, modo: "decimal", valor: String(pedido.item.quantidade) }) : ""}
      <div class="valor-grande">
        ${campo({ nome: "valor", rotulo: produto ? "Preço de cada um (R$)" : "Valor (R$)", obrigatorio: true, modo: "decimal", dica: "0,00", valor })}
      </div>
      <button class="btn" type="submit">Continuar</button>
      <p class="erro-form" role="alert"></p>
    </form>
    ${voltar()}`;
}

function telaConferir() {
  const empresa = estado.empresa;
  const codigo = pedido.tipo === "servico" ? codigoDoServico() : null;
  const nota = { tipo: pedido.tipo, tomador: pedido.tomador, itens: [pedido.item] };
  return html`${progresso()}
    <h2 class="pergunta">${estado.emissaoAberta ? "Confira e emita" : "Confira a nota"}</h2>
    <div class="resumo">
      <p class="frase">${fraseDaNota(nota)}</p>
      <div class="total">${reais(totalDosItens(nota.itens))}</div>
    </div>
    <details class="tecnico">
      <summary>O que o app preencheu para você</summary>
      <p>Tipo: ${nomeDoTipo(pedido.tipo)}${pedido.tipo === "servico" ? " eletrônica (padrão nacional)" : " eletrônica (NF-e)"}</p>
      <p>Cidade: ${empresa?.municipio ?? "—"}${empresa?.uf ? ` / ${empresa.uf}` : ""}</p>
      <p>
        Imposto:
        ${empresa?.regime === "mei" ? "já pago no DAS do MEI, não é cobrado na nota" : "calculado pelo Simples Nacional (vem no DAS)"}
      </p>
      ${pedido.tipo === "servico" ? html`<p>Código do serviço: ${codigo ?? "a definir"} (lista da LC 116)</p>` : html`<p>NCM: ${pedido.item.ncm}</p>`}
      <p>Campos da reforma tributária (IBS e CBS): preenchidos pelo emissor.</p>
    </details>
    ${
      pedido.tipo === "servico" && !codigo
        ? html`<form id="form-codigo" novalidate>
          ${campo({ nome: "codigo", rotulo: "Código do serviço (ex.: 06.01)", obrigatorio: true, max: 5, modo: "decimal" })}
        </form>
        <p class="s">
          Não sabe? <a href="https://wa.me/${CONFIG.whatsapp}" rel="noopener">Fale com a Lócus</a> que a gente descobre
          com você. Depois o app lembra sozinho.
        </p>`
        : ""
    }
    ${
      estado.emissaoAberta && pedido.clienteNovo && pedido.tomador.nome
        ? html`<label class="marcar"><input type="checkbox" id="guardar-cliente" ${attrs({ checked: pedido.guardarCliente })} /> Guardar este cliente para a próxima</label>`
        : ""
    }
    ${
      estado.emissaoAberta && !pedido.itemDoCadastro && !pedido.refeita_de
        ? html`<label class="marcar"><input type="checkbox" id="guardar-item" ${attrs({ checked: pedido.guardarItem })} /> Guardar "${pedido.item.descricao}" para a próxima</label>`
        : ""
    }
    ${
      estado.emissaoAberta && semSaldo()
        ? html`<div class="aviso ruim">
              <b>Suas notas acabaram</b>
              Compre um pacote para emitir esta nota. Ela fica guardada aqui enquanto isso.
            </div>
            <button type="button" class="btn" data-acao="pacotes">Comprar notas</button>`
        : estado.emissaoAberta
          ? html`<button type="button" class="btn emitir" id="emitir">Emitir nota</button>
            <p class="erro-form" role="alert" id="erro-emitir"></p>`
          : html`<div class="aviso">
              <b>Assim fica a sua nota</b>
              Por enquanto é só uma demonstração: esta nota não foi guardada nem enviada ao governo e não vale como nota
              fiscal. A emissão de verdade abre no lançamento, no começo de 2027, e a gente avisa você pelo WhatsApp.
            </div>
            <button type="button" class="btn" data-ir="inicio">Voltar ao início</button>`
    }
    ${pedido.refeita_de ? html`<button type="button" class="link" data-acao="mudar">Mudar alguma coisa</button>` : voltar()}`;
}

function telaPronta() {
  return html`<h2 class="pergunta">Pronto, nota enviada!</h2>
    <div class="aviso">
      <b>A prefeitura (ou a Sefaz) confere a nota em alguns segundos.</b>
      Assim que ela for aceita, aparece como "Emitida" na lista, com o PDF para mandar ao cliente. Se algo estiver
      errado, o app explica o que corrigir.
    </div>
    <button type="button" class="btn" data-ir="notas/${pedido.notaPronta ?? ""}">Ver a nota</button>
    <div class="sp"></div>
    <button type="button" class="btn ghost" data-acao="outra">Emitir outra</button>`;
}

const TELAS = {
  tipo: telaTipo,
  cliente: telaCliente,
  oque: telaOque,
  valor: telaValor,
  conferir: telaConferir,
  pronta: telaPronta,
};

/* --------------------------------------------------------------- ações */

/** @param {Passo} passo */
function irPara(passo) {
  pedido.passo = passo;
  const raiz = /** @type {HTMLElement} */ (document.getElementById("view"));
  pintar(raiz, TELAS[passo]());
  ligarFormularios(raiz);
  window.scrollTo({ top: 0 });
  /** @type {HTMLElement | null} */ (raiz.querySelector("input:not([type=checkbox]), .opcao"))?.focus();
}

function proximo() {
  const passos = passosDoPedido();
  irPara(passos[passos.indexOf(pedido.passo) + 1] ?? "conferir");
}

/**
 * @param {HTMLFormElement} form
 * @param {string} texto
 */
function erroNo(form, texto) {
  /** @type {HTMLElement} */ (form.querySelector(".erro-form")).textContent = texto;
}

/** Lê um campo do formulário como texto. @param {HTMLFormElement} form @param {string} nome */
const valorDe = (form, nome) => String(new FormData(form).get(nome) ?? "").trim();

/** Liga os formulários do passo atual. @param {HTMLElement} raiz */
function ligarFormularios(raiz) {
  const formCliente = /** @type {HTMLFormElement | null} */ (raiz.querySelector("#form-cliente"));
  if (formCliente) {
    // CNPJ digitado: busca o nome na Receita para a pessoa não precisar digitar.
    formCliente.querySelector('[name="documento"]')?.addEventListener("change", async (e) => {
      const doc = soDigitos(/** @type {HTMLInputElement} */ (e.target).value);
      const nome = /** @type {HTMLInputElement} */ (formCliente.querySelector('[name="nome"]'));
      if (doc.length !== 14 || !cnpjValido(doc) || nome.value) return;
      const achou = await buscarCnpj(doc);
      if (achou && !nome.value) nome.value = achou.nome_fantasia || achou.razao_social;
    });
    formCliente.addEventListener("submit", (e) => {
      e.preventDefault();
      const doc = soDigitos(valorDe(formCliente, "documento"));
      const nome = valorDe(formCliente, "nome");
      if (doc && !(doc.length === 14 ? cnpjValido(doc) : cpfValido(doc)))
        return erroNo(formCliente, "Confira o CPF ou CNPJ.");
      if (pedido.tipo === "produto" && !doc)
        return erroNo(formCliente, "Na nota de produto o CPF ou CNPJ é obrigatório.");
      if (nome.length < 2) return erroNo(formCliente, "Escreva o nome do cliente.");
      pedido.cliente_id = null;
      pedido.clienteNovo = true;
      pedido.tomador = {
        nome,
        documento: doc || undefined,
        telefone: soDigitos(valorDe(formCliente, "telefone")) || null,
        email: valorDe(formCliente, "email").toLowerCase() || null,
      };
      proximo();
    });
  }

  const busca = /** @type {HTMLInputElement | null} */ (raiz.querySelector('input[name="busca"]'));
  busca?.addEventListener("input", () => {
    const termo = busca.value.toLowerCase().trim();
    raiz.querySelectorAll("#lista-clientes [data-busca]").forEach((b) => {
      /** @type {HTMLElement} */ (b).hidden =
        Boolean(termo) && !String(/** @type {HTMLElement} */ (b).dataset.busca).includes(termo);
    });
  });

  const formOque = /** @type {HTMLFormElement | null} */ (raiz.querySelector("#form-oque"));
  formOque?.addEventListener("submit", (e) => {
    e.preventDefault();
    const descricao = valorDe(formOque, "descricao");
    if (descricao.length < 2)
      return erroNo(
        formOque,
        pedido.tipo === "produto" ? "Escreva o nome do produto." : "Escreva o que você fez.",
      );
    if (pedido.tipo === "produto") {
      const ncm = soDigitos(valorDe(formOque, "ncm"));
      if (ncm.length !== 8)
        return erroNo(formOque, "O NCM tem 8 números. Ele está na nota de compra do fornecedor.");
      pedido.item.ncm = ncm;
    }
    if (descricao !== pedido.item.descricao) pedido.itemDoCadastro = false;
    pedido.item.descricao = descricao;
    proximo();
  });

  const formValor = /** @type {HTMLFormElement | null} */ (raiz.querySelector("#form-valor"));
  formValor?.addEventListener("submit", (e) => {
    e.preventDefault();
    const centavos = centavosDeTexto(valorDe(formValor, "valor"));
    const quantidade =
      pedido.tipo === "produto" ? Number(valorDe(formValor, "quantidade").replace(",", ".")) : 1;
    if (!centavos || centavos <= 0) return erroNo(formValor, "Digite o valor. Ex.: 150,00");
    if (!(quantidade > 0)) return erroNo(formValor, "A quantidade precisa ser maior que zero.");
    pedido.item.valor_unitario_centavos = centavos;
    pedido.item.quantidade = quantidade;
    proximo();
  });
}

/** Guarda cliente e item (se a pessoa quis), depois pede a nota. */
async function emitir() {
  const conta = contaId();
  const caixaCodigo = /** @type {HTMLInputElement | null} */ (
    document.querySelector('#form-codigo [name="codigo"]')
  );
  if (pedido.tipo === "servico") {
    const codigo = caixaCodigo ? caixaCodigo.value.trim() : codigoDoServico();
    if (!codigo || !/^\d{2}\.\d{2}$/.test(codigo))
      throw new Error("Escreva o código do serviço no formato 00.00 (ex.: 06.01).");
    pedido.item.servico_codigo = codigo;
    // A empresa ainda não tinha código padrão: guarda para as próximas notas.
    if (caixaCodigo && estado.empresa) {
      await db().from("nota_empresas").update({ servico_codigo: codigo }).eq("conta_id", conta);
      estado.empresa.servico_codigo = codigo;
    }
  }
  pedido.guardarCliente =
    /** @type {HTMLInputElement | null} */ (document.getElementById("guardar-cliente"))?.checked ?? false;
  pedido.guardarItem =
    /** @type {HTMLInputElement | null} */ (document.getElementById("guardar-item"))?.checked ?? false;

  if (pedido.clienteNovo && pedido.guardarCliente && pedido.tomador.nome) {
    const { data, error } = await db()
      .from("nota_clientes")
      .insert({
        conta_id: conta,
        nome: pedido.tomador.nome,
        documento: pedido.tomador.documento ?? null,
        telefone: pedido.tomador.telefone ?? null,
        email: pedido.tomador.email ?? null,
      })
      .select("id")
      .single();
    // Cliente já cadastrado com esse documento: segue sem guardar de novo.
    if (!error) pedido.cliente_id = data.id;
  }
  if (pedido.guardarItem && !pedido.itemDoCadastro && !pedido.refeita_de) {
    await db()
      .from("nota_itens")
      .insert({
        conta_id: conta,
        tipo: pedido.tipo,
        descricao: pedido.item.descricao,
        valor_centavos: pedido.item.valor_unitario_centavos,
        servico_codigo: pedido.item.servico_codigo ?? null,
        ncm: pedido.item.ncm ?? null,
      });
  }

  const { data, error } = await db()
    .from("nota_emitidas")
    .insert({
      conta_id: conta,
      tipo: pedido.tipo,
      cliente_id: pedido.cliente_id,
      tomador: pedido.tomador,
      itens: [pedido.item],
      descricao: pedido.descricao,
      refeita_de: pedido.refeita_de,
    })
    .select("id")
    .single();
  if (error) throw error;
  pedido.notaPronta = data.id;
  await carregarSaldo();
}

/**
 * Antes da primeira nota: a empresa precisa autorizar a Lócus na Receita (ou ter certificado próprio).
 * @param {string} conta
 * @returns {import("../navegacao.js").Tela}
 */
function telaAutorizar(conta) {
  const recusada = estado.autorizacao?.situacao === "recusada";
  return {
    conteudo: html`<h2 class="pergunta">${recusada ? "Falta a autorização na Receita" : "Antes da primeira nota"}</h2>
      <p class="s">
        ${
          recusada
            ? "A Receita não encontrou a autorização para a Lócus emitir pela sua empresa. Confira o passo a passo e autorize de novo."
            : "Para a Lócus emitir as notas pela sua empresa, a Receita pede uma autorização. É de graça, feita uma vez só, e leva uns 5 minutos."
        }
      </p>
      <button type="button" class="btn" id="autorizar">Autorizar a Lócus</button>
      <button type="button" class="link" data-ir="conta">Tenho certificado digital próprio</button>`,
    aoMontar(raiz, sinal) {
      raiz.querySelector("#autorizar")?.addEventListener(
        "click",
        () =>
          abrirAutorizacao({
            contaId: conta,
            gestor: ehGestor(),
            aoInformar: (s) => {
              if (estado.autorizacao) estado.autorizacao.situacao = s;
            },
          }),
        { signal: sinal },
      );
    },
  };
}

/**
 * @param {import("../navegacao.js").Contexto} ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(ctx) {
  const conta = contaId();
  // Sem certificado próprio e sem autorizar a Lócus, a nota seria recusada: mostra o passo antes.
  // Antes do lançamento ninguém emite de verdade: deixa ver o passo a passo sem esse passo.
  if (estado.emissaoAberta && !podeEmitir(estado.autorizacao)) return telaAutorizar(conta);
  const [clientes, itens, nota, total] = await Promise.all([
    db().from("nota_clientes").select("*").eq("conta_id", conta).order("nome", { ascending: true }),
    db().from("nota_itens").select("*").eq("conta_id", conta).order("descricao", { ascending: true }),
    ctx.parametro
      ? db().from("nota_emitidas").select("*").eq("id", ctx.parametro).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    db().from("nota_emitidas").select("id", { count: "exact", head: true }).eq("conta_id", conta),
  ]);
  for (const r of [clientes, itens, nota]) if (r.error) throw r.error;
  base.clientes = clientes.data ?? [];
  base.itens = itens.data ?? [];
  base.primeira = (total.count ?? 0) === 0;

  recomecar();
  if (nota.data) {
    // Emitir de novo: tudo igual à nota antiga, direto na conferência.
    const antiga = pedidoDeNovo(/** @type {NotaEmitida} */ (nota.data));
    Object.assign(pedido, {
      tipo: antiga.tipo,
      cliente_id: antiga.cliente_id,
      tomador: antiga.tomador,
      item: antiga.itens[0],
      descricao: antiga.descricao,
      refeita_de: antiga.refeita_de,
      itemDoCadastro: true,
      passo: "conferir",
    });
  }

  const conteudo = html`${
    base.primeira && !nota.data
      ? html`<div class="aviso"><b>Sua primeira nota</b>São 4 perguntas simples. A parte técnica o app preenche.</div>`
      : ""
  }
    <div id="passo">${TELAS[pedido.passo]()}</div>`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      ligarFormularios(raiz);
      raiz.addEventListener(
        "click",
        async (e) => {
          const alvo = e.target instanceof Element ? e.target.closest("[data-acao], #emitir") : null;
          if (!(alvo instanceof HTMLElement)) return;
          const acao = alvo.id === "emitir" ? "emitir" : alvo.dataset.acao;
          const valor = alvo.dataset.valor ?? "";
          if (acao === "voltar") {
            const passos = passosDoPedido();
            return irPara(passos[Math.max(0, passos.indexOf(pedido.passo) - 1)]);
          }
          if (acao === "tipo") {
            pedido.tipo = /** @type {"servico" | "produto"} */ (valor);
            return proximo();
          }
          if (acao === "cliente-novo") {
            pedido.clienteNovo = true;
            pedido.tomador = {};
            return irPara("cliente");
          }
          if (acao === "lista-clientes") {
            pedido.clienteNovo = false;
            return irPara("cliente");
          }
          if (acao === "cliente") {
            const c = base.clientes.find((x) => x.id === valor);
            if (!c) return;
            pedido.cliente_id = c.id;
            pedido.clienteNovo = false;
            pedido.tomador = {
              nome: c.nome,
              documento: c.documento ?? undefined,
              email: c.email,
              telefone: c.telefone,
            };
            return proximo();
          }
          if (acao === "sem-cpf") {
            pedido.cliente_id = null;
            pedido.clienteNovo = false;
            pedido.tomador = {};
            return proximo();
          }
          if (acao === "item") {
            const i = base.itens.find((x) => x.id === valor);
            if (!i) return;
            pedido.item = {
              descricao: i.descricao,
              quantidade: 1,
              valor_unitario_centavos: i.valor_centavos ?? 0,
              servico_codigo: i.servico_codigo,
              ncm: i.ncm,
              unidade: i.unidade,
            };
            pedido.itemDoCadastro = true;
            return proximo();
          }
          if (acao === "mudar") {
            pedido.refeita_de = null;
            pedido.itemDoCadastro = false;
            return irPara(passosDoPedido()[0]);
          }
          if (acao === "pacotes") return abrirPacotes();
          if (acao === "outra") {
            recomecar();
            return irPara(pedido.passo);
          }
          if (acao === "emitir") {
            const erro = /** @type {HTMLElement} */ (document.getElementById("erro-emitir"));
            erro.textContent = "";
            try {
              await comCarregando(/** @type {HTMLButtonElement} */ (alvo), emitir);
              avisar("Nota enviada.");
              irPara("pronta");
            } catch (x) {
              erro.textContent = mensagemDeErro(x);
            }
          }
        },
        { signal: sinal },
      );
    },
  };
}
