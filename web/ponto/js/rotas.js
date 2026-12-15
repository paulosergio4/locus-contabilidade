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

/** Quantas abas cabem no menu de baixo sem apertar no celular. */
export const MAXIMO_DE_ABAS = 5;

/** @typedef {[rota: string, texto: string, icone: string]} Aba */

/**
 * Todas as telas que a pessoa pode abrir, na ordem do menu. "Bater ponto" vem primeiro.
 * @param {{ gestor: boolean, bate: boolean }} quem gestor = dono ou gerente; bate = é funcionário
 * @returns {Aba[]}
 */
export function telasDaPessoa({ gestor, bate }) {
  /** @type {Aba[]} */
  const lista = [];
  if (bate) lista.push(["bater", "Bater ponto", "relogio"]);
  if (gestor) lista.push(["hoje", "Hoje", "home"], ["equipe", "Equipe", "users"]);
  if (gestor || bate) lista.push(["espelho", gestor ? "Mês" : "Espelho", "cal"]);
  lista.push(["ajustes", "Ajustes", "check"], ["conta", "Conta", "pessoa"]);
  return lista;
}

/**
 * Divide as telas entre as abas e o "Mais". Até 5 telas, todas viram aba. Passou disso, as
 * 4 primeiras ficam como aba e as outras (Ajustes e Conta, as menos usadas no dia a dia)
 * vão para a tela "Mais". O gestor vê os ajustes pendentes também na tela "Hoje".
 * @param {Aba[]} telas
 * @returns {{ abas: Aba[], mais: Aba[] }}
 */
export function montarMenu(telas) {
  if (telas.length <= MAXIMO_DE_ABAS) return { abas: telas, mais: [] };
  const fixas = MAXIMO_DE_ABAS - 1;
  return { abas: [...telas.slice(0, fixas), ["mais", "Mais", "menu"]], mais: telas.slice(fixas) };
}
