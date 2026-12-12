/**
 * Telas de entrada do Lócus Nota, feitas para quem nunca emitiu uma nota:
 * - Entrar, criar acesso, esqueci a senha e senha nova;
 * - Boas-vindas: cadastrar a empresa só com o CNPJ (o app busca o resto na Receita)
 *   ou ligar o Nota numa empresa que a pessoa já usa no Lócus Ponto.
 */
import { CONFIG } from "../../../compartilhado/js/config.js";
import { cnpjValido, cpfValido, documentoBR, soDigitos } from "../../../compartilhado/js/formatos.js";
import { html, pintar } from "../../../compartilhado/js/html.js";
import { avisar, comCarregando } from "../../../compartilhado/js/ui.js";
import { campo, lerFormulario } from "../../../app/js/componentes.js";
import { db, entrarComCpf, mensagemDeErro } from "../banco.js";
import { estado } from "../estado.js";
import { buscarCnpj, nomeDoRegime } from "../receita.js";
import { cnaeBR, sugerirServico } from "../servicos.js";

/** @typedef {import("../receita.js").EmpresaDaReceita} EmpresaDaReceita */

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

/** @param {string} id @param {() => void} acao */
const aoClicar = (id, acao) => document.getElementById(id)?.addEventListener("click", acao);

/** Endereço desta página: os links dos e-mails voltam para o Nota. */
const estaPagina = () => `${location.origin}${location.pathname}`;

/** Link do WhatsApp da Lócus, para quem travar em qualquer passo. */
const ajuda = () =>
  html`<a class="link" href="https://wa.me/${CONFIG.whatsapp}" rel="noopener">Precisa de ajuda? Fale com a Lócus</a>`;

/**
 * Entrar com CPF ou e-mail e senha.
 * @param {() => Promise<void>} aoEntrar
 */
export function mostrarEntrada(aoEntrar) {
  secao().hidden = false;
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Lócus Nota</h3>
      <p>Emita as notas e as guias da sua empresa pelo celular, sem complicação.</p>
      <form id="form-entrar" novalidate>
        ${campo({ nome: "login", rotulo: "CPF ou e-mail", obrigatorio: true })}
        ${campo({ nome: "senha", rotulo: "Senha", tipo: "password", obrigatorio: true })}
        <button class="btn" type="submit">Entrar</button>
        <p class="erro-form" role="alert"></p>
      </form>
      <div class="sp"></div>
      <p class="s">Primeira vez aqui? Leva 2 minutos.</p>
      <button type="button" class="btn ghost" id="ir-criar">Criar meu acesso</button>
      <button type="button" class="link" id="esqueci">Esqueci minha senha</button>`,
  );
  const form = ligar(
    "form-entrar",
    (d) => {
      if (!d.login || !d.senha) return "Preencha CPF (ou e-mail) e senha.";
      if (!d.login.includes("@") && !cpfValido(d.login)) return "Confira o CPF. Ou use o seu e-mail.";
      return null;
    },
    async (d) => {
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
    },
  );
  form.querySelector('input[name="login"]')?.setAttribute("autocomplete", "username");
  form.querySelector('input[type="password"]')?.setAttribute("autocomplete", "current-password");
  aoClicar("ir-criar", () => mostrarCriarAcesso(aoEntrar));
  aoClicar("esqueci", () => mostrarEsqueci(aoEntrar));
}

/** @param {() => Promise<void>} aoEntrar */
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
        redirectTo: estaPagina(),
      });
      if (error) throw error;
      avisar("Pronto: se esse e-mail tiver acesso, o link chega em alguns minutos. Olhe também o spam.");
      mostrarEntrada(aoEntrar);
    },
  );
  aoClicar("voltar-entrar", () => mostrarEntrada(aoEntrar));
}

/**
 * Senha nova: aparece quando a pessoa abre o link do e-mail de "Esqueci minha senha".
 * @param {() => Promise<void>} aoEntrar
 */
export function mostrarNovaSenha(aoEntrar) {
  secao().hidden = false;
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Crie uma senha nova</h3>
      <p>Depois disso você já entra direto.</p>
      <form id="form-nova-senha" novalidate>
        ${campo({ nome: "senha", rotulo: "Senha nova", tipo: "password", obrigatorio: true, dica: "pelo menos 8 caracteres" })}
        ${campo({ nome: "senha2", rotulo: "Digite a senha de novo", tipo: "password", obrigatorio: true })}
        <button class="btn" type="submit">Salvar senha</button>
        <p class="erro-form" role="alert"></p>
      </form>`,
  );
  const form = ligar(
    "form-nova-senha",
    (d) => {
      if (!d.senha || d.senha.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
      if (d.senha !== d.senha2) return "As duas senhas não estão iguais. Digite de novo.";
      return null;
    },
    async (d) => {
      const { error } = await db().auth.updateUser({ password: d.senha });
      if (error) throw error;
      avisar("Senha nova salva.");
      secao().hidden = true;
      await aoEntrar();
    },
  );
  form
    .querySelectorAll('input[type="password"]')
    .forEach((i) => i.setAttribute("autocomplete", "new-password"));
}

