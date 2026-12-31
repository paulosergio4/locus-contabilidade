/**
 * Folha "Subir planilha": a pessoa escolhe a tabela de produtos (Excel ou CSV), vê
 * quantos itens entram e quais linhas têm problema, e confirma. Item com o mesmo nome
 * de um já cadastrado tem o preço, o NCM e o código atualizados; o resto é cadastrado.
 * A leitura do arquivo fica em ../planilha.js.
 */
import { reais } from "../../compartilhado/js/formatos.js";
import { html, pintar } from "../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando, fecharFolha } from "../../compartilhado/js/ui.js";
import { recarregarTela } from "../../app/js/componentes.js";
import { db, mensagemDeErro } from "./banco.js";
import { contaId, planoEmpresa } from "./estado.js";
import { chaveDoItem, itensDaPlanilha, lerArquivo, modeloCsv } from "./planilha.js";

/** @typedef {import("../../tipos").NotaItemCadastro} NotaItemCadastro */
/** @typedef {import("./planilha.js").ItemDaPlanilha} ItemDaPlanilha */

/** Quantas linhas mandar ao banco de cada vez. */
const LOTE = 200;

/**
 * @param {NotaItemCadastro[]} cadastrados itens ativos da empresa
 * @param {boolean} podeProduto a empresa emite nota de produto
 */
export function abrirImportar(cadastrados, podeProduto) {
  const modelo = URL.createObjectURL(new Blob([modeloCsv(podeProduto)], { type: "text/csv;charset=utf-8" }));
  abrirFolha(html`<h3 class="t">Subir planilha</h3>
    <p class="planilha-ajuda">
      ${
        podeProduto
          ? "A primeira linha tem os títulos: Nome, Preço, NCM e Unidade (a unidade é opcional). Cada linha é um produto."
          : "A primeira linha tem os títulos: Nome, Preço e Código do serviço. Cada linha é um serviço."
      }
      Pode ser do Excel (.xlsx) ou .csv.
    </p>
    <a class="link" href="${modelo}" download="${podeProduto ? "modelo-produtos.csv" : "modelo-servicos.csv"}"
      >Baixar planilha de exemplo</a
    >
    <div class="field">
      <label for="c-planilha">Arquivo da planilha</label>
      <input id="c-planilha" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
    </div>
    <div id="previa" aria-live="polite"></div>
    <p class="erro-form" role="alert"></p>`);

  const entrada = /** @type {HTMLInputElement} */ (document.getElementById("c-planilha"));
  const previa = /** @type {HTMLElement} */ (document.getElementById("previa"));
  const erro = /** @type {HTMLElement} */ (document.querySelector("#sheetBody .erro-form"));
  /** @type {Map<string, NotaItemCadastro>} */
  const jaTem = new Map(cadastrados.map((i) => [chaveDoItem(i.tipo, i.descricao), i]));

  entrada.addEventListener("change", async () => {
    erro.textContent = "";
    previa.replaceChildren();
    const arquivo = entrada.files?.[0];
    if (!arquivo) return;
    let linhas;
    try {
      linhas = await lerArquivo(arquivo);
    } catch (x) {
      erro.textContent = /xls/.test(String(x))
        ? "Esse é o formato antigo do Excel (.xls). No Excel, use Arquivo > Salvar como > Pasta de Trabalho do Excel (.xlsx)."
        : "Não conseguimos abrir esse arquivo. Salve como .xlsx ou .csv e tente de novo.";
      return;
    }
    const r = itensDaPlanilha(linhas, {
      podeProduto,
      motivoSemProduto: planoEmpresa()
        ? 'marque "Vende produto" em Conta para cadastrar produtos'
        : "produto é só para empresa do Simples (o MEI emite nota de serviço)",
    });
    if (r.erro) return void (erro.textContent = r.erro);
    mostrarPrevia(previa, r.itens, r.recusadas, jaTem);
  });
}

