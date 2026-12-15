/**
 * Ajustes de ponto.
 * - Funcionário: pede "esqueci de bater" (inclui um horário) ou "essa batida está errada"
 *   (tira uma batida da conta) e acompanha os pedidos. Os dois também abrem pelo espelho.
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

/** "15/12 às 08:44" no horário de Brasília. @param {string} instante */
function diaEHora(instante) {
  const data = new Date(instante).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
  });
  return `${data} às ${horaBR(instante)}`;
}

/** @param {PontoAjuste} a */
function quando(a) {
  if (a.tipo === "desconsiderar") {
    const batida = a.ponto_marcacoes?.marcado_em;
    return batida ? `Tirar a batida de ${diaEHora(batida)}` : "Tirar uma batida";
  }
  return a.horario ? `Incluir ${diaEHora(a.horario)}` : "Incluir batida";
}

/**
 * Grava o pedido e avisa. @param {Record<string, unknown>} pedido @param {HTMLFormElement} form
 */
async function enviar(pedido, form) {
  try {
    await comCarregando(form.querySelector('button[type="submit"]'), async () => {
      const { error } = await db()
        .from("ponto_ajustes")
        .insert({ conta_id: estado.conta?.conta_id, funcionario_id: estado.eu?.id, ...pedido });
      if (error) throw error;
    });
    fecharFolha();
    avisar("Pedido enviado ao seu gerente.");
    recarregarTela();
  } catch (x) {
    avisar(mensagemDeErro(x), "erro");
  }
}

/** Qual ajuste? Esqueci de bater ou uma batida está errada. */
function escolherAjuste() {
  abrirFolha(html`<h3 class="t">Pedir ajuste</h3>
    <div class="opcoes-ajuste">
      <button type="button" class="opcao" id="op-incluir">
        <b>Esqueci de bater</b><span>Inclui o horário em que você deveria ter batido.</span>
      </button>
      <button type="button" class="opcao" id="op-errada">
        <b>Uma batida está errada</b><span>Tira da conta uma batida a mais ou no horário errado.</span>
      </button>
    </div>`);
  document.getElementById("op-incluir")?.addEventListener("click", () => pedirAjuste());
  document
    .getElementById("op-errada")
    ?.addEventListener("click", () => escolherBatidaErrada(diaBR(new Date())));
}

/**
 * Esqueci de bater: inclui um horário.
 * @param {string} [dia] AAAA-MM-DD já preenchido (vindo do espelho)
 */
export function pedirAjuste(dia = diaBR(new Date())) {
  abrirFolha(html`<h3 class="t">Esqueci de bater</h3>
    <p class="s">Informe o horário em que você deveria ter batido. O seu gerente vai aprovar.</p>
    <form id="form-ajuste" novalidate>
      ${campo({ nome: "dia", rotulo: "Dia", tipo: "date", obrigatorio: true, valor: dia })}
      ${campo({ nome: "hora", rotulo: "Hora", tipo: "time", obrigatorio: true })}
      ${campo({ nome: "motivo", rotulo: "O que aconteceu?", tipo: "area", obrigatorio: true, max: 500, dica: "ex.: o celular descarregou na entrada" })}
      <button class="btn" type="submit">Enviar pedido</button>
    </form>`);
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-ajuste"));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const falta = conferirObrigatorios(form);
    if (falta) return avisar(falta, "erro");
    const d = lerFormulario(form);
    enviar(
      { tipo: "incluir", horario: new Date(`${d.dia}T${d.hora}:00-03:00`).toISOString(), motivo: d.motivo },
      form,
    );
  });
}

/**
 * Uma batida está errada: mostra as batidas do dia para escolher qual tirar da conta.
 * @param {string} dia AAAA-MM-DD
 */
