/**
 * Início: o botão grande de emitir, quanto a empresa faturou no mês, o saldo de notas
 * (com o atalho para comprar mais), o limite do MEI no ano, a próxima guia e as últimas notas
 * com "emitir de novo" em um toque. Se a empresa ainda não autorizou a Lócus a emitir
 * (procuração), um aviso no topo abre o passo a passo.
 */
import { CONFIG } from "../../../compartilhado/js/config.js";
import { dataBR, reais } from "../../../compartilhado/js/formatos.js";
import { html } from "../../../compartilhado/js/html.js";
import { item, pill, vazio } from "../../../app/js/componentes.js";
import { db } from "../banco.js";
import { SITUACOES, inicioDoAno, inicioDoMes, textoDoSaldo, resumo, usoDoLimiteMei } from "../calculo.js";
import { contaId, ehGestor, estado, nomeDaEmpresa, semSaldo } from "../estado.js";
import { abrirPacotes } from "../pacotes.js";
import { abrirAutorizacao, podeEmitir } from "../procuracao.js";

/**
 * @typedef {import("../../../tipos").NotaEmitida} NotaEmitida
 * @typedef {import("../../../tipos").NotaGuia} NotaGuia
 */

/** Barra do limite de R$ 81 mil do MEI. @param {number} faturadoNoAno */
function barraMei(faturadoNoAno) {
  const uso = usoDoLimiteMei(faturadoNoAno);
  const textos = {
    ok: `Faltam ${reais(uso.falta)} para o limite do MEI este ano.`,
    perto: `Atenção: faltam só ${reais(uso.falta)} para o limite do MEI. Fale com a Lócus antes de passar.`,
    passou: "A empresa passou do limite do MEI. Fale com a Lócus para ver o próximo passo.",
  };
  return html`<div class="limite ${uso.nivel}">
    <p><b>${reais(faturadoNoAno)}</b> de R$ 81.000,00 no ano</p>
    <div class="barra"><i style="width:${Math.min(100, uso.percentual)}%"></i></div>
    <small>${textos[uso.nivel]}</small>
  </div>`;
}