/**
 * Mostra o resumo e o botão de confirmar.
 * @param {HTMLElement} previa
 * @param {ItemDaPlanilha[]} itens
 * @param {import("./planilha.js").LinhaRecusada[]} recusadas
 * @param {Map<string, NotaItemCadastro>} jaTem
 */
function mostrarPrevia(previa, itens, recusadas, jaTem) {
  const novos = itens.filter((i) => !jaTem.has(chaveDoItem(i.tipo, i.descricao)));
  const atualizar = itens.filter((i) => jaTem.has(chaveDoItem(i.tipo, i.descricao)));
  const amostra = itens.slice(0, 5);
  pintar(
    previa,
    html`<div class="aviso">
      <b>${itens.length} ${itens.length === 1 ? "item pronto" : "itens prontos"}</b>
      ${novos.length} ${novos.length === 1 ? "é novo" : "são novos"}${atualizar.length ? html` e ${atualizar.length} já cadastrados (o preço será atualizado)` : ""}.
    </div>
    ${
      amostra.length
        ? html`<ul class="planilha-amostra">
          ${amostra.map(
            (i) =>
              html`<li>
                <span>${i.descricao}</span><small>${i.ncm ? `NCM ${i.ncm}` : i.servico_codigo ? `Código ${i.servico_codigo}` : ""}</small
                ><b>${i.valor_centavos ? reais(i.valor_centavos) : "sem preço"}</b>
              </li>`,
          )}
          ${itens.length > amostra.length ? html`<li class="mais">e mais ${itens.length - amostra.length}</li>` : ""}
        </ul>`
        : ""
    }
    ${
      recusadas.length
        ? html`<div class="aviso ruim">
          <b>${recusadas.length} ${recusadas.length === 1 ? "linha ficou de fora" : "linhas ficaram de fora"}</b>
          <ul class="planilha-recusas">
            ${recusadas.slice(0, 20).map((x) => html`<li>Linha ${x.linha}: ${x.motivo}</li>`)}
            ${recusadas.length > 20 ? html`<li>e mais ${recusadas.length - 20}</li>` : ""}
          </ul>
        </div>`
        : ""
    }
    ${
      itens.length
        ? html`<button type="button" class="btn" id="confirmar-planilha">
          Cadastrar ${itens.length} ${itens.length === 1 ? "item" : "itens"}
        </button>`
        : ""
    }`,
  );
  document.getElementById("confirmar-planilha")?.addEventListener("click", async (e) => {
    const botao = /** @type {HTMLButtonElement} */ (e.currentTarget);
    const erro = /** @type {HTMLElement} */ (document.querySelector("#sheetBody .erro-form"));
    try {
      await comCarregando(botao, () => gravar(novos, atualizar, jaTem));
      fecharFolha();
      avisar(`${itens.length} ${itens.length === 1 ? "item cadastrado" : "itens cadastrados"}.`);
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });
}

/**
 * Grava no banco: novos em lotes; os já cadastrados, um a um.
 * @param {ItemDaPlanilha[]} novos
 * @param {ItemDaPlanilha[]} atualizar
 * @param {Map<string, NotaItemCadastro>} jaTem
 */
async function gravar(novos, atualizar, jaTem) {
  const conta = contaId();
  for (let i = 0; i < novos.length; i += LOTE) {
    const lote = novos.slice(i, i + LOTE).map((x) => ({ conta_id: conta, ativo: true, ...x }));
    const { error } = await db().from("nota_itens").insert(lote);
    if (error) throw error;
  }
  for (const x of atualizar) {
    const antigo = jaTem.get(chaveDoItem(x.tipo, x.descricao));
    if (!antigo) continue;
    const { error } = await db()
      .from("nota_itens")
      .update({
        valor_centavos: x.valor_centavos ?? antigo.valor_centavos,
        ncm: x.ncm,
        servico_codigo: x.servico_codigo ?? antigo.servico_codigo,
        unidade: x.unidade,
      })
      .eq("id", antigo.id);
    if (error) throw error;
  }
}
