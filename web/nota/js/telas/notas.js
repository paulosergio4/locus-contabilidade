/**
 * Notas do mês: lista com a situação de cada uma. Tocar numa nota abre os detalhes:
 * - emitida: baixar PDF e XML, mandar pelo WhatsApp, emitir de novo, cancelar (gestor);
 * - não aceita: o que deu errado em português simples e "corrigir e emitir de novo";
 * - emitindo ou cancelando: aguarde, a tela se atualiza sozinha.
 * #/notas/<id> já abre os detalhes daquela nota.
 */
import { CONFIG } from "../../../compartilhado/js/config.js";
import { competenciaBR, dataHoraBR, documentoBR, reais } from "../../../compartilhado/js/formatos.js";
import { html } from "../../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando, fecharFolha } from "../../../compartilhado/js/ui.js";
import { campo, item, linha, pill, recarregarTela, vazio } from "../../../app/js/componentes.js";
import { abrirArquivo, nomeDoArquivo } from "../arquivos.js";
import { db, mensagemDeErro } from "../banco.js";
import { SITUACOES, diaBR, linkWhatsApp, mensagemDaNota, nomeDoTipo, resumo } from "../calculo.js";
import { explicarRecusa } from "../erros-fiscais.js";
import { contaId, ehGestor, nomeDaEmpresa } from "../estado.js";

/** @typedef {import("../../../tipos").NotaEmitida} NotaEmitida */

/** Texto do botão que leva para onde se corrige o problema. @type {Record<string, string>} */
const ONDE = { conta: "Abrir os dados da empresa", clientes: "Abrir os clientes", notas: "Ver as notas" };

/** Mês aberto na lista (AAAA-MM). Começa no mês atual. */
let mesAberto = diaBR(new Date()).slice(0, 7);

/** @param {string} mes AAAA-MM @param {number} passo */
function somarMes(mes, passo) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + passo, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Detalhes de uma nota na folha. @param {NotaEmitida} n */
function abrirNota(n) {
  const recusa = n.situacao === "recusada" ? explicarRecusa(n.motivo_recusa) : null;
  const zap = linkWhatsApp(mensagemDaNota(n, nomeDaEmpresa()), n.tomador?.telefone);
  // A nota cancelada também tem PDF (com a tarja "cancelada"), para guardar.
  const comArquivo = n.situacao === "autorizada" || n.situacao === "cancelada";
  abrirFolha(html`<h3 class="t">${nomeDoTipo(n.tipo)}${n.numero ? ` nº ${n.numero}` : ""}</h3>
    <p class="s">${pill(SITUACOES[n.situacao])}</p>
    ${
      recusa
        ? html`<div class="aviso ruim">
            <b>${recusa.titulo}</b>${recusa.oQueFazer}
            ${recusa.rota ? html`<button type="button" class="link" data-ir="${recusa.rota}" data-fechar-folha>${ONDE[recusa.rota] ?? "Abrir"}</button>` : ""}
          </div>
          <p class="motivo-tecnico">Motivo técnico: ${n.motivo_recusa ?? "não informado"}</p>`
        : ""
    }
    ${n.situacao === "na_fila" ? html`<div class="aviso">A prefeitura (ou a Sefaz) está conferindo. Leva alguns segundos.</div>` : ""}
    ${n.situacao === "cancelando" ? html`<div class="aviso">O cancelamento foi pedido e está sendo conferido.</div>` : ""}
    ${linha("Cliente", n.tomador?.nome || "Cliente sem CPF")}
    ${n.tomador?.documento ? linha("CPF/CNPJ", documentoBR(n.tomador.documento)) : ""}
    ${linha("O quê", n.itens.map((i) => (i.quantidade > 1 ? `${i.quantidade}x ${i.descricao}` : i.descricao)).join(", "))}
    ${linha("Valor", reais(n.valor_centavos))}
    ${linha("Pedida em", dataHoraBR(n.pedida_em))}
    ${n.autorizada_em ? linha("Emitida em", dataHoraBR(n.autorizada_em)) : ""}
    ${n.extra ? linha("Cobrança", "Nota extra (acima do plano)") : ""}
    ${n.motivo_cancelamento ? linha("Motivo do cancelamento", n.motivo_cancelamento) : ""}
    <div class="acoes-nota">
      ${comArquivo && n.link_pdf ? html`<button type="button" class="btn" data-arquivo="pdf">Baixar PDF</button>` : ""}
      ${n.situacao === "autorizada" ? html`<a class="btn ghost" href="${zap}" target="_blank" rel="noopener">Mandar pelo WhatsApp</a>` : ""}
      ${comArquivo && n.link_xml ? html`<button type="button" class="btn ghost" data-arquivo="xml">Baixar XML</button>` : ""}
      ${
        n.situacao === "recusada"
          ? html`<button type="button" class="btn" data-ir="emitir/${n.id}" data-fechar-folha>Corrigir e emitir de novo</button>
              <a class="btn ghost" href="https://wa.me/${CONFIG.whatsapp}" rel="noopener">Falar com a Lócus</a>`
          : html`<button type="button" class="btn ghost" data-ir="emitir/${n.id}" data-fechar-folha>Emitir de novo</button>`
      }
      ${
        n.situacao === "autorizada" && ehGestor()
          ? html`<button type="button" class="link" id="cancelar-nota">Cancelar esta nota</button>`
          : ""
      }
    </div>`);
  document.getElementById("cancelar-nota")?.addEventListener("click", () => abrirCancelamento(n));
  for (const botao of document.querySelectorAll("#sheet [data-arquivo]")) {
    botao.addEventListener("click", () =>
      baixar(n, /** @type {"pdf" | "xml"} */ (botao.getAttribute("data-arquivo"))),
    );
  }
}

