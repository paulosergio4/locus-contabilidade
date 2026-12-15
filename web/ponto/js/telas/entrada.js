/**
 * Telas de entrada do Lócus Ponto, feitas para quem nunca usou o app:
 * - Entrar ou criar acesso (e-mail e senha), ou entrar com a digital (ver ../digital.js);
 * - Boas-vindas para quem ainda não tem empresa: "Sou o dono" (cadastra a empresa
 *   pelo CNPJ) ou "Recebi um código" (o gerente mandou pelo WhatsApp).
 */
import { CONFIG } from "../../../compartilhado/js/config.js";
import { cnpjValido, cpfValido, soDigitos } from "../../../compartilhado/js/formatos.js";
import { html, pintar } from "../../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando, fecharFolha } from "../../../compartilhado/js/ui.js";
import { campo, lerFormulario } from "../../../app/js/componentes.js";
import { db, entrarComCpf, mensagemDeErro } from "../banco.js";
import {
  deveOferecer,
  digitalDisponivel,
  digitalLigadaAqui,
  entrarComDigital,
  esquecerDigitalAqui,
  ligarDigital,
  maiuscula,
  mensagemDaDigital,
  nomeDaDigital,
  prepararEntradaComDigital,
  prepararLigarDigital,
  recusarDigital,
  situacaoDaDigital,
} from "../digital.js";
import { botaoInstalar } from "../instalar.js";

const caixa = () => /** @type {HTMLElement} */ (document.getElementById("login-conteudo"));
const secao = () => /** @type {HTMLElement} */ (document.getElementById("login"));

/** @param {HTMLFormElement} form @param {string} texto */
function erro(form, texto) {
  /** @type {HTMLElement} */ (form.querySelector(".erro-form")).textContent = texto;
}

/**
 * Liga um formulário: confere, roda a tarefa com o botão em "carregando" e mostra o erro.
 * @param {string} id
 * @param {(dados: Record<string, string>) => string | null} conferir devolve a mensagem de erro, ou null
 * @param {(dados: Record<string, string>) => Promise<void>} tarefa
 */
function ligar(id, conferir, tarefa) {
  const form = /** @type {HTMLFormElement} */ (document.getElementById(id));
  // Enter em qualquer campo envia o formulário (garante no computador, mesmo com a lista de
  // sugestões do navegador aberta ou em navegadores que não enviam sozinhos).
  form.addEventListener("keydown", (e) => {
    const alvo = /** @type {HTMLElement} */ (e.target);
    if (e.key !== "Enter" || e.isComposing || alvo.tagName !== "INPUT") return;
    e.preventDefault();
    const botao = /** @type {HTMLButtonElement | null} */ (form.querySelector('button[type="submit"]'));
    if (!botao?.disabled) form.requestSubmit(); // já enviando: não envia de novo
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const dados = lerFormulario(form);
    const problema = conferir(dados);
    if (problema) return erro(form, problema);
    erro(form, "");
    try {
      await comCarregando(form.querySelector('button[type="submit"]'), () => tarefa(dados));
    } catch (x) {
      erro(form, mensagemDeErro(x));
    }
  });
  return form;
}

/**
 * Entrar com e-mail e senha.
 * @param {() => Promise<void>} aoEntrar
 */
