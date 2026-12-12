/**
 * Conta: quem está logado, qual empresa está aberta (troca, se trabalhar em mais
 * de uma), situação do teste grátis, tema e sair.
 */
import { html } from "../../../compartilhado/js/html.js";
import { aplicarTema, temaSalvo } from "../../../compartilhado/js/ui.js";
import { campo, linha, recarregarTela } from "../../../app/js/componentes.js";
import { dataBR } from "../../../compartilhado/js/formatos.js";
import { db } from "../banco.js";
import { ehGestor, estado, nomeDaEmpresa, trocarConta } from "../estado.js";

const PAPEIS = { dono: "Dono", gerente: "Gerente", funcionario: "Funcionário" };

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  let assinatura = null;
  if (ehGestor()) {
    const { data } = await db()
      .from("assinaturas")
      .select("situacao, teste_ate, plano")
      .eq("conta_id", estado.conta?.conta_id ?? "")
      .eq("produto", "ponto")
      .maybeSingle();
    assinatura = data;
  }
  const conteudo = html`<h2 class="t">Conta</h2>
    ${linha("Nome", estado.perfil?.nome)} ${linha("E-mail", estado.perfil?.email)}
    ${linha("Empresa", nomeDaEmpresa())} ${linha("Seu papel", estado.conta ? PAPEIS[estado.conta.papel] : "")}
    ${assinatura?.situacao === "teste" ? linha("Teste grátis até", dataBR(assinatura.teste_ate)) : ""}
    ${
      estado.contas.length > 1
        ? html`<form id="form-trocar">
          ${campo({
            nome: "conta",
            rotulo: "Trocar de empresa",
            tipo: "select",
            obrigatorio: true,
            valor: estado.conta?.conta_id,
            opcoes: estado.contas.map(
              (c) =>
                /** @type {[string, string]} */ ([
                  c.conta_id,
                  c.contas.nome_fantasia || c.contas.razao_social,
                ]),
            ),
          })}
        </form>`
        : ""
    }
    ${campo({
      nome: "tema",
      rotulo: "Aparência",
      tipo: "select",
      obrigatorio: true,
      valor: temaSalvo(),
      opcoes: [
        ["light", "Claro"],
        ["dark", "Escuro"],
        ["auto", "Igual ao celular"],
      ],
    })}
    <div class="sp"></div>
    <button type="button" class="btn ghost" id="sair">Sair deste aparelho</button>
    <p class="s centro">Lócus Ponto · registro de ponto por programa (Portaria MTP 671/2021)</p>`;
  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.querySelector("#sair")?.addEventListener("click", () => db().auth.signOut(), { signal: sinal });
      raiz
        .querySelector('select[name="tema"]')
        ?.addEventListener(
          "change",
          (e) =>
            aplicarTema(
              /** @type {"light" | "dark" | "auto"} */ (/** @type {HTMLSelectElement} */ (e.target).value),
            ),
          { signal: sinal },
        );
      raiz.querySelector('select[name="conta"]')?.addEventListener(
        "change",
        async (e) => {
          await trocarConta(/** @type {HTMLSelectElement} */ (e.target).value);
          recarregarTela();
        },
        { signal: sinal },
      );
    },
  };
}
