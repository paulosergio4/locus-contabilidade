/**
 * Instalar o Lócus Ponto no celular, como app na tela inicial (sem loja de apps).
 * - Android e computador (Chrome, Edge): o navegador avisa que dá para instalar; guardamos esse
 *   aviso e abrimos a instalação quando a pessoa toca em "Instalar no celular".
 * - iPhone (Safari) e navegadores sem esse aviso: mostramos o passo a passo pelo menu.
 * Qualquer botão com `data-instalar` abre a instalação.
 */
import { html } from "../../compartilhado/js/html.js";
import { abrirFolha, avisar } from "../../compartilhado/js/ui.js";

/**
 * Aviso de instalação do navegador (BeforeInstallPromptEvent), guardado até a pessoa tocar no botão.
 * @type {(Event & { prompt: () => Promise<void>, userChoice: Promise<{ outcome: string }> }) | null}
 */
let pedido = null;

/** O Ponto já está aberto como app instalado? */
export function jaInstalado() {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    /** @type {{ standalone?: boolean }} */ (navigator).standalone === true
  );
}

function ehIphone() {
  // iPad novo se apresenta como Mac, mas tem tela de toque.
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1)
  );
}

/** Botão para pôr nas telas. Some quando o Ponto já está instalado. */
export function botaoInstalar(classe = "btn ghost") {
  return jaInstalado()
    ? ""
    : html`<button type="button" class="${classe}" data-instalar>Instalar no celular</button>`;
}

function passoAPasso() {
  return ehIphone()
    ? html`<h3 class="t">Instalar no iPhone</h3>
        <ol class="passos">
          <li>Abra este endereço no <b>Safari</b>.</li>
          <li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li>
          <li>Toque em <b>Adicionar à Tela de Início</b> e depois em <b>Adicionar</b>.</li>
        </ol>
        <p class="s">O ícone do Lócus Ponto aparece junto com os outros apps.</p>`
    : html`<h3 class="t">Instalar no celular</h3>
        <ol class="passos">
          <li>Abra este endereço no <b>Chrome</b>.</li>
          <li>Toque no menu <b>⋮</b> (os três pontinhos, em cima à direita).</li>
          <li>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li>
        </ol>
        <p class="s">O ícone do Lócus Ponto aparece junto com os outros apps.</p>`;
}

/** Abre a instalação do navegador, ou o passo a passo quando não há. */
export async function instalar() {
  if (!pedido) return abrirFolha(passoAPasso());
  const aviso = pedido;
  pedido = null; // o navegador só deixa usar uma vez
  await aviso.prompt();
  const { outcome } = await aviso.userChoice;
  if (outcome === "accepted") avisar("Pronto! O Lócus Ponto está na tela inicial.");
}

/** Liga a instalação. Chamar uma vez, logo ao abrir a página. */
export function prepararInstalacao() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    pedido = /** @type {typeof pedido} */ (e);
  });
  window.addEventListener("appinstalled", () => {
    pedido = null;
    document.querySelectorAll("[data-instalar]").forEach((botao) => botao.remove());
  });
  document.addEventListener("click", (e) => {
    const alvo = e.target instanceof Element ? e.target.closest("[data-instalar]") : null;
    if (!alvo) return;
    e.preventDefault();
    instalar().catch(() => abrirFolha(passoAPasso()));
  });
}
