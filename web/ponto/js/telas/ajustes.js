/**
 * Ajustes de ponto.
 * - Funcionário: pede "esqueci de bater" e acompanha os pedidos.
 * - Dono ou gerente: aprova ou recusa os pedidos pendentes.
 * A batida original nunca muda (Portaria 671): o ajuste é um registro à parte.
 */
import { html } from "../../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando, fecharFolha } from "../../../compartilhado/js/ui.js";
import {
  campo,
  conferirObrigatorios,
  lerFormulario,
  pill,
  recarregarTela,
  vazio,
} from "../../../app/js/componentes.js";
import { db, mensagemDeErro } from "../banco.js";
import { diaBR, horaBR } from "../calculo.js";
import { ehGestor, estado } from "../estado.js";

/**
 * @typedef {import("../../../tipos").PontoAjuste} PontoAjuste
 */

/** @type {Record<PontoAjuste["situacao"], [string, import("../../../app/js/rotulos.js").TomPill]>} */
const SITUACAO = {
  pendente: ["Aguardando", "due"],
  aprovado: ["Aprovado", "ok"],
  recusado: ["Recusado", "bad"],
};

/** @param {PontoAjuste} a */
function quando(a) {
  if (!a.horario) return "Desconsiderar batida";
  const data = new Date(a.horario).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  return `${data} às ${horaBR(a.horario)}`;
}

function pedirAjuste() {
  abrirFolha(html`<h3 class="t">Esqueci de bater</h3>
    <p class="s">Informe o horário em que você deveria ter batido. O seu gerente vai aprovar.</p>
    <form id="form-ajuste" novalidate>
      ${campo({ nome: "dia", rotulo: "Dia", tipo: "date", obrigatorio: true, valor: diaBR(new Date()) })}
      ${campo({ nome: "hora", rotulo: "Hora", tipo: "time", obrigatorio: true })}
      ${campo({ nome: "motivo", rotulo: "O que aconteceu?", tipo: "area", obrigatorio: true, max: 500, dica: "ex.: o celular descarregou na entrada" })}
      <button class="btn" type="submit">Enviar pedido</button>
    </form>`);
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-ajuste"));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const falta = conferirObrigatorios(form);
    if (falta) return avisar(falta, "erro");
    const d = lerFormulario(form);
    try {
      await comCarregando(form.querySelector("button"), async () => {
        const { error } = await db()
          .from("ponto_ajustes")
          .insert({
            conta_id: estado.conta?.conta_id,
            funcionario_id: estado.eu?.id,
            tipo: "incluir",
            horario: new Date(`${d.dia}T${d.hora}:00-03:00`).toISOString(),
            motivo: d.motivo,
          });
        if (error) throw error;
      });
      fecharFolha();
      avisar("Pedido enviado ao seu gerente.");
      recarregarTela();
    } catch (x) {
      avisar(mensagemDeErro(x), "erro");
    }
  });
}

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const gestor = ehGestor();
  let consulta = db()
    .from("ponto_ajustes")
    .select("id, funcionario_id, tipo, horario, motivo, situacao, criado_em, ponto_funcionarios(nome)")
    .eq("conta_id", estado.conta?.conta_id ?? "")
    .order("criado_em", { ascending: false })
    .limit(60);
  if (!gestor) consulta = consulta.eq("funcionario_id", estado.eu?.id ?? "");
  const { data, error } = await consulta;
  if (error) throw error;
  const ajustes = /** @type {PontoAjuste[]} */ (/** @type {unknown} */ (data ?? []));
  const pendentes = ajustes.filter((a) => a.situacao === "pendente");
  const decididos = ajustes.filter((a) => a.situacao !== "pendente");

  /** @param {PontoAjuste} a @param {boolean} comBotoes */
  const cartao = (a, comBotoes) => html`<div class="item ajuste">
    <span class="tx">
      <b>${gestor ? a.ponto_funcionarios?.nome : quando(a)}</b>
      <span>${gestor ? `${quando(a)} · ` : ""}${a.motivo}</span>
      ${
        comBotoes
          ? html`<span class="acoes">
            <button type="button" class="btn" data-decidir="${a.id}" data-aprovar="1">Aprovar</button>
            <button type="button" class="btn ghost" data-decidir="${a.id}" data-aprovar="">Recusar</button>
          </span>`
          : ""
      }
    </span>
    <span class="vl">${pill(SITUACAO[a.situacao])}</span>
  </div>`;

  const conteudo = html`<h2 class="t">Ajustes</h2>
    <p class="s">
      ${
        gestor
          ? "Pedidos de quem esqueceu de bater. A batida original continua guardada, como pede a lei."
          : "Esqueceu de bater? Peça o ajuste e o seu gerente aprova."
      }
    </p>
    ${estado.eu ? html`<button type="button" class="btn" id="pedir">Pedir ajuste</button>` : ""}
    <h3 class="sec">${gestor ? "Para decidir" : "Aguardando"}</h3>
    ${pendentes.length ? html`<div class="lista">${pendentes.map((a) => cartao(a, gestor))}</div>` : vazio("Nada pendente.")}
    ${decididos.length ? html`<h3 class="sec">Já decididos</h3><div class="lista">${decididos.map((a) => cartao(a, false))}</div>` : ""}`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.querySelector("#pedir")?.addEventListener("click", pedirAjuste, { signal: sinal });
      raiz.addEventListener(
        "click",
        async (e) => {
          const alvo = e.target instanceof Element ? e.target.closest("[data-decidir]") : null;
          if (!(alvo instanceof HTMLButtonElement)) return;
          try {
            await comCarregando(alvo, async () => {
              const { error } = await db().rpc("decidir_ajuste", {
                p_ajuste: alvo.dataset.decidir,
                p_aprovar: Boolean(alvo.dataset.aprovar),
              });
              if (error) throw error;
            });
            avisar(alvo.dataset.aprovar ? "Ajuste aprovado." : "Ajuste recusado.");
            recarregarTela();
          } catch (x) {
            avisar(mensagemDeErro(x), "erro");
          }
        },
        { signal: sinal },
      );
    },
  };
}
