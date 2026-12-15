/**
 * Navegação do Lócus Ponto por endereço (#/bater, #/hoje, #/equipe, #/ajustes).
 * Sem tela no endereço, abre "Bater ponto" (ver rotas.js).
 * Mesmo jeito do app do escritório: cada tela é um módulo em js/telas/ que exporta
 * `montar(contexto)` e devolve { conteudo, aoMontar? }. Ao trocar de tela, os
 * ouvintes antigos são desligados pelo AbortSignal.
 */
import { html, pintar } from "../../compartilhado/js/html.js";
import { ic } from "../../compartilhado/js/icones.js";
import { avisar } from "../../compartilhado/js/ui.js";
import { attrs, carregando } from "../../app/js/componentes.js";
import { mensagemDeErro } from "./banco.js";
import { ehGestor, estado } from "./estado.js";
import { escolherTela, montarMenu, telasDaPessoa } from "./rotas.js";

import * as bater from "./telas/bater.js";
import * as hoje from "./telas/hoje.js";
import * as equipe from "./telas/equipe.js";
import * as ajustes from "./telas/ajustes.js";
import * as conta from "./telas/conta.js";
import * as espelho from "./telas/espelho.js";
import * as mais from "./telas/mais.js";

/**
 * @typedef {{ parametro: string | null, sinal: AbortSignal }} Contexto
 * @typedef {{ conteudo: import("../../compartilhado/js/html.js").HtmlSeguro,
 *   aoMontar?: (raiz: HTMLElement, sinal: AbortSignal) => void }} Tela
 * @typedef {{ montar: (ctx: Contexto) => Promise<Tela> }} ModuloTela
 */

/** @type {Record<string, ModuloTela>} */
const TELAS = { bater, hoje, equipe, ajustes, conta, espelho, mais };

/**
 * Menu da pessoa: as abas de baixo e o que ficou na tela "Mais" (ver rotas.js).
 * Gestor que também é funcionário vê as duas coisas.
 */
export function menuDaPessoa() {
  return montarMenu(telasDaPessoa({ gestor: ehGestor(), bate: Boolean(estado.eu) }));
}

/** Todas as telas que a pessoa pode abrir, inclusive as do "Mais". */
function permitidas() {
  const { abas, mais } = menuDaPessoa();
  return [...abas, ...mais].map(([rota]) => rota);
}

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
  const { abas: lista, mais } = menuDaPessoa();
  // Ajustes e Conta abertos pelo "Mais" deixam a aba "Mais" acesa.
  if (mais.some(([rota]) => rota === ativa)) ativa = "mais";
  const menu = /** @type {HTMLElement} */ (document.getElementById("tabs"));
  menu.style.setProperty("--n-abas", String(lista.length));
  pintar(
    menu,
    html`<div class="marca-menu" aria-hidden="true">
        <svg viewBox="0 0 300 64"><use href="#logo-lockup" /></svg>
      </div>
      ${lista.map(
        ([rota, texto, icone]) =>
          html`<button type="button" data-ir="${rota}" ${attrs({ "aria-current": rota === ativa ? "page" : null })}>
            ${ic(icone)}${texto}
          </button>`,
      )}`,
  );
}

async function renderizar() {
  let { tela, parametro } = rotaAtual();
  const escolhida = escolherTela(tela, permitidas());
  if (escolhida !== tela) {
    tela = escolhida;
    parametro = null;
    history.replaceState(null, "", `#/${tela}`);
  }
  controle.abort();
  controle = new AbortController();
  const sinal = controle.signal;
  pintarAbas(tela);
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