export function mostrarEntrada(aoEntrar) {
  secao().hidden = false;
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Lócus Ponto</h3>
      <p>O ponto da sua empresa no celular, simples e dentro da lei.</p>
      <div id="entrar-digital" hidden>
        <button type="button" class="btn" id="usar-digital">Entrar com ${nomeDaDigital()}</button>
        <p class="erro-form" role="alert"></p>
        <p class="s centro ou">ou entre com a senha</p>
      </div>
      <form id="form-entrar" novalidate>
        ${campo({ nome: "login", rotulo: "CPF ou e-mail", obrigatorio: true })}
        ${campo({ nome: "senha", rotulo: "Senha", tipo: "password", obrigatorio: true })}
        <button type="button" class="link esqueci" id="esqueci">Esqueci minha senha</button>
        <button class="btn" type="submit">Entrar</button>
        <p class="erro-form" role="alert"></p>
      </form>
      <p class="s centro primeira-vez">
        Primeira vez aqui? <button type="button" class="link em-linha" id="ir-criar">Criar meu acesso</button>
      </p>
      ${botaoInstalar("link")}`,
  );
  const form = ligar(
    "form-entrar",
    (d) => {
      if (!d.login || !d.senha) return "Preencha CPF (ou e-mail) e senha.";
      if (!d.login.includes("@") && !cpfValido(d.login)) return "Confira o CPF. Ou use o seu e-mail.";
      return null;
    },
    async (d) => {
      // Com "@" é e-mail; sem "@" é CPF (a função do servidor acha o e-mail).
      if (d.login.includes("@")) {
        const { error } = await db().auth.signInWithPassword({
          email: d.login.trim().toLowerCase(),
          password: d.senha,
        });
        if (error) throw error;
      } else {
        await entrarComCpf(soDigitos(d.login), d.senha);
      }
      secao().hidden = true;
      await aoEntrar();
      await oferecerDigital();
    },
  );
  mostrarBotaoDigital(aoEntrar);
  form.querySelector('input[name="login"]')?.setAttribute("autocomplete", "username");
  form.querySelector('input[type="password"]')?.setAttribute("autocomplete", "current-password");
  document.getElementById("ir-criar")?.addEventListener("click", () => mostrarCriarAcesso(aoEntrar));
  document.getElementById("esqueci")?.addEventListener("click", () => mostrarEsqueci(aoEntrar));
}

/**
 * Mostra "Entrar com a digital" quando o celular tem leitor. Em destaque, no topo, quando a digital
 * já foi ligada neste aparelho; senão, como link discreto embaixo (passkey sincronizada de outro aparelho).
 * @param {() => Promise<void>} aoEntrar
 */
async function mostrarBotaoDigital(aoEntrar) {
  if (!(await digitalDisponivel())) return;
  const bloco = document.getElementById("entrar-digital");
  const botao = /** @type {HTMLButtonElement | null} */ (document.getElementById("usar-digital"));
  if (!bloco || !botao || botao.dataset.ligado) return; // saiu desta tela, ou já ligado
  botao.dataset.ligado = "1";
  if (!digitalLigadaAqui()) {
    botao.className = "link";
    document.getElementById("form-entrar")?.after(bloco);
    bloco.querySelector(".ou")?.remove();
  }
  bloco.hidden = false;
  // Deixa o desafio pronto antes do toque (o Safari do iPhone exige; ver ../digital.js).
  prepararEntradaComDigital();
  const aoVoltar = () => {
    if (!botao.isConnected) return document.removeEventListener("visibilitychange", aoVoltar);
    if (document.visibilityState === "visible") prepararEntradaComDigital();
  };
  document.addEventListener("visibilitychange", aoVoltar);
  const aviso = /** @type {HTMLElement} */ (bloco.querySelector(".erro-form"));
  botao.addEventListener("click", async () => {
    aviso.textContent = "";
    try {
      await comCarregando(botao, entrarComDigital);
    } catch (x) {
      const texto = mensagemDaDigital(x);
      if (/não está mais ligado/.test(texto)) esquecerDigitalAqui();
      aviso.textContent = texto;
      return;
    }
    secao().hidden = true;
    await aoEntrar();
  });
}

/**
 * Logo depois de entrar com a senha: pergunta uma vez se a pessoa quer usar a digital.
 * O toque em "Usar a digital" é o que deixa o celular pedir a digital (o iPhone exige um toque).
 */
async function oferecerDigital() {
  if (!deveOferecer(await situacaoDaDigital())) return;
  const nome = nomeDaDigital();
  prepararLigarDigital();
  abrirFolha(html`<h3 class="t">Entrar com ${nome}?</h3>
    <p class="s">Da próxima vez, você entra só com ${nome} deste celular, sem digitar a senha.
      ${maiuscula(nome)} fica no celular: a Lócus não recebe nem guarda.</p>
    <button type="button" class="btn" id="oferta-digital">Usar ${nome}</button>
    <p class="erro-form" role="alert"></p>
    <button type="button" class="link" id="agora-nao">Agora não</button>`);
  const botao = /** @type {HTMLButtonElement} */ (document.getElementById("oferta-digital"));
  const aviso = /** @type {HTMLElement} */ (botao.nextElementSibling);
  botao.addEventListener("click", async () => {
    aviso.textContent = "";
    try {
      await comCarregando(botao, ligarDigital);
      fecharFolha();
      avisar(`Pronto! Da próxima vez, entre com ${nome}.`);
    } catch (x) {
      aviso.textContent = mensagemDaDigital(x);
    }
  });
  document.getElementById("agora-nao")?.addEventListener("click", () => {
    recusarDigital();
    fecharFolha();
    avisar(`Tudo bem. Você pode ligar ${nome} depois, em Conta.`);
  });
}

/**
 * Página da senha nova, ao lado desta: o link do e-mail volta para o mesmo Ponto que a pessoa
 * está usando. Esse endereço precisa estar em Redirect URLs no Supabase (docs/guia-rapido.md).
 */
const paginaNovaSenha = () => new URL("nova-senha.html", location.href).href;

/**
 * Esqueci minha senha: manda um e-mail com o link para criar uma senha nova.
 * @param {() => Promise<void>} aoEntrar
 */
function mostrarEsqueci(aoEntrar) {
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Esqueci minha senha</h3>
      <p>Digite o seu e-mail. Vamos mandar um link para você criar uma senha nova.</p>
      <form id="form-esqueci" novalidate>
        ${campo({ nome: "email", rotulo: "E-mail", tipo: "email", obrigatorio: true, modo: "email" })}
        <button class="btn" type="submit">Mandar o link</button>
        <p class="erro-form" role="alert"></p>
      </form>
      <button type="button" class="link" id="voltar-entrar">Voltar</button>`,
  );
  ligar(
    "form-esqueci",
    (d) => (!d.email ? "Digite o seu e-mail." : null),
    async (d) => {
      const { error } = await db().auth.resetPasswordForEmail(d.email.toLowerCase(), {
        redirectTo: paginaNovaSenha(),
      });
      if (error) throw error;
      avisar("Pronto: se esse e-mail tiver acesso, o link chega em alguns minutos. Olhe também o spam.");
      mostrarEntrada(aoEntrar);
    },
  );
  document.getElementById("voltar-entrar")?.addEventListener("click", () => mostrarEntrada(aoEntrar));
}