/**
 * Abre o PDF ou o XML da nota por link assinado (temporário).
 * @param {NotaEmitida} n
 * @param {"pdf" | "xml"} tipo
 */
async function baixar(n, tipo) {
  const caminho = tipo === "pdf" ? n.link_pdf : n.link_xml;
  if (!caminho) return;
  try {
    await abrirArquivo(caminho, nomeDoArquivo(n.numero, tipo));
  } catch (erro) {
    avisar(`Não consegui abrir o arquivo. ${mensagemDeErro(erro)}`, "erro");
  }
}

/** Pedido de cancelamento, com o motivo exigido pela Sefaz e pela prefeitura. @param {NotaEmitida} n */
function abrirCancelamento(n) {
  abrirFolha(html`<h3 class="t">Cancelar a nota</h3>
    <p class="s">
      Cancele só se o serviço não foi feito ou se a nota saiu com erro. Depois de cancelada, ela não volta. Na nota
      de produto, o prazo é de 24 horas.
    </p>
    <form id="form-cancelar" novalidate>
      ${campo({ nome: "motivo", rotulo: "Por que cancelar?", tipo: "area", obrigatorio: true, max: 255, dica: "Ex.: valor digitado errado, vou emitir outra" })}
      <button class="btn" type="submit">Pedir cancelamento</button>
      <p class="erro-form" role="alert"></p>
    </form>`);
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-cancelar"));
  const erro = /** @type {HTMLElement} */ (form.querySelector(".erro-form"));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const motivo = String(new FormData(form).get("motivo") ?? "").trim();
    if (motivo.length < 15) return void (erro.textContent = "Explique com pelo menos 15 letras.");
    try {
      await comCarregando(form.querySelector('button[type="submit"]'), async () => {
        const { error } = await db().rpc("nota_pedir_cancelamento", { p_nota: n.id, p_motivo: motivo });
        if (error) throw error;
      });
      fecharFolha();
      avisar("Cancelamento pedido.");
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });
}

/**
 * @param {import("../navegacao.js").Contexto} ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(ctx) {
  const inicio = new Date(`${mesAberto}-01T00:00:00-03:00`).toISOString();
  const fim = new Date(`${somarMes(mesAberto, 1)}-01T00:00:00-03:00`).toISOString();
  const { data, error } = await db()
    .from("nota_emitidas")
    .select("*")
    .eq("conta_id", contaId())
    .gte("pedida_em", inicio)
    .lt("pedida_em", fim)
    .order("pedida_em", { ascending: false });
  if (error) throw error;
  /** @type {NotaEmitida[]} */
  const notas = /** @type {NotaEmitida[]} */ (data ?? []);
  const r = resumo(notas);
  const esteMes = mesAberto === diaBR(new Date()).slice(0, 7);
  const aguardando = notas.some((n) => n.situacao === "na_fila" || n.situacao === "cancelando");

  /** Nota pedida pelo endereço (#/notas/<id>), mesmo que seja de outro mês. */
  let pedida = notas.find((n) => n.id === ctx.parametro) ?? null;
  if (ctx.parametro && !pedida) {
    const uma = await db().from("nota_emitidas").select("*").eq("id", ctx.parametro).maybeSingle();
    pedida = /** @type {NotaEmitida | null} */ (uma.data);
  }

  const conteudo = html`<h2 class="t">Notas</h2>
    <div class="mes">
      <button type="button" class="btn ghost" data-mes="-1" aria-label="Mês anterior">‹</button>
      <b>${competenciaBR(`${mesAberto}-01`)}</b>
      <button type="button" class="btn ghost" data-mes="1" aria-label="Próximo mês" ${esteMes ? "disabled" : ""}>›</button>
    </div>
    <p class="s centro">${r.quantidade} ${r.quantidade === 1 ? "nota" : "notas"} · ${reais(r.faturado)}</p>
    <button type="button" class="btn emitir" data-ir="emitir">Emitir nota</button>
    <div class="sp"></div>
    ${
      notas.length
        ? html`<div class="lista">
          ${notas.map((n) =>
            item({
              icone: "nota",
              titulo: n.tomador?.nome || "Cliente sem CPF",
              detalhe: `${n.numero ? `nº ${n.numero} · ` : ""}${dataHoraBR(n.pedida_em)}`,
              direita: html`<b>${reais(n.valor_centavos)}</b>${pill(SITUACOES[n.situacao])}`,
              atributos: { "data-nota": n.id },
            }),
          )}
        </div>`
        : vazio(esteMes ? "Nenhuma nota este mês ainda." : "Nenhuma nota neste mês.")
    }`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.addEventListener(
        "click",
        (e) => {
          const alvo = e.target instanceof Element ? e.target.closest("[data-nota], [data-mes]") : null;
          if (!(alvo instanceof HTMLElement)) return;
          if (alvo.dataset.mes) {
            mesAberto = somarMes(mesAberto, Number(alvo.dataset.mes));
            return recarregarTela();
          }
          const nota = notas.find((n) => n.id === alvo.dataset.nota);
          if (nota) abrirNota(nota);
        },
        { signal: sinal },
      );
      if (pedida) {
        // Abre uma vez só: tira o id do endereço sem recarregar a tela.
        history.replaceState(null, "", "#/notas");
        abrirNota(pedida);
      }
      // Nota na fila: confere de novo a cada 5 segundos até sair o resultado.
      if (aguardando) {
        const tique = window.setTimeout(() => {
          if (!document.getElementById("sheet")?.classList.contains("on")) recarregarTela();
        }, 5000);
        sinal.addEventListener("abort", () => clearTimeout(tique));
      }
    },
  };
}
