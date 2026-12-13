/**
 * Qual tela do Lócus Ponto abrir. Sem DOM, para dar para testar com `npm test`.
 */

/** Tela que abre primeiro: o Ponto existe para bater o ponto. */
export const TELA_INICIAL = "bater";

/**
 * Tela a abrir quando o endereço pede uma tela que a pessoa não tem (ou nenhuma):
 * "Bater ponto" para quem bate ponto; para o gestor que não bate ponto, a primeira aba dele.
 * @param {string} pedida tela do endereço (#/tela), "" se não tiver
 * @param {string[]} permitidas abas que a pessoa vê, na ordem do menu
 * @returns {string}
 */
export function escolherTela(pedida, permitidas) {
  if (permitidas.includes(pedida)) return pedida;
  return permitidas.includes(TELA_INICIAL) ? TELA_INICIAL : permitidas[0];
}
