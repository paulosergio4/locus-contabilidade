/**
 * Espelho de ponto do mês.
 * - Funcionário: vê os dias do mês, o saldo do banco de horas e assina o espelho. Tocando
 *   num dia, pede ajuste daquele dia ("esqueci de bater" ou "essa batida está errada").
 * - Dia com batida sem par (número ímpar) fica destacado: os pares saem trocados e as horas erradas.
 * - Dono ou gerente: vê o resumo de todos, abre o espelho de cada um e exporta a
 *   planilha com as horas para a folha.
 * Endereços: #/espelho/AAAA-MM (resumo ou o próprio) e #/espelho/AAAA-MM/<funcionário>.
 */
import { html } from "../../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando } from "../../../compartilhado/js/ui.js";
import { item, pill, recarregarTela, vazio } from "../../../app/js/componentes.js";
import { db, mensagemDeErro } from "../banco.js";
import { csvDaFolha, diaBR, duracao, espelhoDoMes, horaBR, horasMinutos } from "../calculo.js";
import { ehGestor, estado, nomeDaEmpresa } from "../estado.js";
import { escolherBatidaErrada, pedirAjuste } from "./ajustes.js";

/**
 * @typedef {import("../../../tipos").PontoFuncionario} PontoFuncionario
 * @typedef {import("../../../tipos").PontoEscala} PontoEscala
 * @typedef {import("../calculo.js").TotaisDoEspelho} TotaisDoEspelho
 */

const MESES = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "2026-12" → { ano: 2026, mes: 12 }; inválido vira o mês atual. @param {string | undefined} texto */
function lerCompetencia(texto) {
  const atual = diaBR(new Date()).slice(0, 7);
  const ok =
    /^\d{4}-\d{2}$/.test(texto ?? "") && /** @type {string} */ (texto) <= atual
      ? /** @type {string} */ (texto)
      : atual;
  return { texto: ok, ano: Number(ok.slice(0, 4)), mes: Number(ok.slice(5, 7)) };
}

/** Mês anterior ou seguinte: ("2026-01", -1) → "2025-12". @param {string} comp @param {number} passo */
function andar(comp, passo) {
  const d = new Date(Date.UTC(Number(comp.slice(0, 4)), Number(comp.slice(5, 7)) - 1 + passo, 1));
  return d.toISOString().slice(0, 7);
}

/** Busca tudo do mês para os funcionários dados. @param {string} comp @param {string[]} funcionarios */
async function dadosDoMes(comp, funcionarios) {
  const inicio = new Date(`${comp}-01T00:00:00-03:00`).toISOString();
  const fim = new Date(`${andar(comp, 1)}-01T00:00:00-03:00`).toISOString();
  const conta = estado.conta?.conta_id ?? "";
  const [batidas, ajustes, espelhos] = await Promise.all([
    db()
      .from("ponto_marcacoes")
      .select("id, funcionario_id, marcado_em")
      .eq("conta_id", conta)
      .in("funcionario_id", funcionarios)
      .gte("marcado_em", inicio)
      .lt("marcado_em", fim),
    db()
      .from("ponto_ajustes")
      .select("funcionario_id, tipo, horario, marcacao_id, situacao")
      .eq("conta_id", conta)
      .in("funcionario_id", funcionarios)
      .eq("situacao", "aprovado"),
    db()
      .from("ponto_espelhos")
      .select("funcionario_id, assinado_em, hash")
      .eq("conta_id", conta)
      .in("funcionario_id", funcionarios)
      .eq("competencia", `${comp}-01`),
  ]);
  for (const r of [batidas, ajustes, espelhos]) if (r.error) throw r.error;
  return { batidas: batidas.data ?? [], ajustes: ajustes.data ?? [], espelhos: espelhos.data ?? [] };
}

/**
 * Calcula o espelho de um funcionário com os dados já buscados.
 * @param {PontoFuncionario} f @param {PontoEscala[]} escalas @param {Awaited<ReturnType<typeof dadosDoMes>>} dados
 * @param {{ ano: number, mes: number }} comp
 */
function calcular(f, escalas, dados, comp) {
  return espelhoDoMes({
    ano: comp.ano,
    mes: comp.mes,
    escala: escalas.find((e) => e.id === f.escala_id) ?? null,
    batidas: dados.batidas.filter((b) => b.funcionario_id === f.id),
    ajustes: dados.ajustes.filter((a) => a.funcionario_id === f.id),
    inicio: f.admissao ?? f.criado_em ?? null,
  });
}

/** Barra de troca de mês. @param {string} comp @param {string} sufixo */
function trocaDeMes(comp, sufixo) {
  const atual = diaBR(new Date()).slice(0, 7);
  return html`<div class="mes">
    <button type="button" class="btn ghost" data-ir="espelho/${andar(comp, -1)}${sufixo}" aria-label="Mês anterior">‹</button>
    <b>${MESES[Number(comp.slice(5, 7)) - 1]} de ${comp.slice(0, 4)}</b>
    ${
      comp < atual
        ? html`<button type="button" class="btn ghost" data-ir="espelho/${andar(comp, 1)}${sufixo}" aria-label="Mês seguinte">›</button>`
        : html`<span></span>`
    }
  </div>`;
}

