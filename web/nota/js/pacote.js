/**
 * Compra de pacote de notas: o dono ou o gerente toca em "Comprar 10 notas por R$ 29,90"
 * (ou 50 notas por R$ 79,90),
 * a função nota-pacote-comprar (no servidor) cria a cobrança no Asaas e devolve o link de
 * pagamento (Pix, boleto ou cartão, na página do próprio Asaas). Quando o Asaas avisa que foi
 * pago, a função asaas-aviso põe as notas no saldo. Ver ecossistema/supabase/functions/.
 */
import { CONFIG } from "../../compartilhado/js/config.js";
import { html } from "../../compartilhado/js/html.js";
import { avisar, comCarregando } from "../../compartilhado/js/ui.js";
import { db, mensagemDeErro } from "./banco.js";
import { pacoteSugerido, textoComprar } from "./calculo.js";

/**
 * Pede a cobrança do pacote e devolve o link para pagar.
 * Tocar de novo antes de pagar devolve a mesma cobrança, sem criar outra.
 * @param {string} contaId
 * @param {string} tipo "10" ou "50"
 * @returns {Promise<string>}
 */
export async function pedirLinkDoPacote(contaId, tipo) {
  const {
    data: { session },
  } = await db().auth.getSession();
  if (!session) throw new Error("Entre de novo para comprar.");
  const resposta = await fetch(`${CONFIG.supabaseUrl}/functions/v1/nota-pacote-comprar`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: CONFIG.supabaseChave,
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ conta_id: contaId, tipo }),
  });
  /** @type {{ link?: string, erro?: string }} */
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok || !dados.link) {
    throw new Error(dados.erro || "Não deu para abrir o pagamento agora. Tente de novo em alguns minutos.");
  }
  return dados.link;
}

/**
 * Link de pagamento conferido: só https e só do Asaas (asaas.com ou subdomínio).
 * @param {string} link
 * @returns {string}
 */
export function linkDoAsaas(link) {
  const url = new URL(link);
  if (url.protocol !== "https:" || !/(^|\.)asaas\.com$/.test(url.hostname)) {
    throw new Error("Link de pagamento inesperado. Fale com a Lócus.");
  }
  return url.href;
}

/**
 * Liga os botões de compra de uma tela: [data-comprar="10" | "50"] pede a cobrança e abre o
 * pagamento; [data-pagar="<link>"] abre um pagamento que já existe. Escuta na raiz, então vale
 * também para botões que aparecem depois (os passos do Emitir).
 * A aba é aberta já no toque (antes de esperar o servidor) para o celular não bloquear.
 * @param {HTMLElement} raiz
 * @param {AbortSignal} sinal
 * @param {string} contaId
 */
export function ligarCompra(raiz, sinal, contaId) {
  raiz.addEventListener(
    "click",
    async (ev) => {
      const alvo = ev.target instanceof Element ? ev.target.closest("[data-comprar], [data-pagar]") : null;
      if (!(alvo instanceof HTMLButtonElement)) return;
      if (alvo.dataset.pagar !== undefined) {
        try {
          window.open(linkDoAsaas(alvo.dataset.pagar), "_blank", "noopener");
        } catch (erro) {
          avisar(mensagemDeErro(erro), "erro");
        }
        return;
      }
      const aba = window.open("", "_blank");
      await comCarregando(alvo, async () => {
        try {
          const link = linkDoAsaas(await pedirLinkDoPacote(contaId, alvo.dataset.comprar ?? "10"));
          if (aba) aba.location.href = link;
          else window.location.assign(link);
          avisar("Pague na página do Asaas. As notas entram no saldo assim que o pagamento cair.");
        } catch (erro) {
          aba?.close();
          avisar(mensagemDeErro(erro), "erro");
        }
      });
    },
    { signal: sinal },
  );
}

/**
 * Botões de compra: o pacote mais indicado primeiro (o de 50 para empresa fora do MEI),
 * o outro discreto embaixo. Quem não é dono nem gerente vê só um recado.
 * @param {boolean} gestor
 * @param {string | null | undefined} plano
 */
export function botoesDeCompra(gestor, plano) {
  if (!gestor) return html`<p class="s">Para comprar mais notas, peça ao dono ou ao gerente da empresa.</p>`;
  const primeiro = pacoteSugerido(plano);
  const outro = primeiro === "10" ? "50" : "10";
  return html`<button type="button" class="btn" data-comprar="${primeiro}">${textoComprar(primeiro)}</button>
    <button type="button" class="btn ghost" data-comprar="${outro}">${textoComprar(outro)}</button>
    <p class="s">Pix, boleto ou cartão, na página do Asaas. As notas não vencem.</p>`;
}
