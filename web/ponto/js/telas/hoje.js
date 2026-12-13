/**
 * Painel do dia (dono ou gerente): quem já chegou, quem está atrasado, quem faltou
 * e quem está de folga, com as horas de cada um. Atualiza sozinho a cada minuto.
 */
import { html } from "../../../compartilhado/js/html.js";
import { pill, vazio } from "../../../app/js/componentes.js";
import { db } from "../banco.js";
import { diaBR, duracao, horaBR, minutosTrabalhados, situacaoAgora } from "../calculo.js";
import { estado, nomeDaEmpresa } from "../estado.js";

/**
 * @typedef {import("../../../tipos").PontoFuncionario} PontoFuncionario
 * @typedef {import("../../../tipos").PontoEscala} PontoEscala
 * @typedef {import("../../../tipos").PontoMarcacao} PontoMarcacao
 * @typedef {import("../calculo.js").Situacao} Situacao
 */

/**
 * Texto e cor de cada situação (cores das etiquetas do app: ok, due, bad, new).
 * @type {Record<Situacao, [string, import("../../../app/js/rotulos.js").TomPill]>}
 */
const ROTULOS = {
  trabalhando: ["Trabalhando", "ok"],
  intervalo: ["No intervalo", "new"],
  saiu: ["Já saiu", "new"],
  aguardando: ["Ainda não chegou", "new"],
  atrasado: ["Atrasado", "due"],
  ausente: ["Não veio", "bad"],
  folga: ["Folga", "new"],
};

/** Ordem no painel: o que pede atenção primeiro. */
const ORDEM = ["atrasado", "ausente", "trabalhando", "intervalo", "aguardando", "saiu", "folga"];

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const conta = estado.conta?.conta_id ?? "";
  const inicio = new Date(`${diaBR(new Date())}T00:00:00-03:00`).toISOString();
  const [funcs, escalas, marcacoes, pendentes] = await Promise.all([
    db()
      .from("ponto_funcionarios")
      .select("id, nome, escala_id, usuario_id")
      .eq("conta_id", conta)
      .eq("ativo", true),
    db().from("ponto_escalas").select("*").eq("conta_id", conta),
    db()
      .from("ponto_marcacoes")
      .select("funcionario_id, marcado_em, fora_da_area")
      .eq("conta_id", conta)
      .gte("marcado_em", inicio),
    db()
      .from("ponto_ajustes")
      .select("id", { count: "exact", head: true })
      .eq("conta_id", conta)
      .eq("situacao", "pendente"),
  ]);
  for (const r of [funcs, escalas, marcacoes]) if (r.error) throw r.error;

  /** @type {PontoEscala[]} */
  const listaEscalas = escalas.data ?? [];
  /** @type {PontoMarcacao[]} */
  const batidas = /** @type {PontoMarcacao[]} */ (marcacoes.data ?? []);
  const linhas = /** @type {PontoFuncionario[]} */ (funcs.data ?? []).map((f) => {
    const minhas = batidas.filter((b) => b.funcionario_id === f.id);
    const escala = listaEscalas.find((e) => e.id === f.escala_id) ?? null;
    const { situacao, atrasoMinutos } = situacaoAgora({ escala, batidas: minhas });
    return { f, minhas, situacao, atrasoMinutos, foraDaArea: minhas.some((b) => b.fora_da_area) };
  });
  linhas.sort(
    (a, b) => ORDEM.indexOf(a.situacao) - ORDEM.indexOf(b.situacao) || a.f.nome.localeCompare(b.f.nome),
  );

  const presentes = linhas.filter((l) => ["trabalhando", "intervalo"].includes(l.situacao)).length;
  const atrasados = linhas.filter((l) => l.situacao === "atrasado").length;

  const conteudo = html`<h2 class="t">Hoje</h2>
    <p class="s">${nomeDaEmpresa()} · ${new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" })}</p>
    <div class="numeros">
      <div><b>${presentes}</b><span>trabalhando agora</span></div>
      <div><b>${atrasados}</b><span>atrasados</span></div>
      <button type="button" data-ir="ajustes"><b>${pendentes.count ?? 0}</b><span>ajustes para decidir</span></button>
    </div>
    ${
      linhas.length
        ? html`<div class="lista">
          ${linhas.map(
            (l) => html`<div class="item">
              <span class="tx"
                ><b>${l.f.nome}</b
                ><span
                  >${l.minhas.length ? `${l.minhas.map((b) => horaBR(b.marcado_em)).join(" · ")} · ${duracao(minutosTrabalhados(l.minhas))}` : "sem batidas hoje"}${l.atrasoMinutos ? ` · ${duracao(l.atrasoMinutos)} de atraso` : ""}${l.foraDaArea ? " · fora da área" : ""}${l.f.usuario_id ? "" : " · ainda sem acesso ao app"}</span
                ></span
              >
              <span class="vl">${pill(ROTULOS[l.situacao])}</span>
            </div>`,
          )}
        </div>`
        : vazio("Nenhum funcionário cadastrado. Comece pela aba Equipe.")
    }`;

  return {
    conteudo,
    aoMontar(_raiz, sinal) {
      const tique = window.setInterval(
        () => document.dispatchEvent(new CustomEvent("recarregar-tela")),
        60000,
      );
      sinal.addEventListener("abort", () => clearInterval(tique));
    },
  };
}
