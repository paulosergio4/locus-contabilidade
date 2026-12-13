/**
 * Ponto de partida do Lócus Ponto.
 * 1. aplica o tema e registra o modo instalável;
 * 2. confere se há alguém logado;
 * 3. sem empresa ainda: mostra as boas-vindas (cadastrar empresa ou usar código do gerente);
 * 4. com empresa: abre as abas do papel da pessoa (gestor e/ou funcionário).
 */
import { supabaseConfigurado } from "../../compartilhado/js/config.js";
import { aplicarTema, avisar, prepararFolha, temaSalvo } from "../../compartilhado/js/ui.js";
import { db, mensagemDeErro } from "./banco.js";
import { carregarEstado, estado } from "./estado.js";
import { iniciarNavegacao, recarregar } from "./navegacao.js";
import { mostrarBoasVindas, mostrarEmPreparacao, mostrarEntrada, mostrarNovaSenha } from "./telas/entrada.js";

const app = () => /** @type {HTMLElement} */ (document.getElementById("app"));
let navegacaoLigada = false;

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
  aplicarTema(temaSalvo());
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (!supabaseConfigurado()) return mostrarEmPreparacao();
  prepararFolha();
  db().auth.onAuthStateChange((evento) => {
    if (evento === "PASSWORD_RECOVERY") {
      app().hidden = true;
      mostrarNovaSenha(abrirApp);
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
