/**
 * Página de senha nova do Lócus Ponto (nova-senha.html).
 *
 * O link do e-mail de "Esqueci minha senha" traz uma entrada de uso único no endereço.
 * O Supabase lê essa entrada sozinho (detectSessionInUrl) e a pessoa fica logada.
 * Esta página então:
 * 1. mostra o formulário de senha nova (com a conta que vai mudar);
 * 2. salva com auth.updateUser e leva para o Ponto, já logado;
 * 3. se o link venceu ou já foi usado, explica e oferece pedir outro.
 *
 * Fica numa página própria para o resto do app não cobrir o formulário enquanto carrega.
 */
import { supabaseConfigurado } from "../../compartilhado/js/config.js";
import { html, pintar } from "../../compartilhado/js/html.js";
import { aplicarTema, comCarregando, temaSalvo } from "../../compartilhado/js/ui.js";
import { campo, lerFormulario } from "../../app/js/componentes.js";
import { db, mensagemDeErro } from "./banco.js";
import { marcarLiberado } from "./trava.js";

const MINIMO = 8;
/** Para onde ir depois de salvar (e onde se pede um link novo). */
const PONTO = "./";

const caixa = () => /** @type {HTMLElement} */ (document.getElementById("login-conteudo"));

/**
 * Erro que o próprio Supabase devolve no endereço quando o link não serve mais
 * (por exemplo, error_code=otp_expired). Lido antes do Supabase limpar o endereço.
 */
function erroNoLink() {
  const doHash = new URLSearchParams(location.hash.slice(1));
  const daBusca = new URLSearchParams(location.search);
  return doHash.get("error_code") || doHash.get("error") || daBusca.get("error_code") || daBusca.get("error");
}

/** Tira do endereço o que veio no link, para não ficar no histórico nem ser copiado. */
function limparEndereco() {
  history.replaceState(null, "", location.pathname);
}

/** O link venceu, já foi usado ou foi aberto sem a parte final. */
function mostrarLinkVencido() {
  pintar(
    caixa(),
    html`<div class="selo aviso" aria-hidden="true">!</div>
      <h3 id="login-titulo">Esse link não vale mais</h3>
      <p>
        O link vale por pouco tempo e só funciona uma vez. Peça outro em "Esqueci minha senha" e abra o
        e-mail mais novo.
      </p>
      <a class="btn" href="${PONTO}">Pedir um link novo</a>`,
  );
}

/** Senha salva: avisa e leva para o Ponto, que já abre logado. */
function mostrarPronto() {
  pintar(
    caixa(),
    html`<div class="selo" aria-hidden="true">✓</div>
      <h3 id="login-titulo">Senha nova salva</h3>
      <p>Da próxima vez, entre com ela. Vamos abrir o Ponto para você.</p>
      <a class="btn" href="${PONTO}">Abrir o Ponto</a>`,
  );
  // O Ponto pede a digital ou a senha ao abrir; aqui a pessoa acabou de criar a senha, então libera uma vez.
  marcarLiberado();
  setTimeout(() => location.replace(PONTO), 2500);
}

/**
 * Confere as duas senhas digitadas.
 * @param {Record<string, string>} d
 * @returns {string | null} a mensagem de erro, ou null se está tudo certo
 */
function conferirSenhas(d) {
  if (!d.senha) return "Digite a senha nova.";
  if (d.senha.length < MINIMO) return `A senha precisa ter pelo menos ${MINIMO} caracteres.`;
  if (d.senha !== d.senha2) return "As duas senhas não estão iguais. Digite de novo.";
  return null;
}

/**
 * Formulário da senha nova.
 * @param {string | undefined} email conta que está trocando a senha
 */
function mostrarFormulario(email) {
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Crie uma senha nova</h3>
      <p>Use pelo menos ${MINIMO} caracteres. Depois disso você já entra direto.</p>
      ${email ? html`<p class="conta"><span>Conta</span>${email}</p>` : ""}
      <form id="form-nova-senha" novalidate>
        ${campo({ nome: "senha", rotulo: "Senha nova", tipo: "password", obrigatorio: true })}
        ${campo({ nome: "senha2", rotulo: "Digite a senha de novo", tipo: "password", obrigatorio: true })}
        <label class="mostrar"><input type="checkbox" id="mostrar-senha" /> Mostrar a senha</label>
        <button class="btn" type="submit">Salvar senha nova</button>
        <p class="erro-form" role="alert"></p>
      </form>`,
  );
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-nova-senha"));
  const senhas = /** @type {NodeListOf<HTMLInputElement>} */ (form.querySelectorAll('input[name^="senha"]'));
  const avisoErro = /** @type {HTMLElement} */ (form.querySelector(".erro-form"));
  senhas.forEach((i) => i.setAttribute("autocomplete", "new-password"));
  senhas[0]?.focus();

  document.getElementById("mostrar-senha")?.addEventListener("change", (e) => {
    const ver = /** @type {HTMLInputElement} */ (e.target).checked;
    senhas.forEach((i) => (i.type = ver ? "text" : "password"));
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const dados = lerFormulario(form);
    const problema = conferirSenhas(dados);
    avisoErro.textContent = problema ?? "";
    if (problema) return;
    try {
      await comCarregando(form.querySelector('button[type="submit"]'), async () => {
        const { error } = await db().auth.updateUser({ password: dados.senha });
        if (error) throw error;
      });
      mostrarPronto();
    } catch (x) {
      avisoErro.textContent = mensagemDeErro(x);
    }
  });
}

async function iniciar() {
  aplicarTema(temaSalvo());
  if (!supabaseConfigurado()) return mostrarLinkVencido();
  if (erroNoLink()) {
    limparEndereco();
    return mostrarLinkVencido();
  }
  try {
    // getSession espera o Supabase terminar de ler o link do endereço.
    const {
      data: { session },
    } = await db().auth.getSession();
    if (!session) return mostrarLinkVencido();
    mostrarFormulario(session.user.email);
  } catch (_) {
    mostrarLinkVencido();
  }
}

iniciar();
