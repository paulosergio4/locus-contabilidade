/**
 * Tela do funcionário: relógio, botão grande "Bater ponto", batidas de hoje e comprovante.
 * A localização é pedida a cada batida; se a pessoa negar ou o GPS falhar, a batida
 * acontece do mesmo jeito (a lei não deixa bloquear) e o gerente vê que veio sem local.
 */
import { documentoBR } from "../../../compartilhado/js/formatos.js";
import { html } from "../../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando } from "../../../compartilhado/js/ui.js";
import { linha, vazio } from "../../../app/js/componentes.js";
import { db } from "../banco.js";
import { cpfMascarado, diaBR, duracao, horaBR, minutosTrabalhados, nomeDaBatida } from "../calculo.js";
import { estado, nomeDaEmpresa } from "../estado.js";

/**
 * @typedef {import("../../../tipos").PontoMarcacao} PontoMarcacao
 */

/**
 * Pede a localização ao celular. Nunca trava: depois de 8 segundos segue sem ela.
 * @returns {Promise<{ latitude: number, longitude: number, precisao: number } | null>}
 */
function localizacao() {
  if (!("geolocation" in navigator)) return Promise.resolve(null);
  return new Promise((resolver) => {
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolver({ latitude: p.coords.latitude, longitude: p.coords.longitude, precisao: p.coords.accuracy }),
      () => resolver(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 },
    );
  });
}

/** Batidas de hoje de quem está logado, da mais antiga para a mais nova. */
async function batidasDeHoje() {
  const inicio = new Date(`${diaBR(new Date())}T00:00:00-03:00`).toISOString();
  const { data, error } = await db()
    .from("ponto_marcacoes")
    .select("id, nsr, marcado_em, origem, fora_da_area, distancia_metros, hash")
    .eq("funcionario_id", estado.eu?.id ?? "")
    .gte("marcado_em", inicio)
    .order("marcado_em");
  if (error) throw error;
  return /** @type {PontoMarcacao[]} */ (data ?? []);
}

/**
 * Comprovante da batida (Portaria 671, art. 79). O PDF assinado vem numa próxima etapa.
 * @param {PontoMarcacao} m
 */
function comprovante(m) {
  const c = estado.conta?.contas;
  return html`<h3 class="t">Comprovante de ponto</h3>
    <div class="comprovante">
      ${linha("Empresa", c?.razao_social)} ${linha("CNPJ/CPF", documentoBR(c?.documento ?? ""))} ${linha("Funcionário", estado.eu?.nome)}
      ${linha("CPF", cpfMascarado(estado.eu?.cpf ?? ""))}
      ${linha("Data", new Date(m.marcado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }))}
      ${linha("Hora", horaBR(m.marcado_em))} ${linha("NSR", String(m.nsr).padStart(9, "0"))}
      <p class="hash"><span>Código de segurança (SHA-256)</span><code>${m.hash}</code></p>
    </div>
    <p class="s">Guarde este comprovante. Ele também fica sempre disponível aqui no app.</p>`;
}

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const batidas = await batidasDeHoje();
  const proxima = nomeDaBatida(batidas.length);
  const conteudo = html`<p class="s">${nomeDaEmpresa()}</p>
    <div class="relogio" aria-live="off">
      <b id="relogio-hora">${horaBR(new Date())}</b>
      <span>${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" })}</span>
    </div>
    <button type="button" class="btn bater" id="bater">Bater ponto<small>${proxima}</small></button>
    <p class="s centro">A localização é registrada junto, se o celular permitir.</p>
    <h3 class="sec">Hoje · ${duracao(minutosTrabalhados(batidas))} trabalhadas</h3>
    ${
      batidas.length
        ? html`<div class="lista">
          ${batidas.map(
            (b, i) => html`<button type="button" class="item" data-comprovante="${b.id}">
              <span class="tx"><b>${nomeDaBatida(i)}</b><span>NSR ${b.nsr}${b.fora_da_area ? " · fora da área" : ""}</span></span>
              <span class="vl">${horaBR(b.marcado_em)}</span>
            </button>`,
          )}
        </div>`
        : vazio("Nenhuma batida hoje ainda.")
    }
    <div class="sp"></div>
    <button type="button" class="btn ghost" data-ir="ajustes">Esqueci de bater / pedir ajuste</button>`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      // Relógio andando enquanto a tela estiver aberta.
      const relogio = raiz.querySelector("#relogio-hora");
      const tique = window.setInterval(() => {
        if (relogio) relogio.textContent = horaBR(new Date());
      }, 1000);
      sinal.addEventListener("abort", () => clearInterval(tique));

      raiz.querySelector("#bater")?.addEventListener(
        "click",
        async (e) => {
          const botao = /** @type {HTMLButtonElement} */ (e.currentTarget);
          await comCarregando(botao, async () => {
            const local = await localizacao();
            const { data, error } = await db().rpc("bater_ponto", {
              p_conta: estado.conta?.conta_id,
              p_latitude: local?.latitude ?? null,
              p_longitude: local?.longitude ?? null,
              p_precisao_metros: local?.precisao ?? null,
            });
            if (error) throw error;
            const marcacao = /** @type {PontoMarcacao} */ (data);
            avisar(`Ponto registrado às ${horaBR(marcacao.marcado_em)}.`);
            if (!local) avisar("Ponto registrado sem localização. Ative o GPS na próxima.", "erro");
            abrirFolha(comprovante(marcacao));
            document.dispatchEvent(new CustomEvent("recarregar-tela"));
          });
        },
        { signal: sinal },
      );

      raiz.addEventListener(
        "click",
        (e) => {
          const alvo = e.target instanceof Element ? e.target.closest("[data-comprovante]") : null;
          if (!(alvo instanceof HTMLElement)) return;
          const m = batidas.find((b) => b.id === alvo.dataset.comprovante);
          if (m) abrirFolha(comprovante(m));
        },
        { signal: sinal },
      );
    },
  };
}
