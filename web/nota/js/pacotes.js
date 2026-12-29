/**
 * Comprar notas: os pacotes do Lócus Nota (sem mensalidade, as notas não vencem).
 * Enquanto a cobrança automática não fica pronta, o pedido vai pelo WhatsApp da Lócus com a
 * mensagem pronta; a Lócus confirma o pagamento e registra o pacote (ecossistema_privado.nota_creditar_pacote).
 */
import { CONFIG } from "../../compartilhado/js/config.js";
import { reais } from "../../compartilhado/js/formatos.js";
import { html } from "../../compartilhado/js/html.js";
import { abrirFolha } from "../../compartilhado/js/ui.js";
import { PACOTES, mensagemDoPacote, textoDoSaldo } from "./calculo.js";
import { estado, nomeDaEmpresa } from "./estado.js";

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
      O pedido vai pelo WhatsApp da Lócus. Você paga por Pix, boleto ou cartão, e as notas entram no saldo assim que o
      pagamento é confirmado.
    </p>`);
}