/** Antes do lançamento: deixa claro que ainda não sai nota de verdade. */
export function avisoPreLancamento() {
  return html`<div class="aviso">
    <b>Lócus Nota em pré-lançamento</b>
    Você já pode cadastrar clientes e serviços e ver como a nota é feita, passo a passo. A emissão de notas de verdade
    abre no lançamento, no começo de 2027, e a gente avisa você pelo WhatsApp.
  </div>`;
}

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const conta = contaId();
  const [doAno, guias] = await Promise.all([
    db()
      .from("nota_emitidas")
      .select("id, tipo, situacao, valor_centavos, pedida_em, tomador, itens")
      .eq("conta_id", conta)
      .gte("pedida_em", inicioDoAno())
      .order("pedida_em", { ascending: false }),
    db()
      .from("nota_guias")
      .select("id, tipo, competencia, valor_centavos, vencimento, situacao")
      .eq("conta_id", conta)
      .in("situacao", ["aberta", "vencida"])
      .order("vencimento", { ascending: true })
      .limit(1),
  ]);
  if (doAno.error) throw doAno.error;
  if (guias.error) throw guias.error;

  /** @type {NotaEmitida[]} */
  const notasAno = /** @type {NotaEmitida[]} */ (doAno.data ?? []);
  const notasMes = notasAno.filter((n) => n.pedida_em >= inicioDoMes());
  const mes = resumo(notasMes);
  const ano = resumo(notasAno);
  /** @type {Pick<NotaGuia, "tipo" | "valor_centavos" | "vencimento" | "situacao"> | undefined} */
  const guia = guias.data?.[0];
  const ultimas = notasAno.filter((n) => n.situacao !== "recusada").slice(0, 3);
  const recusadas = notasMes.filter((n) => n.situacao === "recusada").length;
  const assinatura = estado.assinatura;

  const conteudo = html`<h2 class="t">Olá, ${(estado.perfil?.nome ?? "").split(" ")[0]}</h2>
    <p class="s">${nomeDaEmpresa()}</p>
    ${estado.emissaoAberta ? "" : avisoPreLancamento()}
    ${
      !estado.emissaoAberta
        ? ""
        : semSaldo()
          ? html`<button type="button" class="aviso ruim opcao" data-acao="pacotes">
              <b>Suas notas acabaram</b><span>Toque para comprar um pacote. As notas não vencem.</span>
            </button>`
          : ano.quantidade === 0
            ? html`<div class="aviso"><b>Sua primeira nota é grátis</b>Emita para testar. Não pedimos cartão agora.</div>`
            : ""
    }
    ${
      assinatura && ["atrasada", "cancelada"].includes(assinatura.situacao)
        ? html`<div class="aviso ruim"><b>Lócus Nota parado</b>Para voltar a emitir, fale com a Lócus pelo WhatsApp.</div>`
        : ""
    }
    ${
      podeEmitir(estado.autorizacao)
        ? ""
        : html`<button type="button" class="aviso ${estado.autorizacao?.situacao === "recusada" ? "ruim" : ""} opcao" id="autorizar">
            <b>${estado.autorizacao?.situacao === "recusada" ? "A Receita não achou a sua autorização" : "Falta um passo para emitir"}</b>
            <span>Autorize a Lócus a emitir as suas notas, na Receita. É de graça e leva uns 5 minutos.</span>
          </button>`
    }
    ${
      estado.emissaoAberta
        ? html`<button type="button" class="btn emitir" data-ir="emitir">
            Emitir nota<small>${notasAno.length ? "Leva menos de 1 minuto" : "A primeira é guiada, passo a passo"}</small>
          </button>`
        : html`<button type="button" class="btn emitir" data-ir="emitir">
            Ver como funciona<small>O passo a passo da nota, sem enviar nada</small>
          </button>`
    }
    ${
      recusadas
        ? html`<button type="button" class="aviso ruim opcao" data-ir="notas">
            <b>${recusadas === 1 ? "1 nota não foi aceita" : `${recusadas} notas não foram aceitas`}</b>
            <span>Toque para ver o que corrigir.</span>
          </button>`
        : ""
    }
    <div class="numeros">
      <div><b>${reais(mes.faturado)}</b><span>faturado este mês</span></div>
      ${
        estado.emissaoAberta
          ? html`<button type="button" data-acao="pacotes">
              <b>${textoDoSaldo(estado.saldo)}</b><span>no saldo · comprar mais</span>
            </button>`
          : html`<div><b>1 nota grátis</b><span>quando a emissão abrir</span></div>`
      }
    </div>
    ${estado.empresa?.regime === "mei" ? barraMei(ano.faturado) : ""}
    ${
      guia
        ? html`<h3 class="sec">Próxima guia</h3>
          ${item({
            icone: "guia",
            titulo: guia.tipo === "das_mei" ? "DAS do MEI" : "DAS do Simples",
            detalhe: `Vence em ${dataBR(guia.vencimento)}`,
            direita: html`<b>${reais(guia.valor_centavos)}</b>${guia.situacao === "vencida" ? pill(["Vencida", "bad"]) : ""}`,
            ir: "guias",
          })}`
        : ""
    }
    <h3 class="sec">Emitir de novo</h3>
    ${
      ultimas.length
        ? html`<div class="lista">
          ${ultimas.map((n) =>
            item({
              icone: "nota",
              titulo: n.tomador?.nome || "Cliente sem CPF",
              detalhe: n.itens.map((i) => i.descricao).join(", "),
              direita: html`<b>${reais(n.valor_centavos)}</b>${pill(SITUACOES[n.situacao])}`,
              ir: `emitir/${n.id}`,
            }),
          )}
        </div>`
        : vazio("As suas notas aparecem aqui. Depois é só tocar para emitir igual de novo.")
    }
    <a class="link" href="https://wa.me/${CONFIG.whatsapp}" rel="noopener">Ficou com dúvida? Fale com a Lócus</a>`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      for (const b of raiz.querySelectorAll('[data-acao="pacotes"]'))
        b.addEventListener("click", abrirPacotes, { signal: sinal });
      raiz.querySelector("#autorizar")?.addEventListener(
        "click",
        () =>
          abrirAutorizacao({
            contaId: conta,
            gestor: ehGestor(),
            aoInformar: (s) => {
              if (estado.autorizacao) estado.autorizacao.situacao = s;
            },
          }),
        { signal: sinal },
      );
    },
  };
}
