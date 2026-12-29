/**
 * Comprar notas: os pacotes do Lócus Nota (sem mensalidade, as notas não vencem).
 * O dono ou o gerente compra pelo Asaas: a função nota-pacote-comprar cria a cobrança e o app
 * abre a página de pagamento (Pix, boleto ou cartão); quando o pagamento cai, a função asaas-aviso
 * põe as notas no saldo. Enquanto a compra pelo Asaas não estiver ligada (sem chave no servidor),
 * ou para quem não é dono nem gerente, o pedido vai pelo WhatsApp da Lócus com a mensagem pronta,
 * e a Lócus registra o pacote à mão (ecossistema_privado.nota_creditar_pacote).
 */
import { CONFIG } from "../../compartilhado/js/config.js";
import { reais } from "../../compartilhado/js/formatos.js";
import { html } from "../../compartilhado/js/html.js";
import { abrirFolha, avisar } from "../../compartilhado/js/ui.js";
import { db } from "./banco.js";
import { PACOTES, mensagemDoPacote, textoDoSaldo } from "./calculo.js";
import { contaId, ehGestor, estado, nomeDaEmpresa } from "./estado.js";

/**
 * Link de pagamento conferido: só https e só do Asaas (asaas.com ou subdomínio).
 * @param {string} link
 * @returns {string}
 */
export function linkDoAsaas(link) {
  const url = new URL(link);
  if (url.protocol !== "https:" || !/(^|\.)asaas\.com$/.test(url.hostname)) {
    throw new Error("Link de pagamento inesperado.");
  }
  return url.href;
}

/**
 * Pede ao servidor a cobrança do pacote e devolve o link de pagamento do Asaas, ou null quando a
 * compra pelo Asaas não está ligada (aí o pedido segue pelo WhatsApp).
 * @param {number} notas 10 ou 50
 * @returns {Promise<string | null>}
 */
async function linkDoPacote(notas) {
  const {
    data: { session },
  } = await db().auth.getSession();
  if (!session) return null;
  const resposta = await fetch(`${CONFIG.supabaseUrl}/functions/v1/nota-pacote-comprar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: CONFIG.supabaseChave,
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ conta_id: contaId(), notas }),
  });
  if (resposta.status === 503 || resposta.status === 404) return null;
  /** @type {{ link?: string, erro?: string }} */
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok || !dados.link) throw new Error(dados.erro || "Não deu para abrir o pagamento agora.");
  return linkDoAsaas(dados.link);
}

/**
 * Toque num pacote: abre a aba já no toque (para o celular não bloquear) e depois manda para o
 * pagamento do Asaas ou, se a compra não estiver ligada, para o WhatsApp com o pedido escrito.
 * @param {MouseEvent} ev
 */
async function comprar(ev) {
  const botao = /** @type {HTMLAnchorElement} */ (ev.currentTarget);
  if (!ehGestor()) return; // segue o link do WhatsApp
  ev.preventDefault();
  const aba = window.open("", "_blank");
  const whatsapp = botao.href;
  try {
    const link = await linkDoPacote(Number(botao.dataset.notas));
    if (aba) aba.location.href = link ?? whatsapp;
    else window.location.assign(link ?? whatsapp);
    if (link) avisar("Pague na página do Asaas. As notas entram no saldo assim que o pagamento cair.");
  } catch (erro) {
    aba?.close();
    avisar(erro instanceof Error ? erro.message : "Não deu para abrir o pagamento agora.", "erro");
  }
}

/** Folha com o saldo e os pacotes; cada pacote abre o WhatsApp com o pedido escrito. */
export function abrirPacotes() {
  abrirFolha(html`<h3 class="t">Comprar notas</h3>
    <p class="s">
      ${estado.saldo === null ? "" : estado.saldo > 0 ? `Você tem ${textoDoSaldo(estado.saldo)} no saldo.` : "Seu saldo de notas acabou."} As notas
      dos pacotes não vencem.
    </p>
    <div class="pacotes">
      ${PACOTES.map(
        (p) => html`<a
          class="pacote"
          data-notas="${p.notas}"
          href="https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(mensagemDoPacote(p, nomeDaEmpresa()))}"
          target="_blank"
          rel="noopener"
        >
          <b>${p.notas} notas</b>
          <span>${reais(p.valor_centavos)}</span>
          <small>${reais(Math.round(p.valor_centavos / p.notas))} por nota</small>
        </a>`,
      )}
    </div>
    <p class="s">
      Você paga por Pix, boleto ou cartão, e as notas entram no saldo assim que o pagamento é confirmado.
    </p>`);
  document
    .querySelectorAll("#sheetBody .pacote")
    .forEach((a) => a.addEventListener("click", (ev) => void comprar(/** @type {MouseEvent} */ (ev))));
}
