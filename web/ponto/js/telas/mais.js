/**
 * Mais: as telas que não couberam nas abas de baixo (hoje, Ajustes e Conta do gestor que
 * também bate ponto). Ver montarMenu em ../rotas.js.
 */
import { html } from "../../../compartilhado/js/html.js";
import { item } from "../../../app/js/componentes.js";
import { db } from "../banco.js";
import { ehGestor, estado } from "../estado.js";
import { montarMenu, telasDaPessoa } from "../rotas.js";

/** Texto de apoio de cada tela do "Mais". */
const DETALHES = {
  ajustes: "Pedidos de correção do ponto",
  conta: "Seus dados, empresa, aparência e sair",
};

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const { mais } = montarMenu(telasDaPessoa({ gestor: ehGestor(), bate: Boolean(estado.eu) }));
  let pendentes = 0;
  if (ehGestor() && mais.some(([rota]) => rota === "ajustes")) {
    const { count } = await db()
      .from("ponto_ajustes")
      .select("id", { count: "exact", head: true })
      .eq("conta_id", estado.conta?.conta_id ?? "")
      .eq("situacao", "pendente");
    pendentes = count ?? 0;
  }
  const conteudo = html`<h2 class="t">Mais</h2>
    <div class="lista">
      ${mais.map(([rota, texto, icone]) =>
        item({
          icone,
          titulo: texto,
          detalhe: DETALHES[/** @type {keyof typeof DETALHES} */ (rota)] ?? "",
          direita: rota === "ajustes" && pendentes ? `${pendentes} para decidir` : "",
          ir: rota,
        }),
      )}
    </div>`;
  return { conteudo };
}
