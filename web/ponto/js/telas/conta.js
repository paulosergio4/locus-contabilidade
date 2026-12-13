/**
 * Conta: quem está logado, qual empresa está aberta (troca, se trabalhar em mais
 * de uma), situação do teste grátis, tema, instalar no celular e sair.
 */
import { html } from "../../../compartilhado/js/html.js";
import {
  abrirFolha,
  aplicarTema,
  avisar,
  comCarregando,
  fecharFolha,
  temaSalvo,
} from "../../../compartilhado/js/ui.js";
import { campo, lerFormulario, linha, recarregarTela } from "../../../app/js/componentes.js";
import { cpfValido, dataBR } from "../../../compartilhado/js/formatos.js";
import { db, mensagemDeErro } from "../banco.js";
import { carregarEstado, ehGestor, estado, nomeDaEmpresa, trocarConta } from "../estado.js";
import { cpfMascarado } from "../calculo.js";
import { botaoInstalar } from "../instalar.js";

const PAPEIS = { dono: "Dono", gerente: "Gerente", funcionario: "Funcionário" };

/** Folha para colocar o CPF de quem criou o acesso antes de o CPF existir no cadastro. */
function abrirCpf() {
  abrirFolha(html`<h3 class="t">Entrar com CPF</h3>
    <p class="s">Depois disso você pode entrar com o CPF ou com o e-mail.</p>
    <form id="form-cpf" novalidate>
      ${campo({ nome: "cpf", rotulo: "Seu CPF", obrigatorio: true, modo: "numeric" })}
      <button class="btn" type="submit">Salvar CPF</button>
      <p class="erro-form" role="alert"></p>
    </form>`);
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-cpf"));
  const erro = /** @type {HTMLElement} */ (form.querySelector(".erro-form"));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const { cpf } = lerFormulario(form);
    if (!cpfValido(cpf)) return void (erro.textContent = "Confira o CPF.");
    try {
      await comCarregando(form.querySelector('button[type="submit"]'), async () => {
        const { error } = await db().rpc("definir_cpf", { p_cpf: cpf });
        if (error) throw error;
      });
      fecharFolha();
      avisar("CPF salvo. Agora você pode entrar com ele.");
      await carregarEstado();
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });
}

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
    ${estado.perfil?.cpf ? linha("CPF", cpfMascarado(estado.perfil.cpf)) : ""}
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
    ${
      estado.perfil?.cpf
        ? ""
        : html`<button type="button" class="btn ghost" id="por-cpf">Quero entrar com CPF</button>`
    }
    ${botaoInstalar()}
    <button type="button" class="link" id="sair">Sair deste aparelho</button>
    <p class="s centro">Lócus Ponto · registro de ponto por programa (Portaria MTP 671/2021)</p>`;
  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.querySelector("#sair")?.addEventListener("click", () => db().auth.signOut(), { signal: sinal });
      raiz.querySelector("#por-cpf")?.addEventListener("click", abrirCpf, { signal: sinal });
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
