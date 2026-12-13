/**
 * Ponto de partida do Lócus Ponto.
 * 0. link de "Esqueci minha senha" que caiu aqui: vai para a página de senha nova;
 * 1. aplica o tema e registra o modo instalável (botão "Instalar no celular" em instalar.js);
 * 2. confere se há alguém logado;
 * 3. sem empresa ainda: mostra as boas-vindas (cadastrar empresa ou usar código do gerente);
 * 4. com empresa: abre as abas do papel da pessoa, começando em "Bater ponto" para quem bate ponto.
 */
import { supabaseConfigurado } from "../../compartilhado/js/config.js";
import { aplicarTema, avisar, prepararFolha, temaSalvo } from "../../compartilhado/js/ui.js";
import { db, mensagemDeErro } from "./banco.js";
import { carregarEstado, estado } from "./estado.js";
import { prepararInstalacao } from "./instalar.js";
import { iniciarNavegacao, recarregar } from "./navegacao.js";
import { mostrarBoasVindas, mostrarEmPreparacao, mostrarEntrada } from "./telas/entrada.js";

const app = () => /** @type {HTMLElement} */ (document.getElementById("app"));
let navegacaoLigada = false;

/** Página que cuida do link de "Esqueci minha senha" (ver nova-senha.js). */
const NOVA_SENHA = "nova-senha.html";

/**
 * Link de recuperação aberto no Ponto (e-mails antigos, ou o Supabase voltou para cá):
 * leva o link inteiro para a página de senha nova antes de o app carregar e cobrir a tela.
 * @returns {boolean} true se mandou para a outra página
 */
function linkDeRecuperacao() {
  if (new URLSearchParams(location.hash.slice(1)).get("type") !== "recovery") return false;
  location.replace(NOVA_SENHA + location.hash);
  return true;
}

async function abrirApp() {
  await carregarEstado();
  if (!estado.perfil) return mostrarEntrada(abrirApp);
  if (!estado.conta) {
    app().hidden = true;
    return mostrarBoasVindas(abrirApp);
  }
  app().hidden = false;
  if (navegacaoLigada) recarregar();
  else {
    navegacaoLigada = true;
    iniciarNavegacao();
  }
}

async function iniciar() {
  if (linkDeRecuperacao()) return;
  aplicarTema(temaSalvo());
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  prepararInstalacao();
  if (!supabaseConfigurado()) return mostrarEmPreparacao();
  prepararFolha();
  db().auth.onAuthStateChange((evento) => {
    if (evento === "PASSWORD_RECOVERY") {
      // Já logado pelo link: a senha nova é criada na página própria.
      location.replace(NOVA_SENHA);
      return;
    }
    if (evento === "SIGNED_OUT") {
      app().hidden = true;
      estado.perfil = null;
      mostrarEntrada(abrirApp);
    }
  });
  try {
    await abrirApp();
  } catch (erro) {
    avisar(mensagemDeErro(erro), "erro");
    mostrarEntrada(abrirApp);
  }
}

iniciar();
