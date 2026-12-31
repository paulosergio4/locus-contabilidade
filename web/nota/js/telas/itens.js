/**
 * Serviços e produtos: o que a empresa vende, com o preço de sempre. Na hora de emitir,
 * a pessoa toca no item e a nota já vem preenchida (código do serviço ou NCM incluídos).
 */
import { centavosDeTexto, reais, soDigitos } from "../../../compartilhado/js/formatos.js";
import { html } from "../../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando, fecharFolha } from "../../../compartilhado/js/ui.js";
import { campo, item, lerFormulario, recarregarTela, titulo, vazio } from "../../../app/js/componentes.js";
import { db, mensagemDeErro } from "../banco.js";
import { contaId, estado, planoEmpresa } from "../estado.js";
import { abrirImportar } from "../importar-planilha.js";
import { sugerirServico } from "../servicos.js";

/** @typedef {import("../../../tipos").NotaItemCadastro} NotaItemCadastro */

/**
 * Folha para cadastrar ou editar um serviço ou produto.
 * @param {NotaItemCadastro | null} i
 * @param {"servico" | "produto"} tipo
 */
function abrirItem(i, tipo) {
  const produto = tipo === "produto";
  const codigoPadrao = estado.empresa?.servico_codigo || sugerirServico(estado.empresa?.cnae)?.codigo || null;
  abrirFolha(html`<h3 class="t">${i ? "Editar" : produto ? "Produto novo" : "Serviço novo"}</h3>
    <form id="form-item" novalidate>
      ${campo({ nome: "descricao", rotulo: produto ? "Nome do produto" : "Serviço", obrigatorio: true, max: 300, valor: i?.descricao })}
      ${campo({ nome: "valor", rotulo: "Preço de sempre (R$)", modo: "decimal", valor: i?.valor_centavos ? reais(i.valor_centavos).replace("R$ ", "") : null })}
      ${
        produto
          ? campo({
              nome: "ncm",
              rotulo: "Código NCM (8 números)",
              obrigatorio: true,
              modo: "numeric",
              max: 10,
              valor: i?.ncm,
              dica: "está na nota do fornecedor",
            })
          : campo({
              nome: "codigo",
              rotulo: "Código do serviço (LC 116)",
              modo: "decimal",
              max: 5,
              valor: i?.servico_codigo ?? codigoPadrao,
              dica: "ex.: 06.01",
            })
      }
      <button class="btn" type="submit">Salvar</button>
      <p class="erro-form" role="alert"></p>
    </form>
    ${i ? html`<button type="button" class="link" id="desativar">Não vendo mais isso</button>` : ""}`);
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-item"));
  const erro = /** @type {HTMLElement} */ (form.querySelector(".erro-form"));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = lerFormulario(form);
    if (!d.descricao || d.descricao.length < 2) return void (erro.textContent = "Escreva o nome.");
    const valor = d.valor ? centavosDeTexto(d.valor) : null;
    if (d.valor && !(valor && valor > 0)) return void (erro.textContent = "Confira o preço. Ex.: 150,00");
    const ncm = produto ? soDigitos(d.ncm) : null;
    if (produto && ncm?.length !== 8) return void (erro.textContent = "O NCM tem 8 números.");
    const codigo = produto ? null : d.codigo || null;
    if (codigo && !/^\d{2}\.\d{2}$/.test(codigo))
      return void (erro.textContent = "O código do serviço é assim: 06.01");
    const dados = { descricao: d.descricao, valor_centavos: valor, ncm, servico_codigo: codigo };
    try {
      await comCarregando(form.querySelector('button[type="submit"]'), async () => {
        const { error } = i
          ? await db().from("nota_itens").update(dados).eq("id", i.id)
          : await db()
              .from("nota_itens")
              .insert({ conta_id: contaId(), tipo, ...dados });
        if (error) throw error;
      });
      fecharFolha();
      avisar("Salvo.");
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });
  document.getElementById("desativar")?.addEventListener("click", async (e) => {
    if (!i) return;
    try {
      await comCarregando(/** @type {HTMLButtonElement} */ (e.currentTarget), async () => {
        const { error } = await db().from("nota_itens").update({ ativo: false }).eq("id", i.id);
        if (error) throw error;
      });
      fecharFolha();
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });
}

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const { data, error } = await db()
    .from("nota_itens")
    .select("*")
    .eq("conta_id", contaId())
    .eq("ativo", true)
    .order("descricao", { ascending: true });
  if (error) throw error;
  /** @type {NotaItemCadastro[]} */
  const itens = data ?? [];
  const vendeProduto = planoEmpresa() && Boolean(estado.empresa?.vende_produto);

  /** @param {NotaItemCadastro} i */
  const linhaItem = (i) =>
    item({
      icone: i.tipo === "produto" ? "tag" : "check",
      titulo: i.descricao,
      detalhe: i.tipo === "produto" ? `NCM ${i.ncm ?? "—"}` : `Código ${i.servico_codigo ?? "—"}`,
      direita: i.valor_centavos ? html`<b>${reais(i.valor_centavos)}</b>` : "",
      atributos: { "data-item": i.id },
    });

  const servicos = itens.filter((i) => i.tipo === "servico");
  const produtos = itens.filter((i) => i.tipo === "produto");
  const conteudo = html`${titulo("Serviços e produtos", "O que você vende, com o preço de sempre.", { rota: "clientes", texto: "Clientes" })}
    <button type="button" class="btn" data-novo="servico">Cadastrar serviço</button>
    ${vendeProduto ? html`<div class="sp"></div><button type="button" class="btn ghost" data-novo="produto">Cadastrar produto</button>` : ""}
    <div class="sp"></div>
    <button type="button" class="btn ghost" data-importar>
      ${vendeProduto ? "Subir tabela de produtos" : "Subir planilha de serviços"}
    </button>
    <h3 class="sec">Serviços</h3>
    ${servicos.length ? html`<div class="lista">${servicos.map(linhaItem)}</div>` : vazio("Nenhum serviço cadastrado.")}
    ${
      vendeProduto
        ? html`<h3 class="sec">Produtos</h3>
          ${produtos.length ? html`<div class="lista">${produtos.map(linhaItem)}</div>` : vazio("Nenhum produto cadastrado.")}`
        : ""
    }`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.addEventListener(
        "click",
        (e) => {
          const alvo =
            e.target instanceof Element
              ? e.target.closest("[data-item], [data-novo], [data-importar]")
              : null;
          if (!(alvo instanceof HTMLElement)) return;
          if (alvo.hasAttribute("data-importar")) return abrirImportar(itens, vendeProduto);
          if (alvo.dataset.novo)
            return abrirItem(null, /** @type {"servico" | "produto"} */ (alvo.dataset.novo));
          const i = itens.find((x) => x.id === alvo.dataset.item);
          if (i) abrirItem(i, i.tipo);
        },
        { signal: sinal },
      );
    },
  };
}
