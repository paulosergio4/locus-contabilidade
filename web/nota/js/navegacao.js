/**
 * Navegação do Lócus Nota por endereço (#/inicio, #/emitir, #/notas, #/clientes...).
 * Mesmo jeito do Ponto e do app do escritório: cada tela é um módulo em js/telas/ que
 * exporta `montar(contexto)` e devolve { conteudo, aoMontar? }. Ao trocar de tela, os
 * ouvintes antigos são desligados pelo AbortSignal.
 */
import { html, pintar } from "../../compartilhado/js/html.js";
import { ic } from "../../compartilhado/js/icones.js";
import { avisar } from "../../compartilhado/js/ui.js";
import { attrs, carregando } from "../../app/js/componentes.js";
import { mensagemDeErro } from "./banco.js";

import * as inicio from "./telas/inicio.js";
import * as emitir from "./telas/emitir.js";
import * as notas from "./telas/notas.js";
import * as clientes from "./telas/clientes.js";
import * as itens from "./telas/itens.js";
import * as guias from "./telas/guias.js";
import * as conta from "./telas/conta.js";

/**
 * @typedef {{ parametro: string | null, sinal: AbortSignal }} Contexto
 * @typedef {{ conteudo: import("../../compartilhado/js/html.js").HtmlSeguro,
 *   aoMontar?: (raiz: HTMLElement, sinal: AbortSignal) => void }} Tela
 * @typedef {{ montar: (ctx: Contexto) => Promise<Tela> }} ModuloTela
 */

/** @type {Record<string, ModuloTela>} */
const TELAS = { inicio, emitir, notas, clientes, itens, guias, conta };

/** Abas do menu: [rota, texto, ícone]. "Emitir" e "Itens" abrem a partir de outras telas. */
const ABAS = /** @type {Array<[string, string, string]>} */ ([
  ["inicio", "Início", "home"],
  ["notas", "Notas", "nota"],
  ["clientes", "Clientes", "users"],
  ["guias", "Guias", "guia"],
  ["conta", "Conta", "pessoa"],
]);

/** Qual aba fica marcada em cada tela. */
const ABA_DA_TELA = { emitir: "inicio", itens: "clientes" };

let controle = new AbortController();
const view = () => /** @type {HTMLElement} */ (document.getElementById("view"));

function rotaAtual() {
  const [tela = "", ...resto] = location.hash.replace(/^#\/?/, "").split("/");
  return {
    tela: decodeURIComponent(tela),
    parametro: resto.length ? decodeURIComponent(resto.join("/")) : null,
  };
}

/** @param {string} caminho */
export function ir(caminho) {
  const destino = `#/${caminho}`;
  if (location.hash === destino) renderizar();
  else location.hash = destino;
}

/** Monta a tela atual de novo. */
export function recarregar() {
  renderizar();
}

/** @param {string} ativa */
function pintarAbas(ativa) {
  const menu = /** @type {HTMLElement} */ (document.getElementById("tabs"));
  menu.style.setProperty("--n-abas", String(ABAS.length));
  pintar(
    menu,
    html`<div class="marca-menu" aria-hidden="true">
        <svg viewBox="0 0 300 64"><use href="#logo-lockup" /></svg>
      </div>
      ${ABAS.map(
        ([rota, texto, icone]) =>
          html`<button type="button" data-ir="${rota}" ${attrs({ "aria-current": rota === ativa ? "page" : null })}>
            ${ic(icone)}${texto}
          </button>`,
      )}`,
  );
}

async function renderizar() {
  let { tela, parametro } = rotaAtual();
  if (!(tela in TELAS)) {
    tela = "inicio";
    parametro = null;
    history.replaceState(null, "", "#/inicio");
  }
  controle.abort();
  controle = new AbortController();
  const sinal = controle.signal;
  pintarAbas(ABA_DA_TELA[/** @type {keyof typeof ABA_DA_TELA} */ (tela)] ?? tela);
  pintar(view(), carregando());
  try {
    const resultado = await TELAS[tela].montar({ parametro, sinal });
    if (sinal.aborted) return;
    pintar(view(), resultado.conteudo);
    resultado.aoMontar?.(view(), sinal);
    window.scrollTo({ top: 0 });
  } catch (erro) {
    if (sinal.aborted) return;
    console.error(erro);
    pintar(
      view(),
      html`<h2 class="t">Não deu para abrir</h2>
        <p class="s">${mensagemDeErro(erro)}</p>
        <button type="button" class="btn" data-ir="${tela}">Tentar de novo</button>`,
    );
  }
}

/** Liga a navegação. Chamar uma vez, depois do login. */
export function iniciarNavegacao() {
  window.addEventListener("hashchange", renderizar);
  document.addEventListener("recarregar-tela", () => renderizar());
  document.addEventListener("click", (e) => {
    const alvo = e.target instanceof Element ? e.target.closest("[data-ir]") : null;
    if (alvo instanceof HTMLElement && alvo.dataset.ir) {
      e.preventDefault();
      ir(alvo.dataset.ir);
    }
  });
  window.addEventListener("unhandledrejection", (e) => avisar(mensagemDeErro(e.reason), "erro"));
  renderizar();
}