/** Quadro de números do mês. @param {TotaisDoEspelho} t */
function quadro(t) {
  return html`<div class="numeros">
    <div><b>${duracao(t.trabalhado)}</b><span>trabalhadas</span></div>
    <div><b>${t.saldo < 0 ? "-" : "+"}${duracao(Math.abs(t.saldo))}</b><span>banco de horas</span></div>
    <div><b>${t.faltas}</b><span>${t.faltas === 1 ? "falta" : "faltas"}</span></div>
  </div>`;
}

/**
 * Lista dos dias. Quem vê o próprio espelho toca no dia para pedir ajuste.
 * @param {ReturnType<typeof espelhoDoMes>["dias"]} dias
 * @param {boolean} podePedir
 */
function listaDeDias(dias, podePedir) {
  const comAlgo = [...dias].reverse().filter((d) => d.batidas.length || d.previsto);
  if (!comAlgo.length) return vazio("Nada registrado neste mês.");
  const semPar = comAlgo.filter((d) => d.semPar).length;
  return html`${
    semPar
      ? html`<div class="aviso-dia">
          <b>${semPar === 1 ? "1 dia com batida sem par" : `${semPar} dias com batida sem par`}</b>
          ${
            podePedir
              ? "As horas desse dia saem erradas. Toque no dia para incluir o horário que faltou ou tirar a batida a mais."
              : "As horas desse dia saem erradas. Peça para o funcionário ajustar em Ajustes."
          }
        </div>`
      : ""
  }
  <div class="lista">
    ${comAlgo.map((d) => {
      const semana = SEMANA[new Date(`${d.dia}T12:00:00Z`).getUTCDay()];
      const horas = d.batidas.map((b) => `${horaBR(b.marcado_em)}${b.ajuste ? "*" : ""}`).join(" · ");
      const conteudo = html`<span class="tx"
          ><b>${d.dia.slice(8)}/${d.dia.slice(5, 7)} ${semana}</b><span>${horas || "sem batidas"}</span></span
        >
        <span class="vl"
          >${d.falta ? pill(["Falta", "bad"]) : d.semPar ? pill(["Sem par", "due"]) : ""}${d.falta ? "" : html`${duracao(d.trabalhado)}${d.saldo ? html`<small class="${d.saldo > 0 ? "mais" : "menos"}">${d.saldo > 0 ? "+" : "-"}${duracao(Math.abs(d.saldo))}</small>` : ""}`}</span
        >`;
      return podePedir
        ? html`<button type="button" class="item dia${d.semPar ? " sem-par" : ""}" data-dia="${d.dia}">${conteudo}</button>`
        : html`<div class="item dia${d.semPar ? " sem-par" : ""}">${conteudo}</div>`;
    })}
  </div>
  <p class="s">* horário incluído por ajuste aprovado. As batidas originais continuam guardadas.</p>`;
}

/**
 * Ajuste de um dia, a partir do espelho.
 * @param {string} dia AAAA-MM-DD
 */
function ajustarDia(dia) {
  abrirFolha(html`<h3 class="t">Ajustar ${dia.slice(8)}/${dia.slice(5, 7)}</h3>
    <div class="opcoes-ajuste">
      <button type="button" class="opcao" id="dia-incluir">
        <b>Esqueci de bater</b><span>Inclui o horário que faltou neste dia.</span>
      </button>
      <button type="button" class="opcao" id="dia-errada">
        <b>Uma batida está errada</b><span>Tira da conta uma batida a mais ou no horário errado.</span>
      </button>
    </div>`);
  document.getElementById("dia-incluir")?.addEventListener("click", () => pedirAjuste(dia));
  document.getElementById("dia-errada")?.addEventListener("click", () => escolherBatidaErrada(dia));
}

