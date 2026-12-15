/**
 * Ponto de partida do Lócus Ponto.
 * 0. link de "Esqueci minha senha" que caiu aqui: vai para a página de senha nova;
 * 1. aplica o tema e registra o modo instalável (botão "Instalar no celular" em instalar.js);
 * 2. pede a digital ou a senha toda vez que o Ponto abre (trava.js), e de novo depois de um tempo fora;
 *    só então confere quem entrou;
 * 3. sem empresa ainda: mostra as boas-vindas (cadastrar empresa ou usar código do gerente);
 * 4. com empresa: abre as abas do papel da pessoa, começando em "Bater ponto" para quem bate ponto.
 */
import { supabaseConfigurado } from "../../compartilhado/js/config.js";
import { aplicarTema, avisar, prepararFolha, temaSalvo } from "../../compartilhado/js/ui.js";
import { db, mensagemDeErro } from "./banco.js";
import { carregarEstado, estado } from "./estado.js";
import { prepararInstalacao } from "./instalar.js";
import { iniciarNavegacao, recarregar } from "./navegacao.js";
import { lerLiberado, sessaoNoEndereco, travarAoAbrir, vigiarSaida } from "./trava.js";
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

/**
 * Encerra o acesso guardado neste aparelho (só este aparelho; os outros continuam).
 * @returns {Promise<boolean>} true se encerrou (o aviso SIGNED_OUT vem), false se não deu (sem internet)
 */
async function encerrarAcesso() {
  try {
    const { data } = await db().auth.getSession();
    if (!data.session) return true;
    const { error } = await db().auth.signOut({ scope: "local" });
    return !error;
  } catch {
    return false;
  }
}

/** Esconde o app e pede a digital ou a senha, mesmo sem ter encerrado o acesso. */
function mostrarTravado() {
  app().hidden = true;
  estado.perfil = null;
  mostrarEntrada(abrirApp);
}

async function iniciar() {
  if (linkDeRecuperacao()) return;
  aplicarTema(temaSalvo());
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  prepararInstalacao();
  if (!supabaseConfigurado()) return mostrarEmPreparacao();
  prepararFolha();
  const travar = travarAoAbrir({
    temSessaoNoEndereco: sessaoNoEndereco(location),
    liberadoEm: lerLiberado(),
    agora: Date.now(),
  });
  // Encerra o acesso guardado antes de ligar o aviso de SIGNED_OUT, para a entrada aparecer uma vez só.
  if (travar) await encerrarAcesso();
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
  vigiarSaida(async () => {
    if (app().hidden && !estado.perfil) return; // já está na tela de entrada
    // O aviso SIGNED_OUT acima mostra a entrada; sem internet ele não vem, então mostramos aqui.
    if (!(await encerrarAcesso())) mostrarTravado();
  });
  if (travar) return mostrarEntrada(abrirApp);
  try {
    await abrirApp();
  } catch (erro) {
    avisar(mensagemDeErro(erro), "erro");
    mostrarEntrada(abrirApp);
  }
}

iniciar();
