/**
 * Instalar o Lócus Ponto no celular, como app na tela inicial (sem loja de apps).
 * - Android e computador (Chrome, Edge): o navegador avisa que dá para instalar; guardamos esse
 *   aviso e abrimos a instalação quando a pessoa toca em "Instalar no celular".
 * - iPhone e navegadores sem esse aviso: mostramos o passo a passo pelo menu. No iPhone o passo a passo
 *   muda conforme o navegador (Safari, Chrome, ou o navegador de dentro de outro app, que não instala).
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

/**
 * Em que aparelho e navegador o Ponto está aberto, para mostrar o passo a passo certo.
 * - "iphone-safari": iPhone ou iPad no Safari (o jeito garantido de instalar no iPhone);
 * - "iphone-outro": Chrome, Edge ou Firefox no iPhone (o iOS 16.4 em diante também deixa);
 * - "iphone-app": navegador de dentro de outro app (WhatsApp, Instagram, Facebook...), que não instala;
 * - "outro": Android, computador.
 * @param {string} agente navigator.userAgent
 * @param {number} toques navigator.maxTouchPoints
 * @returns {"iphone-safari" | "iphone-outro" | "iphone-app" | "outro"}
 */
export function qualAparelho(agente, toques) {
  // iPad novo se apresenta como Mac, mas tem tela de toque.
  const apple = /iphone|ipad|ipod/i.test(agente) || (agente.includes("Macintosh") && toques > 1);
  if (!apple) return "outro";
  if (
    /FBAN|FBAV|Instagram|WhatsApp|Line\/|GSA\/|Snapchat|TikTok|musical_ly|Twitter|LinkedInApp/i.test(agente)
  )
    return "iphone-app";
  if (/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|YaBrowser/.test(agente)) return "iphone-outro";
  // Navegador embutido de outros apps costuma não ter "Safari/" no nome.
  if (!/Safari\//.test(agente)) return "iphone-app";
  return "iphone-safari";
}

const aparelho = () => qualAparelho(navigator.userAgent, navigator.maxTouchPoints);

/** Endereço do Ponto, para abrir no Safari. */
const enderecoDoPonto = () => new URL("./", location.href).href;

/**
 * Está num celular ou tablet? No computador não oferecemos "Instalar no celular".
 * @param {string} agente navigator.userAgent
 * @param {number} toques navigator.maxTouchPoints
 */
export function ehCelular(agente, toques) {
  return qualAparelho(agente, toques) !== "outro" || /Android|Mobi|iPhone|iPad|iPod/i.test(agente);
}

/** Botão para pôr nas telas. Só aparece no celular e some quando o Ponto já está instalado. */
export function botaoInstalar(classe = "btn ghost") {
  return jaInstalado() || !ehCelular(navigator.userAgent, navigator.maxTouchPoints)
    ? ""
    : html`<button type="button" class="${classe}" data-instalar>Instalar no celular</button>`;
}

const copiar = () =>
  html`<p class="s endereco">${enderecoDoPonto()}</p>
    <button type="button" class="btn ghost" data-copiar-endereco>Copiar o endereço</button>`;

function passoAPasso() {
  switch (aparelho()) {
    case "iphone-safari":
      return html`<h3 class="t">Instalar no iPhone</h3>
        <ol class="passos">
          <li>
            Toque em <b>Compartilhar</b> (o quadrado com a seta para cima). Se não aparecer, toque antes nos
            <b>⋯</b> (três pontinhos) perto do endereço.
          </li>
          <li>Toque em <b>Adicionar à Tela de Início</b>. Se não aparecer, role a lista para baixo.</li>
          <li>Deixe ligada a opção de abrir como app, se aparecer, e toque em <b>Adicionar</b>.</li>
        </ol>
        <p class="s">O ícone do Lócus Ponto aparece junto com os outros apps. Abra o Ponto sempre por ele.</p>`;
    case "iphone-outro":
      return html`<h3 class="t">Instalar no iPhone</h3>
        <ol class="passos">
          <li>Toque em <b>Compartilhar</b> (no Chrome, fica no alto, ao lado do endereço).</li>
          <li>Toque em <b>Adicionar à Tela de Início</b> e depois em <b>Adicionar</b>.</li>
        </ol>
        <p class="s">Se essa opção não aparecer, copie o endereço e abra no <b>Safari</b>.</p>
        ${copiar()}`;
    case "iphone-app":
      return html`<h3 class="t">Abra no Safari para instalar</h3>
        <p class="s">
          O Ponto foi aberto dentro de outro app, e assim o iPhone não deixa instalar. Copie o endereço, abra o
          <b>Safari</b>, cole na barra de endereço e toque em <b>Instalar no celular</b> de novo.
        </p>
        ${copiar()}`;
    default:
      return html`<h3 class="t">Instalar no celular</h3>
        <ol class="passos">
          <li>Abra este endereço no <b>Chrome</b>.</li>
          <li>Toque no menu <b>⋮</b> (os três pontinhos, em cima à direita).</li>
          <li>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li>
        </ol>
        <p class="s">O ícone do Lócus Ponto aparece junto com os outros apps.</p>`;
  }
}

async function copiarEndereco() {
  try {
    await navigator.clipboard.writeText(enderecoDoPonto());
    avisar("Endereço copiado. Agora abra o Safari e cole.");
  } catch {
    avisar("Não deu para copiar. Toque e segure o endereço acima para copiar.");
  }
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
    const elemento = e.target instanceof Element ? e.target : null;
    if (elemento?.closest("[data-copiar-endereco]")) {
      e.preventDefault();
      copiarEndereco();
      return;
    }
    const alvo = elemento?.closest("[data-instalar]");
    if (!alvo) return;
    e.preventDefault();
    instalar().catch(() => abrirFolha(passoAPasso()));
  });
}