/** @param {() => Promise<void>} aoEntrar */
function mostrarCriarAcesso(aoEntrar) {
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Criar meu acesso</h3>
      <p>Primeiro o seu acesso. No próximo passo você só digita o CNPJ da empresa.</p>
      <form id="form-criar" novalidate>
        ${campo({ nome: "nome", rotulo: "Seu nome", obrigatorio: true, max: 120 })}
        ${campo({ nome: "cpf", rotulo: "Seu CPF", obrigatorio: true, modo: "numeric", dica: "para entrar com CPF ou e-mail" })}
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
          emailRedirectTo: `${CONFIG.urlApp.replace(/app\/$/, "")}nota/`,
        },
      });
      if (error) throw error;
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
  aoClicar("voltar-entrar", () => mostrarEntrada(aoEntrar));
}

/**
 * Quem entrou mas ainda não tem empresa no Nota.
 * Se já é dono ou gerente de uma empresa no Ponto, oferece ligar o Nota nela.
 * @param {() => Promise<void>} aoEntrar
 */
export function mostrarBoasVindas(aoEntrar) {
  secao().hidden = false;
  const minhas = estado.contas.filter((c) => c.papel === "dono" || c.papel === "gerente");
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Vamos cadastrar a sua empresa</h3>
      <p>Você só digita o CNPJ. O resto a gente busca na Receita. A primeira nota é grátis, sem cartão.</p>
      <button type="button" class="btn" id="cadastrar">Cadastrar pelo CNPJ</button>
      ${minhas.map(
        (c) =>
          html`<div class="sp"></div>
            <button type="button" class="btn ghost" data-conta="${c.conta_id}">
              Usar na ${c.contas.nome_fantasia || c.contas.razao_social}
            </button>`,
      )}
      ${ajuda()}
      <button type="button" class="link" id="sair">Sair</button>`,
  );
  aoClicar("cadastrar", () => mostrarCnpj(aoEntrar));
  aoClicar("sair", () => db().auth.signOut());
  caixa()
    .querySelectorAll("[data-conta]")
    .forEach((b) =>
      b.addEventListener("click", async () => {
        const membro = minhas.find((c) => c.conta_id === /** @type {HTMLElement} */ (b).dataset.conta);
        if (!membro) return;
        const dados = await comCarregando(/** @type {HTMLButtonElement} */ (b), () =>
          buscarCnpj(membro.contas.documento),
        );
        mostrarConfirmacao(aoEntrar, membro.contas.documento, dados, membro.conta_id);
      }),
    );
}

/**
 * Passo 1 do cadastro: só o CNPJ.
 * @param {() => Promise<void>} aoEntrar
 */
function mostrarCnpj(aoEntrar) {
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Qual é o CNPJ da empresa?</h3>
      <p>Está no cartão do CNPJ ou no certificado do MEI.</p>
      <form id="form-cnpj" novalidate>
        ${campo({ nome: "cnpj", rotulo: "CNPJ", obrigatorio: true, modo: "numeric", dica: "00.000.000/0000-00" })}
        <button class="btn" type="submit">Buscar a empresa</button>
        <p class="erro-form" role="alert"></p>
      </form>
      <button type="button" class="link" id="voltar">Voltar</button>`,
  );
  ligar(
    "form-cnpj",
    (d) => (cnpjValido(d.cnpj) ? null : "Confira o CNPJ: são 14 números."),
    async (d) => {
      const cnpj = soDigitos(d.cnpj);
      mostrarConfirmacao(aoEntrar, cnpj, await buscarCnpj(cnpj));
    },
  );
  aoClicar("voltar", () => mostrarBoasVindas(aoEntrar));
}

