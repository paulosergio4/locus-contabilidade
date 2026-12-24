/**
 * Conta: empresa aberta, saldo de notas, compra de pacote e pacotes comprados, dados usados nas notas (o gestor edita),
 * autorização para a Lócus emitir (procuração) ou certificado próprio, troca de empresa,
 * ajuda pelo WhatsApp, tema e sair.
 */
import { CONFIG } from "../../../compartilhado/js/config.js";
import { dataBR, documentoBR, reais } from "../../../compartilhado/js/formatos.js";
import { html } from "../../../compartilhado/js/html.js";
import {
  abrirFolha,
  aplicarTema,
  avisar,
  comCarregando,
  fecharFolha,
  temaSalvo,
} from "../../../compartilhado/js/ui.js";
import { campo, lerFormulario, linha, pill, recarregarTela } from "../../../app/js/componentes.js";
import { db, mensagemDeErro } from "../banco.js";
import { notasEmTexto } from "../calculo.js";
import {
  contaId,
  contasComNota,
  ehGestor,
  estado,
  nomeDaEmpresa,
  pacoteAguardando,
  planoEmpresa,
  trocarConta,
} from "../estado.js";
import { botoesDeCompra, ligarCompra } from "../pacote.js";
import { nomeDoRegime } from "../receita.js";
import { SITUACOES_PROCURACAO, abrirAutorizacao } from "../procuracao.js";
import { cnaeBR, sugerirServico } from "../servicos.js";

const SITUACAO = {
  teste: "Teste grátis",
  ativa: "Ativa",
  atrasada: "Pagamento atrasado",
  cancelada: "Cancelada",
};

const SITUACAO_PACOTE = {
  aguardando: "esperando o pagamento",
  pago: "no saldo",
  cancelado: "cancelado",
};

/** Dados da empresa usados nas notas. Só dono ou gerente edita. */
function abrirDados() {
  const e = estado.empresa;
  const sugestao = sugerirServico(e?.cnae);
  abrirFolha(html`<h3 class="t">Dados das notas</h3>
    <p class="s">Quase tudo veio da Receita. Confira a inscrição municipal: ela está no alvará da prefeitura.</p>
    <form id="form-dados" novalidate>
      ${campo({ nome: "inscricao_municipal", rotulo: "Inscrição municipal", max: 20, valor: e?.inscricao_municipal })}
      ${planoEmpresa() ? campo({ nome: "inscricao_estadual", rotulo: "Inscrição estadual (quem vende produto)", max: 20, valor: e?.inscricao_estadual }) : ""}
      ${campo({
        nome: "servico_codigo",
        rotulo: "Código do serviço mais comum (LC 116)",
        max: 5,
        modo: "decimal",
        valor: e?.servico_codigo ?? sugestao?.codigo,
        dica: "ex.: 06.01",
      })}
      ${sugestao ? html`<p class="s">Sugestão pela sua atividade: ${sugestao.codigo}, ${sugestao.descricao}.</p>` : ""}
      ${campo({ nome: "servico_descricao", rotulo: "Descrição que mais usa", max: 300, valor: e?.servico_descricao, dica: "ex.: Corte de cabelo" })}
      ${
        planoEmpresa()
          ? campo({
              nome: "vende_produto",
              rotulo: "A empresa vende produtos?",
              tipo: "select",
              obrigatorio: true,
              valor: e?.vende_produto ? "sim" : "nao",
              opcoes: [
                ["sim", "Sim, também emito nota de produto"],
                ["nao", "Não, só serviço"],
              ],
            })
          : ""
      }
      <button class="btn" type="submit">Salvar</button>
      <p class="erro-form" role="alert"></p>
    </form>`);
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-dados"));
  const erro = /** @type {HTMLElement} */ (form.querySelector(".erro-form"));
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const d = lerFormulario(form);
    if (d.servico_codigo && !/^\d{2}\.\d{2}$/.test(d.servico_codigo))
      return void (erro.textContent = "O código do serviço é assim: 06.01");
    /** @type {Record<string, string | boolean | null>} */
    const dados = {
      inscricao_municipal: d.inscricao_municipal || null,
      servico_codigo: d.servico_codigo || null,
      servico_descricao: d.servico_descricao || null,
    };
    if (planoEmpresa()) {
      dados.inscricao_estadual = d.inscricao_estadual || null;
      dados.vende_produto = d.vende_produto === "sim";
    }
    try {
      await comCarregando(form.querySelector('button[type="submit"]'), async () => {
        const { error } = await db().from("nota_empresas").update(dados).eq("conta_id", contaId());
        if (error) throw error;
      });
      if (estado.empresa) Object.assign(estado.empresa, dados);
      fecharFolha();
      avisar("Dados salvos.");
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });
}

/**
 * Para quem já tem certificado A1 e prefere usar o dele (ou para nota de produto, que exige
 * o certificado da própria empresa). O arquivo e a senha vão direto para o emissor, com a Lócus.
 */
function abrirCertificado() {
  abrirFolha(html`<h3 class="t">Certificado digital próprio</h3>
    <p class="s">
      Não é preciso para a nota de serviço: a Lócus emite por você com a autorização na Receita. Use o certificado
      próprio só se já tiver um e preferir, ou para emitir nota de produto (a Sefaz pede o da própria empresa).
    </p>
    <p class="s">
      Por segurança, o arquivo e a senha vão direto para o emissor de notas e nunca ficam no celular. Fale com a Lócus
      pelo WhatsApp que fazemos o envio com você.
    </p>
    <a class="btn" href="https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent("Quero enviar o certificado digital para o Lócus Nota.")}" rel="noopener">Enviar com a Lócus</a>`);
}