/**
 * @param {import("../navegacao.js").Contexto} ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(ctx) {
  const [textoComp, funcId] = (ctx.parametro ?? "").split("/");
  const comp = lerCompetencia(textoComp);
  const gestor = ehGestor();
  const conta = estado.conta?.conta_id ?? "";

  const [funcs, escalas] = await Promise.all([
    gestor
      ? db().from("ponto_funcionarios").select("*").eq("conta_id", conta).order("nome")
      : db()
          .from("ponto_funcionarios")
          .select("*")
          .eq("id", estado.eu?.id ?? ""),
    db().from("ponto_escalas").select("*").eq("conta_id", conta),
  ]);
  if (funcs.error) throw funcs.error;
  if (escalas.error) throw escalas.error;
  /** @type {PontoFuncionario[]} */
  const funcionarios = funcs.data ?? [];
  /** @type {PontoEscala[]} */
  const listaEscalas = escalas.data ?? [];

  // Um funcionário: o próprio (funcionário) ou o escolhido (gestor).
  const escolhido = gestor ? funcionarios.find((f) => f.id === funcId) : funcionarios[0];
  if (escolhido) {
    const dados = await dadosDoMes(comp.texto, [escolhido.id]);
    const { dias, totais } = calcular(escolhido, listaEscalas, dados, comp);
    const assinatura = dados.espelhos[0];
    const proprio = escolhido.id === estado.eu?.id;
    const mesFechado = comp.texto < diaBR(new Date()).slice(0, 7);
    const conteudo = html`${gestor ? html`<button type="button" class="back" data-ir="espelho/${comp.texto}">‹ Todos</button>` : ""}
      <h2 class="t">Espelho de ponto</h2>
      <p class="s">${escolhido.nome} · ${nomeDaEmpresa()}</p>
      ${trocaDeMes(comp.texto, gestor ? `/${escolhido.id}` : "")} ${quadro(totais)}
      ${
        assinatura
          ? html`<p class="assinado">Assinado em ${new Date(assinatura.assinado_em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</p>`
          : proprio && mesFechado
            ? html`<button type="button" class="btn" id="assinar">Conferi e assino o espelho deste mês</button>`
            : html`<p class="s">${mesFechado ? "Ainda não assinado pelo funcionário." : "A assinatura fica liberada quando o mês terminar."}</p>`
      }
      <h3 class="sec">Dias</h3>
      ${listaDeDias(dias, proprio)}`;
    return {
      conteudo,
      aoMontar(raiz, sinal) {
        raiz.addEventListener(
          "click",
          (e) => {
            const dia = e.target instanceof Element ? e.target.closest("[data-dia]") : null;
            if (dia instanceof HTMLElement && dia.dataset.dia) ajustarDia(dia.dataset.dia);
          },
          { signal: sinal },
        );
        raiz.querySelector("#assinar")?.addEventListener(
          "click",
          async (e) => {
            try {
              await comCarregando(/** @type {HTMLButtonElement} */ (e.currentTarget), async () => {
                const { error } = await db().rpc("assinar_espelho", {
                  p_conta: conta,
                  p_competencia: `${comp.texto}-01`,
                  p_totais: totais,
                });
                if (error) throw error;
              });
              avisar("Espelho assinado.");
              recarregarTela();
            } catch (x) {
              avisar(mensagemDeErro(x), "erro");
            }
          },
          { signal: sinal },
        );
      },
    };
  }

  if (!gestor) return { conteudo: vazio("Você ainda não está cadastrado como funcionário.") };

  // Gestor: resumo de todos + planilha para a folha.
  const ativos = funcionarios.filter((f) => f.ativo);
  const dados = await dadosDoMes(
    comp.texto,
    ativos.map((f) => f.id),
  );
  const linhas = ativos.map((f) => ({
    f,
    ...calcular(f, listaEscalas, dados, comp),
    assinado: dados.espelhos.some((e) => e.funcionario_id === f.id),
  }));
  const conteudo = html`<h2 class="t">Mês</h2>
    <p class="s">${nomeDaEmpresa()} · horas e banco de horas de cada um</p>
    ${trocaDeMes(comp.texto, "")}
    ${
      linhas.length
        ? html`<div class="lista">
          ${linhas.map((l) =>
            item({
              icone: "relogio",
              titulo: l.f.nome,
              detalhe: `${duracao(l.totais.trabalhado)} trabalhadas · banco ${horasMinutos(l.totais.saldo)} · ${l.totais.faltas} falta(s)${l.assinado ? " · assinado" : ""}`,
              ir: `espelho/${comp.texto}/${l.f.id}`,
            }),
          )}
        </div>
        <button type="button" class="btn" id="exportar">Baixar planilha para a folha</button>
        <p class="s">Abre no Excel. Mande para a Lócus ou para o seu contador.</p>`
        : vazio("Nenhum funcionário ativo.")
    }`;
  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.querySelector("#exportar")?.addEventListener(
        "click",
        () => {
          const csv = csvDaFolha(
            comp.texto,
            linhas.map((l) => ({ nome: l.f.nome, cpf: l.f.cpf, totais: l.totais })),
          );
          // BOM no início para o Excel reconhecer os acentos.
          const arquivo = new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" });
          const link = document.createElement("a");
          link.href = URL.createObjectURL(arquivo);
          link.download = `ponto-${comp.texto}.csv`;
          link.click();
          URL.revokeObjectURL(link.href);
          abrirFolha(html`<h3 class="t">Planilha baixada</h3>
            <p class="s">O arquivo ponto-${comp.texto}.csv está na pasta de downloads.</p>`);
        },
        { signal: sinal },
      );
    },
  };
}