/**
 * Passo 2: confere os dados que vieram da Receita (ou pede à mão, se a busca falhou).
 * @param {() => Promise<void>} aoEntrar
 * @param {string} cnpj
 * @param {EmpresaDaReceita | null} dados
 * @param {string} [contaExistente] empresa que já usa o Ponto
 */
function mostrarConfirmacao(aoEntrar, cnpj, dados, contaExistente) {
  if (!dados) return mostrarManual(aoEntrar, cnpj, contaExistente);
  if (!dados.ativa) {
    pintar(
      caixa(),
      html`<h3 id="login-titulo">Esse CNPJ não está ativo</h3>
        <p>
          Na Receita, ${dados.razao_social} aparece como "${dados.situacao.toLowerCase()}". Só empresas ativas
          podem emitir nota.
        </p>
        ${ajuda()}
        <button type="button" class="link" id="voltar">Tentar outro CNPJ</button>`,
    );
    return aoClicar("voltar", () => mostrarCnpj(aoEntrar));
  }
  const servico = sugerirServico(dados.cnae);
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Achamos a sua empresa</h3>
      <div class="resumo">
        <p class="frase"><b>${dados.nome_fantasia || dados.razao_social}</b></p>
        <p class="s">${dados.razao_social} · ${documentoBR(cnpj)}</p>
        <p class="s">${dados.municipio}${dados.uf ? ` / ${dados.uf}` : ""}</p>
        <p class="s">Atividade: ${dados.atividade || cnaeBR(dados.cnae)}</p>
        <p class="s">Regime: <b>${nomeDoRegime(dados.regime)}</b></p>
      </div>
      <p class="s">
        ${dados.regime === "mei" ? "A primeira nota é grátis. Depois, plano Lócus Nota MEI: R$ 29,90 por mês, até 5 notas por mês." : "A primeira nota é grátis. Depois, plano Lócus Nota Empresa: R$ 49,90 por mês, até 50 notas por mês."}
      </p>
      <button type="button" class="btn" id="comecar">Está certo, começar</button>
      <p class="erro-form" role="alert" id="erro-comecar"></p>
      <button type="button" class="link" id="errado">Os dados estão errados</button>`,
  );
  aoClicar("errado", () => mostrarManual(aoEntrar, cnpj, contaExistente, dados));
  const botao = /** @type {HTMLButtonElement} */ (document.getElementById("comecar"));
  botao.addEventListener("click", async () => {
    try {
      await comCarregando(botao, () =>
        comecar(cnpj, { ...dados, servico_codigo: servico?.codigo ?? null }, contaExistente),
      );
      await entrarNoApp(aoEntrar);
    } catch (x) {
      /** @type {HTMLElement} */ (document.getElementById("erro-comecar")).textContent = mensagemDeErro(x);
    }
  });
}

/**
 * Cadastro à mão: quando a Receita não respondeu ou os dados estão errados.
 * @param {() => Promise<void>} aoEntrar
 * @param {string} cnpj
 * @param {string} [contaExistente]
 * @param {EmpresaDaReceita} [base]
 */
function mostrarManual(aoEntrar, cnpj, contaExistente, base) {
  pintar(
    caixa(),
    html`<h3 id="login-titulo">Dados da empresa</h3>
      <p>${base ? "Corrija o que estiver errado." : "Não conseguimos buscar na Receita agora. Preencha estes 4 dados."}</p>
      <form id="form-manual" novalidate>
        ${campo({ nome: "razao", rotulo: "Nome da empresa (razão social)", obrigatorio: true, max: 200, valor: base?.razao_social })}
        ${campo({ nome: "municipio", rotulo: "Cidade", obrigatorio: true, max: 100, valor: base?.municipio })}
        ${campo({ nome: "uf", rotulo: "Estado (sigla)", obrigatorio: true, max: 2, valor: base?.uf ?? "MG" })}
        ${campo({
          nome: "regime",
          rotulo: "A empresa é",
          tipo: "select",
          obrigatorio: true,
          valor: base?.regime ?? "mei",
          opcoes: [
            ["mei", "MEI"],
            ["simples", "Simples Nacional (ME ou EPP)"],
            ["outro", "Lucro Presumido ou Real"],
          ],
        })}
        <button class="btn" type="submit">Começar</button>
        <p class="erro-form" role="alert"></p>
      </form>
      <button type="button" class="link" id="voltar">Voltar</button>`,
  );
  ligar(
    "form-manual",
    (d) => {
      if (!d.razao || d.razao.length < 2) return "Informe o nome da empresa.";
      if (!d.municipio) return "Informe a cidade.";
      if (!/^[A-Za-z]{2}$/.test(d.uf)) return "O estado tem 2 letras, por exemplo MG.";
      return null;
    },
    async (d) => {
      await comecar(
        cnpj,
        {
          ...(base ?? {}),
          razao_social: d.razao,
          municipio: d.municipio,
          uf: d.uf.toUpperCase(),
          regime: /** @type {"mei" | "simples" | "outro"} */ (d.regime),
          servico_codigo: sugerirServico(base?.cnae)?.codigo ?? null,
        },
        contaExistente,
      );
      await entrarNoApp(aoEntrar);
    },
  );
  aoClicar("voltar", () => mostrarCnpj(aoEntrar));
}

/**
 * Cria a empresa (ou usa a que já existe no Ponto), liga o Nota e grava os dados fiscais.
 * @param {string} cnpj
 * @param {Partial<EmpresaDaReceita> & { razao_social: string, regime: "mei" | "simples" | "outro",
 *   servico_codigo: string | null }} d
 * @param {string} [contaExistente]
 */
async function comecar(cnpj, d, contaExistente) {
  let conta = contaExistente;
  if (!conta) {
    const { data, error } = await db().rpc("criar_conta", {
      p_razao_social: d.razao_social,
      p_documento: cnpj,
      p_produtos: ["nota"],
    });
    if (error) throw error;
    conta = /** @type {string} */ (data);
    // Nome fantasia da Receita: é o nome que aparece no app ("Salão da Mari").
    if (d.nome_fantasia) await db().from("contas").update({ nome_fantasia: d.nome_fantasia }).eq("id", conta);
  }
  const ligado = await db().rpc("nota_comecar", { p_conta: conta, p_regime: d.regime });
  if (ligado.error) throw ligado.error;
  const { error } = await db()
    .from("nota_empresas")
    .upsert({
      conta_id: conta,
      regime: d.regime,
      cnae: d.cnae ?? null,
      atividade: d.atividade || null,
      cep: d.cep ?? null,
      logradouro: d.logradouro || null,
      numero: d.numero || null,
      complemento: d.complemento || null,
      bairro: d.bairro || null,
      municipio: d.municipio || null,
      municipio_ibge: d.municipio_ibge ?? null,
      uf: d.uf ?? null,
      email: d.email || null,
      telefone: d.telefone || null,
      servico_codigo: d.servico_codigo,
      vende_produto: d.regime !== "mei",
    });
  if (error) throw error;
}

/** @param {() => Promise<void>} aoEntrar */
async function entrarNoApp(aoEntrar) {
  avisar("Empresa pronta. Vamos emitir a sua primeira nota?");
  secao().hidden = true;
  location.hash = "#/emitir";
  await aoEntrar();
}

/** Mensagem quando o app ainda não foi ligado ao Supabase. */
export function mostrarEmPreparacao() {
  secao().hidden = false;
  pintar(
    caixa(),
    html`<h3 id="login-titulo">O Lócus Nota está quase pronto.</h3>
      <p>Enquanto isso, fale com a Lócus pelo WhatsApp.</p>
      <a class="btn" href="https://wa.me/${CONFIG.whatsapp}" rel="noopener">Falar no WhatsApp</a>`,
  );
}
