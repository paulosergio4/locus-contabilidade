/**
 * Mostra uma chave nova para LOCUS_COFRE_CHAVE.
 *
 *   npm run gerar-chave
 *
 * Gere uma vez só e guarde num lugar seguro (gerenciador de senhas). Sem ela, os
 * certificados guardados no cofre não abrem mais: seria preciso guardar todos de novo.
 */
import { gerarChave } from "./cofre.js";

console.log(gerarChave());
