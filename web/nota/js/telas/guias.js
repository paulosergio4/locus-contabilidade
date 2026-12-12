/**
 * Guias: o DAS do MEI ou do Simples de cada mês, com valor, vencimento, código de barras
 * e PIX para copiar. As guias chegam pelo servidor (API Integra Contador do Serpro).
 */
import { CONFIG } from "../../../compartilhado/js/config.js";
import { competenciaBR, dataBR, prazoTexto, reais } from "../../../compartilhado/js/formatos.js";
import { html } from "../../../compartilhado/js/html.js";
import { abrirFolha, avisar } from "../../../compartilhado/js/ui.js";
import { copiar, item, linha, pill, vazio } from "../../../app/js/componentes.js";
import { db } from "../banco.js";
import { contaId, estado } from "../estado.js";

/** @typedef {import("../../../tipos").NotaGuia} NotaGuia */

/** @type {Record<NotaGuia["situacao"], [string, "ok" | "due" | "bad" | "new"]>} */
const SITUACAO = { aberta: ["A pagar", "due"], paga: ["Paga", "ok"], vencida: ["Vencida", "bad"] };

/** @param {NotaGuia["tipo"]} tipo */
const nomeDaGuia = (tipo) => (tipo === "das_mei" ? "DAS do MEI" : "DAS do Simples");

/** @param {NotaGuia} g */
function abrirGuia(g) {
  abrirFolha(html`<h3 class="t">${nomeDaGuia(g.tipo)} de ${competenciaBR(g.competencia)}</h3>
    <p class="s">${pill(SITUACAO[g.situacao])}</p>
    ${linha("Valor", reais(g.valor_centavos))} ${linha("Vencimento", dataBR(g.vencimento))}
    ${g.situacao === "vencida" ? html`<div class="aviso ruim"><b>Guia vencida</b>Fale com a Lócus para gerar uma nova com juros e multa do dia.</div>` : ""}
    <div class="acoes-nota">
      ${g.pix_copia_cola ? html`<button type="button" class="btn" data-copiar="${g.pix_copia_cola}">Copiar PIX</button>` : ""}
      ${
        g.codigo_barras
          ? html`<p class="codigo-barras">${g.codigo_barras}</p>
            <button type="button" class="btn ghost" data-copiar="${g.codigo_barras}">Copiar código de barras</button>`
          : ""
      }
      ${g.link_pdf ? html`<a class="btn ghost" href="${g.link_pdf}" target="_blank" rel="noopener">Baixar PDF</a>` : ""}
    </div>`);
  document.querySelectorAll("#sheet [data-copiar]").forEach((b) =>
    b.addEventListener("click", async () => {
      const ok = await copiar(/** @type {HTMLElement} */ (b).dataset.copiar ?? "");
      avisar(
        ok ? "Copiado. Cole no app do banco." : "Não deu para copiar. Segure o texto para copiar.",
        ok ? "ok" : "erro",
      );
    }),
  );
}

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const { data, error } = await db()
    .from("nota_guias")
    .select("*")
    .eq("conta_id", contaId())
    .order("competencia", { ascending: false })
    .limit(24);
  if (error) throw error;
  /** @type {NotaGuia[]} */
  const guias = data ?? [];
  const mei = estado.empresa?.regime === "mei";

  const conteudo = html`<h2 class="t">Guias</h2>
    <p class="s">${mei ? "O DAS do MEI vence todo dia 20." : "O DAS do Simples vence todo dia 20."} A guia de cada mês aparece aqui.</p>
    ${
      guias.length
        ? html`<div class="lista">
          ${guias.map((g) =>
            item({
              icone: "guia",
              titulo: `${nomeDaGuia(g.tipo)} · ${competenciaBR(g.competencia)}`,
              detalhe:
                g.situacao === "paga" ? `Paga · venceu em ${dataBR(g.vencimento)}` : prazoTexto(g.vencimento),
              direita: html`<b>${reais(g.valor_centavos)}</b>${pill(SITUACAO[g.situacao])}`,
              atributos: { "data-guia": g.id },
            }),
          )}
        </div>`
        : vazio(
            "Nenhuma guia ainda. Quando a guia do mês sair, ela aparece aqui e o app avisa antes de vencer.",
          )
    }
    ${
      mei
        ? ""
        : html`<p class="s">
          O valor do DAS do Simples depende do faturamento do mês. As notas emitidas aqui já entram na conta.
        </p>`
    }
    <a class="link" href="https://wa.me/${CONFIG.whatsapp}" rel="noopener">Dúvida sobre a guia? Fale com a Lócus</a>`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.addEventListener(
        "click",
        (e) => {
          const alvo = e.target instanceof Element ? e.target.closest("[data-guia]") : null;
          if (!(alvo instanceof HTMLElement)) return;
          const g = guias.find((x) => x.id === alvo.dataset.guia);
          if (g) abrirGuia(g);
        },
        { signal: sinal },
      );
    },
  };
}