/**
 * Criar acesso: nome, e-mail e senha. Serve para o dono e para o funcionário.
 * @param {() => Promise<void>} aoEntrar
 */
function mostrarCriarAcesso(aoEntrar) {
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Criar meu acesso</h3>
      <p>Leva um minuto. Depois você cadastra a empresa ou usa o código que o seu gerente mandou.</p>
      <form id="form-criar" novalidate>
        ${campo({ nome: "nome", rotulo: "Seu nome", obrigatorio: true, max: 120 })}
        ${campo({ nome: "cpf", rotulo: "CPF", obrigatorio: true, modo: "numeric", dica: "para entrar com CPF ou e-mail" })}
        ${campo({ nome: "email", rotulo: "E-mail", tipo: "email", obrigatorio: true, modo: "email" })}
        ${campo({ nome: "senha", rotulo: "Crie uma senha", tipo: "password", obrigatorio: true, dica: "pelo menos 8 caracteres" })}
        ${campo({ nome: "senha2", rotulo: "Digite a senha de novo", tipo: "password", obrigatorio: true })}
        <button class="btn" type="submit">Criar acesso</button>
        <p class="erro-form" role="alert"></p>
      </form>
      <button type="button" class="link" id="voltar-entrar">Já tenho acesso</button>`,
  );
  const form = ligar(
    "form-criar",
    (d) => {
      if (!d.nome || !d.cpf || !d.email || !d.senha) return "Preencha nome, CPF, e-mail e senha.";
      if (!cpfValido(d.cpf)) return "Confira o CPF.";
      if (d.senha.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
      if (d.senha !== d.senha2) return "As duas senhas não estão iguais. Digite de novo.";
      return null;
    },
    async (d) => {
      const { data, error } = await db().auth.signUp({
        email: d.email.toLowerCase(),
        password: d.senha,
        options: {
          data: { nome: d.nome, cpf: soDigitos(d.cpf) },
          emailRedirectTo: `${CONFIG.urlApp.replace(/app\/$/, "")}ponto/`,
        },
      });
      if (error) throw error;
      // E-mail que já tem acesso: o Supabase não avisa com erro, só devolve o usuário sem identidades.
      if (data.user && data.user.identities?.length === 0) {
        throw new Error("Esse e-mail já tem acesso. Volte e toque em Entrar, ou em Esqueci minha senha.");
      }
      if (!data.session) {
        avisar("Quase lá: confirme o e-mail que acabamos de mandar e depois entre.");
        return mostrarEntrada(aoEntrar);
      }
      secao().hidden = true;
      await aoEntrar();
    },
  );
  form
    .querySelectorAll('input[type="password"]')
    .forEach((i) => i.setAttribute("autocomplete", "new-password"));
  document.getElementById("voltar-entrar")?.addEventListener("click", () => mostrarEntrada(aoEntrar));
}

/**
 * Quem entrou mas ainda não tem empresa escolhe o caminho.
 * @param {() => Promise<void>} aoEntrar
 */
export function mostrarBoasVindas(aoEntrar) {
  secao().hidden = false;
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Bem-vindo ao Lócus Ponto</h3>
      <p>Como você vai usar o ponto?</p>
      <button type="button" class="btn" id="sou-dono">Sou o dono ou gerente: cadastrar a empresa</button>
      <div class="sp"></div>
      <button type="button" class="btn ghost" id="tenho-codigo">Sou funcionário: tenho um código</button>
      <button type="button" class="link" id="sair">Sair</button>`,
  );
  document.getElementById("sou-dono")?.addEventListener("click", () => mostrarCadastroEmpresa(aoEntrar));
  document.getElementById("tenho-codigo")?.addEventListener("click", () => mostrarCodigo(aoEntrar));
  document.getElementById("sair")?.addEventListener("click", () => db().auth.signOut());
}

