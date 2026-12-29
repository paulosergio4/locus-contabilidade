/**
 * Ponto de partida do emissor do Lócus Nota.
 *
 *   npm run rodar      fica rodando: um ciclo a cada INTERVALO_SEGUNDOS (padrão 30)
 *   npm run uma-vez    roda um ciclo e sai (bom para testar ou para um agendador)
 *
 * Cada ciclo: reenvia pendências, confere envios sem resposta, emite a fila, cancela o
 * que foi pedido e refaz PDFs que faltaram. Detalhes em processar.js.
 * As variáveis de ambiente estão em .env.exemplo.
 */
import { setTimeout as esperar } from "node:timers/promises";
import { abrirBanco } from "./banco.js";
import { criarGuardarArquivo } from "./arquivos.js";
import { criarClientes } from "./clientes.js";
import { lerChave } from "./cofre.js";
import { lerConfig } from "./config.js";
import { ciclo } from "./processar.js";

/** Log em uma linha de JSON, fácil de filtrar no painel do servidor. */
const log = {
  /** @param {string} mensagem @param {object} [dados] */
  info: (mensagem, dados = {}) =>
    console.log(JSON.stringify({ quando: new Date(), nivel: "info", mensagem, ...dados })),
  /** @param {string} mensagem @param {object} [dados] */
  erro: (mensagem, dados = {}) =>
    console.error(JSON.stringify({ quando: new Date(), nivel: "erro", mensagem, ...dados })),
};

const config = lerConfig();
const chaveCofre = lerChave(config.chaveCofre);
const repo = abrirBanco(config.bancoUrl);
const guardarArquivo = criarGuardarArquivo(config.supabaseUrl, config.supabaseChaveSecreta);
const umaVez = process.argv.includes("--uma-vez");

let parar = false;
for (const sinal of ["SIGINT", "SIGTERM"]) {
  process.on(sinal, () => {
    log.info("pedido para parar; termino o ciclo atual e saio");
    parar = true;
  });
}

log.info("emissor iniciado", { ambiente: config.ambiente, layout: config.layout });
do {
  // Clientes novos a cada ciclo: se uma empresa trocar o certificado, o novo já vale.
  const clientes = criarClientes({ repo, chaveCofre, ambiente: config.ambiente, layout: config.layout });
  try {
    const feitas = await ciclo({ repo, obterCliente: clientes.obter, guardarArquivo, log });
    if (feitas > 0) log.info("ciclo terminado", { notas: feitas });
  } catch (erro) {
    log.erro("ciclo falhou", { erro: String(erro) });
  } finally {
    await clientes.fecharTodos();
  }
  if (!umaVez && !parar) await esperar(config.intervaloSegundos * 1000);
} while (!umaVez && !parar);

await repo.fechar();
log.info("emissor parado");