export async function escolherBatidaErrada(dia) {
  const inicio = new Date(`${dia}T00:00:00-03:00`).toISOString();
  const fim = new Date(new Date(inicio).getTime() + 24 * 3600 * 1000).toISOString();
  const [batidas, pedidos] = await Promise.all([
    db()
      .from("ponto_marcacoes")
      .select("id, marcado_em")
      .eq("funcionario_id", estado.eu?.id ?? "")
      .gte("marcado_em", inicio)
      .lt("marcado_em", fim)
      .order("marcado_em"),
    db()
      .from("ponto_ajustes")
      .select("marcacao_id, situacao")
      .eq("funcionario_id", estado.eu?.id ?? "")
      .eq("tipo", "desconsiderar")
      .in("situacao", ["pendente", "aprovado"]),
  ]);
  if (batidas.error || pedidos.error) return avisar(mensagemDeErro(batidas.error ?? pedidos.error), "erro");
  /** @type {Map<string, string>} */
  const jaPedidas = new Map((pedidos.data ?? []).map((p) => [p.marcacao_id, p.situacao]));
  /** @type {{ id: string, marcado_em: string }[]} */
  const lista = batidas.data ?? [];

  abrirFolha(html`<h3 class="t">Qual batida está errada?</h3>
    <form id="form-dia-errada" class="linha-dia">
      ${campo({ nome: "dia", rotulo: "Dia", tipo: "date", obrigatorio: true, valor: dia })}
    </form>
    ${
      lista.length
        ? html`<div class="lista">
          ${lista.map((b) => {
            const pedida = jaPedidas.get(b.id);
            return html`<button type="button" class="item" data-batida="${b.id}" ${pedida ? "disabled" : ""}>
              <span class="tx"><b>${horaBR(b.marcado_em)}</b><span>${pedida === "aprovado" ? "já tirada da conta" : pedida ? "pedido enviado" : "tocar para tirar da conta"}</span></span>
            </button>`;
          })}
        </div>
        <p class="s">A batida continua guardada, como pede a lei. Ela só deixa de contar nas horas.</p>`
        : vazio("Nenhuma batida neste dia.")
    }`);
  const campoDia = /** @type {HTMLInputElement | null} */ (
    document.querySelector('#form-dia-errada [name="dia"]')
  );
  campoDia?.addEventListener("change", () => campoDia.value && escolherBatidaErrada(campoDia.value));
  for (const botao of document.querySelectorAll("#sheet [data-batida]")) {
    botao.addEventListener("click", () => {
      const id = /** @type {string} */ (botao.getAttribute("data-batida"));
      const batida = lista.find((b) => b.id === id);
      if (batida) pedirDesconsiderar(batida);
    });
  }
}

/**
 * Motivo e envio do pedido para tirar uma batida da conta.
 * @param {{ id: string, marcado_em: string }} batida
 */
function pedirDesconsiderar(batida) {
  abrirFolha(html`<h3 class="t">Tirar a batida de ${diaEHora(batida.marcado_em)}</h3>
    <p class="s">
      Ela continua guardada, mas deixa de contar nas horas. Se faltou o horário certo, peça também "Esqueci de bater".
    </p>
    <form id="form-errada" novalidate>
      ${campo({ nome: "motivo", rotulo: "O que aconteceu?", tipo: "area", obrigatorio: true, max: 500, dica: "ex.: bati duas vezes sem querer" })}
      <button class="btn" type="submit">Enviar pedido</button>
    </form>`);
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-errada"));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const falta = conferirObrigatorios(form);
    if (falta) return avisar(falta, "erro");
    enviar({ tipo: "desconsiderar", marcacao_id: batida.id, motivo: lerFormulario(form).motivo }, form);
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
    .select(
      "id, funcionario_id, tipo, horario, motivo, situacao, criado_em, ponto_funcionarios(nome), ponto_marcacoes(marcado_em)",
    )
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
          ? "Pedidos de quem esqueceu de bater ou bateu errado. A batida original continua guardada, como pede a lei."
          : "Esqueceu de bater ou bateu errado? Peça o ajuste e o seu gerente aprova."
      }
    </p>
    ${estado.eu ? html`<button type="button" class="btn" id="pedir">Pedir ajuste</button>` : ""}
    <h3 class="sec">${gestor ? "Para decidir" : "Aguardando"}</h3>
    ${pendentes.length ? html`<div class="lista">${pendentes.map((a) => cartao(a, gestor))}</div>` : vazio("Nada pendente.")}
    ${decididos.length ? html`<h3 class="sec">Já decididos</h3><div class="lista">${decididos.map((a) => cartao(a, false))}</div>` : ""}`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.querySelector("#pedir")?.addEventListener("click", escolherAjuste, { signal: sinal });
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