/** @param {() => Promise<void>} aoEntrar */
function mostrarCadastroEmpresa(aoEntrar) {
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Sua empresa</h3>
      <p>Você ganha 30 dias grátis para testar. Não pedimos cartão agora.</p>
      <form id="form-empresa" novalidate>
        ${campo({ nome: "documento", rotulo: "CNPJ (ou CPF, se for pessoa física)", obrigatorio: true, modo: "numeric" })}
        ${campo({ nome: "razao", rotulo: "Nome da empresa", obrigatorio: true, max: 200 })}
        <button class="btn" type="submit">Cadastrar e começar</button>
        <p class="erro-form" role="alert"></p>
      </form>
      <button type="button" class="link" id="voltar">Voltar</button>`,
  );
  ligar(
    "form-empresa",
    (d) => {
      const doc = soDigitos(d.documento);
      if (!(doc.length === 14 ? cnpjValido(doc) : cpfValido(doc))) return "Confira o CNPJ ou CPF.";
      if (!d.razao || d.razao.length < 2) return "Informe o nome da empresa.";
      return null;
    },
    async (d) => {
      const { error } = await db().rpc("criar_conta", {
        p_razao_social: d.razao,
        p_documento: soDigitos(d.documento),
        p_produtos: ["ponto"],
      });
      if (error) throw error;
      avisar("Empresa cadastrada. Agora cadastre a sua equipe.");
      secao().hidden = true;
      location.hash = "#/equipe";
      await aoEntrar();
    },
  );
  document.getElementById("voltar")?.addEventListener("click", () => mostrarBoasVindas(aoEntrar));
}

/** @param {() => Promise<void>} aoEntrar */
function mostrarCodigo(aoEntrar) {
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Código do funcionário</h3>
      <p>O seu gerente manda um código de 8 letras e números pelo WhatsApp.</p>
      <form id="form-codigo" novalidate>
        ${campo({ nome: "codigo", rotulo: "Código", obrigatorio: true, max: 8, dica: "ex.: K7M2Q9XA" })}
        <button class="btn" type="submit">Entrar na empresa</button>
        <p class="erro-form" role="alert"></p>
      </form>
      <button type="button" class="link" id="voltar">Voltar</button>`,
  );
  ligar(
    "form-codigo",
    (d) => (/^[A-Za-z0-9]{8}$/.test(d.codigo) ? null : "O código tem 8 letras e números."),
    async (d) => {
      const { error } = await db().rpc("aceitar_convite", { p_codigo: d.codigo });
      if (error) throw error;
      avisar("Pronto! Agora você já pode bater o ponto.");
      secao().hidden = true;
      location.hash = "#/bater";
      await aoEntrar();
    },
  );
  document.getElementById("voltar")?.addEventListener("click", () => mostrarBoasVindas(aoEntrar));
}

/** Mensagem quando o app ainda não foi ligado ao Supabase. */
export function mostrarEmPreparacao() {
  secao().hidden = false;
  pintar(
    caixa(),
    html`<h3 id="login-titulo">O Lócus Ponto está quase pronto.</h3>
      <p>Enquanto isso, fale com a Lócus pelo WhatsApp.</p>
      <a class="btn" href="https://wa.me/${CONFIG.whatsapp}" rel="noopener">Falar no WhatsApp</a>`,
  );
}
