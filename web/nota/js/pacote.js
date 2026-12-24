/**
 * Compra de pacote de notas: o dono ou o gerente toca em "Comprar 10 notas por R$ 29,90",
 * a função nota-pacote-comprar (no servidor) cria a cobrança no Asaas e devolve o link de
 * pagamento (Pix, boleto ou cartão, na página do próprio Asaas). Quando o Asaas avisa que foi
 * pago, a função asaas-aviso põe as notas no saldo. Ver ecossistema/supabase/functions/.
 */
import { CONFIG } from "../../compartilhado/js/config.js";
import { avisar, comCarregando } from "../../compartilhado/js/ui.js";
import { db, mensagemDeErro } from "./banco.js";

/**
 * Pede a cobrança do pacote e devolve o link para pagar.
 * Tocar de novo antes de pagar devolve a mesma cobrança, sem criar outra.
 * @param {string} contaId
 * @returns {Promise<string>}
 */
export async function pedirLinkDoPacote(contaId) {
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
    body: JSON.stringify({ conta_id: contaId }),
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
 * Liga os botões de compra de uma tela: [data-comprar] pede a cobrança e abre o pagamento;
 * [data-pagar="<link>"] abre um pagamento que já existe.
 * A aba é aberta já no toque (antes de esperar o servidor) para o celular não bloquear.
 * @param {ParentNode} raiz
 * @param {AbortSignal} sinal
 * @param {string} contaId
 */
export function ligarCompra(raiz, sinal, contaId) {
  raiz.querySelectorAll("[data-comprar]").forEach((botao) =>
    botao.addEventListener(
      "click",
      async () => {
        const aba = window.open("", "_blank");
        await comCarregando(/** @type {HTMLButtonElement} */ (botao), async () => {
          try {
            const link = linkDoAsaas(await pedirLinkDoPacote(contaId));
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
    ),
  );
  raiz.querySelectorAll("[data-pagar]").forEach((botao) =>
    botao.addEventListener(
      "click",
      () => {
        try {
          window.open(linkDoAsaas(/** @type {HTMLElement} */ (botao).dataset.pagar ?? ""), "_blank", "noopener");
        } catch (erro) {
          avisar(mensagemDeErro(erro), "erro");
        }
      },
      { signal: sinal },
    ),
  );
}
