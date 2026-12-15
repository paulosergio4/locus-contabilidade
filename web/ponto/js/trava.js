/**
 * Trava do Lócus Ponto: toda vez que o Ponto é aberto, pede a digital ou a senha.
 *
 * - Ao abrir (ou recarregar) a página, o acesso guardado no aparelho é encerrado e a tela de entrada
 *   aparece. Assim ninguém bate o ponto por outra pessoa só pegando o celular desbloqueado.
 * - Quando o app volta depois de ficar fechado ou em segundo plano por mais de `MINUTOS_FORA`,
 *   trava de novo.
 * - Exceções (a pessoa acabou de provar quem é): link de confirmação do e-mail com o acesso no
 *   endereço, e a volta da página de senha nova (ver nova-senha.js).
 *
 * A trava encerra a sessão de verdade (no servidor também), e não só esconde a tela.
 */

/** Minutos fora do app que bastam para pedir a digital ou a senha de novo. */
export const MINUTOS_FORA = 1;

/** Aviso de uma vez só, gravado pela página de senha nova, de que a pessoa acabou de entrar. */
export const CHAVE_LIBERADO = "locus-ponto.liberado";

/** Por quanto tempo o aviso da página de senha nova vale. */
const VALIDADE_LIBERADO_MS = 60_000;

/**
 * O endereço traz um acesso recém-criado (link de confirmação de e-mail)?
 * @param {{ hash: string, search: string }} endereco
 */
export function sessaoNoEndereco({ hash, search }) {
  const doHash = new URLSearchParams(hash.replace(/^#/, ""));
  const daBusca = new URLSearchParams(search);
  return doHash.has("access_token") || daBusca.has("code") || daBusca.has("token_hash");
}

/**
 * Deve pedir a digital ou a senha ao abrir?
 * @param {{ temSessaoNoEndereco: boolean, liberadoEm: number | null, agora: number }} situacao
 */
export function travarAoAbrir({ temSessaoNoEndereco, liberadoEm, agora }) {
  if (temSessaoNoEndereco) return false;
  if (liberadoEm !== null && agora - liberadoEm >= 0 && agora - liberadoEm < VALIDADE_LIBERADO_MS)
    return false;
  return true;
}

/**
 * Ficou fora tempo bastante para travar de novo?
 * @param {number | null} saiuEm quando o app foi para segundo plano (ms), ou null
 * @param {number} agora
 */
export function travarAoVoltar(saiuEm, agora) {
  return saiuEm !== null && agora - saiuEm >= MINUTOS_FORA * 60_000;
}

/** Lê e apaga o aviso da página de senha nova. */
export function lerLiberado() {
  try {
    const valor = sessionStorage.getItem(CHAVE_LIBERADO);
    sessionStorage.removeItem(CHAVE_LIBERADO);
    const numero = Number(valor);
    return valor && Number.isFinite(numero) ? numero : null;
  } catch {
    return null;
  }
}

/** A página de senha nova chama isto antes de abrir o Ponto já logado. */
export function marcarLiberado() {
  try {
    sessionStorage.setItem(CHAVE_LIBERADO, String(Date.now()));
  } catch {
    // sem sessionStorage o Ponto só pede a senha nova mais uma vez
  }
}

/**
 * Vigia quando o app vai para segundo plano e chama `aoTravar` se voltar depois do limite.
 * @param {() => void} aoTravar
 */
export function vigiarSaida(aoTravar) {
  /** @type {number | null} */
  let saiuEm = null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      saiuEm = Date.now();
      return;
    }
    const travar = travarAoVoltar(saiuEm, Date.now());
    saiuEm = null;
    if (travar) aoTravar();
  });
  // Safari (iPhone): ao voltar para uma página guardada na memória, conta o tempo fora também.
  window.addEventListener("pagehide", () => {
    saiuEm ??= Date.now();
  });
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    const travar = travarAoVoltar(saiuEm, Date.now());
    saiuEm = null;
    if (travar) aoTravar();
  });
}
