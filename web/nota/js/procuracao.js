/**
 * Autorização para a Lócus emitir as notas da empresa (procuração eletrônica).
 *
 * O MEI quase nunca tem certificado digital, e a API nacional da NFS-e exige um. Por isso
 * a Lócus Tecnologia tem um certificado próprio e emite como procuradora: cada empresa
 * autoriza a Lócus uma vez, no Portal de Serviços da Receita Federal. Quem já tem
 * certificado próprio pode continuar usando o dele (aí não precisa de procuração).
 *
 * Situações (tabela ecossistema.nota_procuracoes):
 *   nao_feita → falta autorizar · informada → a pessoa disse que autorizou ·
 *   confirmada → o governo aceitou uma nota · recusada → o governo não achou a procuração.
 * Base: FAQ oficial da NFS-e (gov.br/nfse), Assuntos 17.7, 28.2 e 28.6.
 */
import { documentoBR } from "../../compartilhado/js/formatos.js";
import { html } from "../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando, fecharFolha } from "../../compartilhado/js/ui.js";
import { recarregarTela } from "../../app/js/componentes.js";
import { db, mensagemDeErro } from "./banco.js";

/**
 * @typedef {"nao_feita" | "informada" | "confirmada" | "recusada"} SituacaoProcuracao
 * @typedef {import("../../tipos").NotaCertificado} NotaCertificado
 * @typedef {{ situacao: SituacaoProcuracao, certificado: NotaCertificado | null }} Autorizacao
 * @typedef {import("../../app/js/rotulos.js").TomPill} TomPill
 */

/** Portal de Serviços da Receita Federal, onde fica "Minhas autorizações de acesso". */
export const PORTAL_RECEITA = "https://servicos.receitafederal.gov.br/";

/** Texto e cor de cada situação, para Conta e Início. */
export const SITUACOES_PROCURACAO = {
  nao_feita: /** @type {[string, TomPill]} */ (["Falta autorizar", "due"]),
  informada: /** @type {[string, TomPill]} */ (["Autorização enviada", "new"]),
  confirmada: /** @type {[string, TomPill]} */ (["Autorizada", "ok"]),
  recusada: /** @type {[string, TomPill]} */ (["Receita não achou a autorização", "bad"]),
};

/**
 * Lê a procuração e o certificado próprio da empresa.
 * @param {string} contaId
 * @returns {Promise<Autorizacao>}
 */
export async function carregarAutorizacao(contaId) {
  const [procuracao, certificado] = await Promise.all([
    db().from("nota_procuracoes").select("situacao").eq("conta_id", contaId).maybeSingle(),
    db().from("nota_certificados").select("*").eq("conta_id", contaId).maybeSingle(),
  ]);
  if (procuracao.error) throw procuracao.error;
  if (certificado.error) throw certificado.error;
  return {
    situacao: procuracao.data?.situacao ?? "nao_feita",
    certificado: certificado.data ?? null,
  };
}

/**
 * A empresa já pode emitir? Com certificado próprio, ou com a Lócus autorizada
 * (ou pelo menos informada: o emissor confirma na primeira nota).
 * @param {Autorizacao | null | undefined} a
 */
export function podeEmitir(a) {
  return Boolean(a && (a.certificado || a.situacao === "informada" || a.situacao === "confirmada"));
}

/**
 * Passo a passo da autorização na Receita, numa folha.
 * @param {{ contaId: string, gestor: boolean, aoInformar: (s: SituacaoProcuracao) => void }} opcoes
 */
export async function abrirAutorizacao({ contaId, gestor, aoInformar }) {
  const { data, error } = await db().rpc("nota_procuradora");
  /** @type {{ titular: string, documento: string } | undefined} */
  const procuradora = error ? undefined : data?.[0];
  const documento = procuradora ? documentoBR(procuradora.documento) : "";
  const tipoDoc = procuradora?.documento.length === 11 ? "CPF" : "CNPJ";

  abrirFolha(html`<h3 class="t">Autorizar a Lócus</h3>
    <p class="s">
      Para emitir a nota pela sua empresa, a Receita pede uma autorização. É de graça, feita uma vez só, e você pode
      tirar quando quiser. Leva uns 5 minutos.
    </p>
    <ol class="roteiro">
      <li>
        Abra o <b>Portal de Serviços da Receita Federal</b> e entre com a sua conta <b>gov.br</b> (nível prata ou ouro).
        <a class="btn ghost" href="${PORTAL_RECEITA}" target="_blank" rel="noopener">Abrir o portal da Receita</a>
      </li>
      <li>Vá em <b>Controle de acesso → Minhas autorizações de acesso</b>. Se ele pedir, escolha o CNPJ da sua empresa.</li>
      <li>
        Toque em <b>Nova autorização</b> e informe o ${tipoDoc} da Lócus:
        ${
          procuradora
            ? html`<span class="copiar"><b>${documento}</b> <small>${procuradora.titular}</small>
                <button type="button" class="link" id="copiar-doc">Copiar</button></span>`
            : html`<span class="s">a Lócus está terminando de preparar a emissão e avisa você pelo WhatsApp.</span>`
        }
      </li>
      <li>Nos serviços, marque <b>só os da NFS-e</b> (nota fiscal de serviço). Escolha a validade (sugestão: 1 ano) e toque em <b>Assinar</b>.</li>
      <li>Volte aqui e toque em <b>Já autorizei</b>. A Lócus aceita do lado dela em até 1 dia útil.</li>
    </ol>
    ${
      gestor
        ? html`<button type="button" class="btn" id="ja-autorizei" ${procuradora ? "" : "disabled"}>Já autorizei</button>`
        : html`<p class="s">Quem autoriza é o dono ou o gerente da empresa. Mostre esta tela para ele.</p>`
    }
    <p class="erro-form" role="alert"></p>`);

  document.getElementById("copiar-doc")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(procuradora?.documento ?? "");
      avisar(`${tipoDoc} copiado.`);
    } catch (_) {
      avisar(`Não consegui copiar. Anote: ${documento}`, "erro");
    }
  });
  const botao = document.getElementById("ja-autorizei");
  botao?.addEventListener("click", async () => {
    const erro = /** @type {HTMLElement} */ (document.querySelector("#sheet .erro-form"));
    try {
      await comCarregando(/** @type {HTMLButtonElement} */ (botao), async () => {
        const r = await db().rpc("nota_informar_procuracao", { p_conta: contaId });
        if (r.error) throw r.error;
        aoInformar(/** @type {SituacaoProcuracao} */ (r.data));
      });
      fecharFolha();
      avisar("Pronto! A primeira nota confirma que a autorização deu certo.");
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });
}