/** Texto da linha "Autorização da Lócus". */
function textoDaAutorizacao() {
  const a = estado.autorizacao;
  if (a?.certificado) return "não precisa (certificado próprio)";
  const situacao = a?.situacao ?? "nao_feita";
  return pill(SITUACOES_PROCURACAO[situacao]);
}

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const certificado = estado.autorizacao?.certificado ?? null;
  const situacao = estado.autorizacao?.situacao ?? "nao_feita";
  const a = estado.assinatura;
  const e = estado.empresa;
  const aguardando = pacoteAguardando();
  const contas = contasComNota();

  const conteudo = html`<h2 class="t">Conta</h2>
    ${linha("Nome", estado.perfil?.nome)} ${linha("E-mail", estado.perfil?.email)}

    <h3 class="sec">Empresa</h3>
    ${linha("Empresa", nomeDaEmpresa())}
    ${linha("CNPJ", documentoBR(estado.conta?.contas.documento ?? ""))}
    ${linha("Regime", e ? nomeDoRegime(e.regime) : "")}
    ${linha("Atividade", e?.atividade || cnaeBR(e?.cnae))}
    ${linha("Cidade", e?.municipio ? `${e.municipio}${e.uf ? ` / ${e.uf}` : ""}` : "")}
    ${linha("Inscrição municipal", e?.inscricao_municipal)}
    ${linha("Código do serviço", e?.servico_codigo)}
    ${ehGestor() ? html`<button type="button" class="btn ghost" id="editar-dados">Editar dados das notas</button>` : ""}

    <h3 class="sec">Notas</h3>
    ${linha("Saldo", `${notasEmTexto(estado.saldo)} para emitir`)}
    ${a?.situacao === "cancelada" ? linha("Situação", SITUACAO.cancelada) : ""}
    ${
      aguardando
        ? html`<button type="button" class="btn" data-pagar="${aguardando.link_pagamento}">
            Pagar o pacote de ${aguardando.notas} notas
          </button>`
        : ""
    }
    ${botoesDeCompra(ehGestor(), a?.plano)}
    ${
      estado.pacotes.length
        ? html`<div class="lista">
            ${estado.pacotes.map((p) =>
              linha(
                p.origem === "teste" ? "Nota grátis" : `Pacote de ${p.notas} notas`,
                `${dataBR(p.criado_em)} · ${p.valor_centavos ? reais(p.valor_centavos) : "grátis"} · ${SITUACAO_PACOTE[p.situacao]}`,
              ),
            )}
          </div>`
        : ""
    }

    <h3 class="sec">Emissão das notas</h3>
    ${linha("Autorização da Lócus", textoDaAutorizacao())}
    ${certificado ? linha("Certificado próprio", `${certificado.titular}, vale até ${dataBR(certificado.valido_ate)}`) : ""}
    ${
      !certificado && situacao !== "confirmada"
        ? html`<button type="button" class="btn ${situacao === "informada" ? "ghost" : ""}" id="autorizar">
            ${situacao === "recusada" ? "Autorizar de novo" : situacao === "informada" ? "Ver o passo a passo" : "Autorizar a Lócus"}
          </button>`
        : ""
    }
    ${ehGestor() ? html`<button type="button" class="link" id="certificado">${certificado ? "Trocar o certificado próprio" : "Tenho certificado digital próprio"}</button>` : ""}

    <h3 class="sec">Aparelho</h3>
    ${
      contas.length > 1
        ? campo({
            nome: "conta",
            rotulo: "Trocar de empresa",
            tipo: "select",
            obrigatorio: true,
            valor: estado.conta?.conta_id,
            opcoes: contas.map(
              (c) =>
                /** @type {[string, string]} */ ([
                  c.conta_id,
                  c.contas.nome_fantasia || c.contas.razao_social,
                ]),
            ),
          })
        : ""
    }
    ${campo({
      nome: "tema",
      rotulo: "Aparência",
      tipo: "select",
      obrigatorio: true,
      valor: temaSalvo(),
      opcoes: [
        ["light", "Claro"],
        ["dark", "Escuro"],
        ["auto", "Igual ao celular"],
      ],
    })}
    <a class="btn ghost" href="https://wa.me/${CONFIG.whatsapp}" rel="noopener">Falar com a Lócus no WhatsApp</a>
    <button type="button" class="link" id="sair">Sair deste aparelho</button>
    <p class="s centro">Lócus Nota · notas e guias da sua empresa</p>`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      ligarCompra(raiz, sinal, contaId());
      raiz.querySelector("#sair")?.addEventListener("click", () => db().auth.signOut(), { signal: sinal });
      raiz.querySelector("#editar-dados")?.addEventListener("click", abrirDados, { signal: sinal });
      raiz.querySelector("#certificado")?.addEventListener("click", abrirCertificado, { signal: sinal });
      raiz.querySelector("#autorizar")?.addEventListener(
        "click",
        () =>
          abrirAutorizacao({
            contaId: contaId(),
            gestor: ehGestor(),
            aoInformar: (s) => {
              if (estado.autorizacao) estado.autorizacao.situacao = s;
            },
          }),
        { signal: sinal },
      );
      raiz
        .querySelector('select[name="tema"]')
        ?.addEventListener(
          "change",
          (ev) =>
            aplicarTema(
              /** @type {"light" | "dark" | "auto"} */ (/** @type {HTMLSelectElement} */ (ev.target).value),
            ),
          { signal: sinal },
        );
      raiz.querySelector('select[name="conta"]')?.addEventListener(
        "change",
        async (ev) => {
          await trocarConta(/** @type {HTMLSelectElement} */ (ev.target).value);
          recarregarTela();
        },
        { signal: sinal },
      );
    },
  };
}
