/**
 * Conta: quem está logado, qual empresa está aberta (troca, se trabalhar em mais
 * de uma), situação do teste grátis, tema, entrar com a digital, instalar no celular e sair.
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
import {
  digitalDisponivel,
  digitalLigadaAqui,
  ligarDigital,
  listarDigitais,
  mensagemDaDigital,
  nomeDaDigital,
  prepararLigarDigital,
  removerDigital,
} from "../digital.js";

const PAPEIS = { dono: "Dono", gerente: "Gerente", rh: "RH", funcionario: "Funcionário" };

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
 * Bloco "Entrar com a digital": liga neste aparelho e mostra onde já está ligada, com "Tirar".
 * Os aparelhos vêm do servidor; o nome é o que o celular informa (ex.: Google Password Manager).
 */
async function blocoDigital() {
  const disponivel = await digitalDisponivel();
  /** @type {Awaited<ReturnType<typeof listarDigitais>>} */
  let aparelhos = [];
  try {
    aparelhos = await listarDigitais();
  } catch {
    // servidor ainda sem a digital liberada, ou sem internet: mostra só o botão
  }
  if (!disponivel && aparelhos.length === 0) return "";
  const ligadaAqui = digitalLigadaAqui() && aparelhos.length > 0;
  const nome = nomeDaDigital();
  return html`<div class="digital">
    <h3 class="t">Entrar com ${nome}</h3>
    <p class="s">
      ${
        ligadaAqui
          ? `Ligado neste celular. Para entrar, toque em Entrar com ${nome}.`
          : `Entre só com ${nome} do celular, sem digitar a senha. A senha continua valendo.`
      }
    </p>
    ${aparelhos.map(
      (a) => html`<div class="digital-item">
        <span
          >${a.friendly_name || "Celular"}<small class="s"> · desde ${dataBR(a.created_at.slice(0, 10))}</small></span
        >
        <button type="button" class="link" data-tirar-digital="${a.id}">Tirar</button>
      </div>`,
    )}
    ${
      disponivel && !ligadaAqui
        ? html`<button type="button" class="btn ghost" id="ligar-digital">Ligar ${nome} neste celular</button>`
        : ""
    }
    <p class="erro-form" role="alert"></p>
  </div>`;
}

/**
 * @param {HTMLElement} raiz
 * @param {AbortSignal} sinal
 */
function ligarBlocoDigital(raiz, sinal) {
  const aviso = /** @type {HTMLElement | null} */ (raiz.querySelector(".digital .erro-form"));
  const ligar = /** @type {HTMLButtonElement | null} */ (raiz.querySelector("#ligar-digital"));
  // Deixa o desafio pronto antes do toque (o Safari do iPhone exige; ver ../digital.js).
  if (ligar) prepararLigarDigital();
  ligar?.addEventListener(
    "click",
    async () => {
      if (aviso) aviso.textContent = "";
      try {
        await comCarregando(ligar, ligarDigital);
        avisar(`Pronto! Da próxima vez, entre com ${nomeDaDigital()}.`);
        recarregarTela();
      } catch (x) {
        if (aviso) aviso.textContent = mensagemDaDigital(x);
      }
    },
    { signal: sinal },
  );
  raiz.querySelectorAll("[data-tirar-digital]").forEach((botao) =>
    botao.addEventListener(
      "click",
      async () => {
        if (
          !confirm(`Tirar ${nomeDaDigital()} deste aparelho? Quem usar esse aparelho vai entrar com a senha.`)
        )
          return;
        if (aviso) aviso.textContent = "";
        try {
          // Não dá para saber qual chave é deste celular; se for a última, este também deixa de usar.
          const eraUltima = raiz.querySelectorAll("[data-tirar-digital]").length === 1;
          await removerDigital(/** @type {HTMLElement} */ (botao).dataset.tirarDigital ?? "", eraUltima);
          avisar("Pronto, tirado deste aparelho.");
          recarregarTela();
        } catch (x) {
          if (aviso) aviso.textContent = mensagemDaDigital(x);
        }
      },
      { signal: sinal },
    ),
  );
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
  const digital = await blocoDigital();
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
    ${digital} ${botaoInstalar()}
    <button type="button" class="link" id="sair">Sair deste aparelho</button>
    <p class="s centro">Lócus Ponto · registro de ponto por programa (Portaria MTP 671/2021)</p>`;
  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.querySelector("#sair")?.addEventListener("click", () => db().auth.signOut(), { signal: sinal });
      raiz.querySelector("#por-cpf")?.addEventListener("click", abrirCpf, { signal: sinal });
      ligarBlocoDigital(raiz, sinal);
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
