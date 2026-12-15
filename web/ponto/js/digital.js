/**
 * Entrar no Lócus Ponto com a digital (ou com o rosto ou o PIN que destrava o celular).
 *
 * Usa as passkeys do Supabase Auth (WebAuthn). A digital nunca sai do celular: o aparelho guarda
 * uma chave, e a digital só destrava essa chave. O servidor recebe uma assinatura e confere.
 * - A pessoa entra uma vez com CPF/e-mail e senha e liga a digital (oferta logo depois de entrar,
 *   ou em Conta). A entrada com senha continua valendo sempre.
 * - Depois, na tela de entrada, "Entrar com a digital" abre o pedido de digital do próprio celular.
 *
 * Precisa estar ligado no Supabase: Authentication → Passkeys (ver ecossistema/supabase/README.md).
 */
import { db } from "./banco.js";
import { ehCelular } from "./instalar.js";

/** Marca, neste aparelho, que a digital foi ligada aqui (mostra o botão em destaque na entrada). */
const CHAVE_LIGADA = "locus-ponto.digital";
/** Marca que a pessoa respondeu "Agora não" à oferta, para não perguntar de novo a cada entrada. */
const CHAVE_RECUSOU = "locus-ponto.digital.recusou";

/** @param {string} chave */
function ler(chave) {
  try {
    return globalThis.localStorage?.getItem(chave) ?? null;
  } catch {
    return null; // navegação privada pode bloquear o localStorage
  }
}

/** @param {string} chave @param {string | null} valor */
function gravar(chave, valor) {
  try {
    if (valor === null) globalThis.localStorage?.removeItem(chave);
    else globalThis.localStorage?.setItem(chave, valor);
  } catch {
    // sem localStorage o app só deixa de lembrar; a digital continua funcionando
  }
}

/**
 * O aparelho tem leitor de digital, rosto ou PIN que o navegador deixa usar?
 * Só no celular: no computador o Ponto entra só com a senha (sem botão, sem pergunta e sem a
 * janela do Windows Hello), a pedido do Paulo em 15/12.
 * @returns {Promise<boolean>}
 */
export async function digitalDisponivel() {
  if (!ehCelular(navigator.userAgent, navigator.maxTouchPoints)) return false;
  try {
    const credencial = /** @type {any} */ (globalThis).PublicKeyCredential;
    if (!credencial || typeof credencial.isUserVerifyingPlatformAuthenticatorAvailable !== "function") {
      return false;
    }
    return Boolean(await credencial.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** A digital já foi ligada neste aparelho? */
export function digitalLigadaAqui() {
  return ler(CHAVE_LIGADA) === "1";
}

/**
 * Deve perguntar, logo depois de entrar com a senha, se a pessoa quer usar a digital?
 * @param {{ disponivel: boolean, ligadaAqui: boolean, recusou: boolean }} situacao
 */
export function deveOferecer({ disponivel, ligadaAqui, recusou }) {
  return disponivel && !ligadaAqui && !recusou;
}

/** Situação deste aparelho, para `deveOferecer`. */
export async function situacaoDaDigital() {
  return {
    disponivel: await digitalDisponivel(),
    ligadaAqui: digitalLigadaAqui(),
    recusou: ler(CHAVE_RECUSOU) === "1",
  };
}

/** "Agora não": não pergunta de novo neste aparelho (dá para ligar depois em Conta). */
export function recusarDigital() {
  gravar(CHAVE_RECUSOU, "1");
}

/*
 * Pedido preparado antes do toque.
 * O iPhone (Safari) só deixa pedir o Face ID ou a digital logo depois de um toque na tela. Se o app
 * espera o servidor responder entre o toque e o pedido, o Safari pode recusar. Por isso o Ponto
 * busca o desafio do servidor antes (quando a tela aparece) e, no toque, pede a digital na hora.
 * Se o desafio preparado estiver velho, cai no jeito normal do Supabase (busca e pede em seguida).
 */

/** Por quanto tempo um desafio preparado é usado (o servidor pode recusar desafios velhos). */
export const VALIDADE_PREPARO_MS = 120_000;

/**
 * @typedef {{ challenge_id: string, options: any }} Desafio
 * @typedef {{ desafio: Desafio, em: number }} Preparo
 */

/** @type {Preparo | null} */
let preparoEntrada = null;
/** @type {Preparo | null} */
let preparoLigar = null;

/**
 * O desafio preparado ainda serve?
 * @param {Preparo | null} preparo
 * @param {number} agora
 * @returns {preparo is Preparo}
 */
export function preparoValido(preparo, agora) {
  return Boolean(preparo && agora - preparo.em >= 0 && agora - preparo.em < VALIDADE_PREPARO_MS);
}

/** Acesso às passkeys do Supabase (a API ainda é experimental, sem tipos estáveis). */
const passkey = () => /** @type {any} */ (db().auth).passkey;

/** Busca no servidor, sem pedir nada ainda, o desafio para entrar com a digital. Falha em silêncio. */
export async function prepararEntradaComDigital() {
  try {
    const { data, error } = await passkey().startAuthentication();
    preparoEntrada = !error && data?.challenge_id && data?.options ? { desafio: data, em: Date.now() } : null;
  } catch {
    preparoEntrada = null; // sem internet: o toque usa o jeito normal
  }
}

/** Busca o desafio para ligar a digital (precisa já estar logado). Falha em silêncio. */
export async function prepararLigarDigital() {
  try {
    const { data, error } = await passkey().startRegistration();
    preparoLigar = !error && data?.challenge_id && data?.options ? { desafio: data, em: Date.now() } : null;
  } catch {
    preparoLigar = null;
  }
}

/** Entra com a digital. O celular mostra as contas guardadas e pede a digital. */
export async function entrarComDigital() {
  const preparo = preparoEntrada;
  preparoEntrada = null; // cada desafio vale uma vez
  try {
    if (preparoValido(preparo, Date.now())) {
      // Nada de esperar antes daqui: o pedido sai no mesmo toque (ver o comentário acima).
      const credencial = await navigator.credentials.get({
        publicKey: opcoesDeEntrada(preparo.desafio.options),
      });
      if (!credencial) throw new Error("WebAuthn ceremony failed");
      const { error } = await passkey().verifyAuthentication({
        challengeId: preparo.desafio.challenge_id,
        credential: credencialEmJson(/** @type {PublicKeyCredential} */ (credencial)),
      });
      if (error) throw error;
    } else {
      const { error } = await db().auth.signInWithPasskey();
      if (error) throw error;
    }
  } catch (erro) {
    prepararEntradaComDigital(); // deixa o próximo toque pronto
    throw erro;
  }
  gravar(CHAVE_LIGADA, "1");
}

/** Liga a digital para quem já está logado: o celular pede a digital e guarda a chave. */
export async function ligarDigital() {
  const preparo = preparoLigar;
  preparoLigar = null;
  /** @type {unknown} */
  let erro;
  try {
    if (preparoValido(preparo, Date.now())) {
      const credencial = await navigator.credentials.create({
        publicKey: opcoesDeCadastro(preparo.desafio.options),
      });
      if (!credencial) throw new Error("WebAuthn ceremony failed");
      const { error } = await passkey().verifyRegistration({
        challengeId: preparo.desafio.challenge_id,
        credential: credencialEmJson(/** @type {PublicKeyCredential} */ (credencial)),
      });
      erro = error;
    } else {
      const { error } = await db().auth.registerPasskey();
      erro = error;
    }
  } catch (x) {
    erro = x;
  }
  // Este celular já estava cadastrado: para a pessoa, a digital está ligada do mesmo jeito.
  const codigo = codigoDoErro(erro);
  if (erro && codigo !== "webauthn_credential_exists" && codigo !== "InvalidStateError") {
    prepararLigarDigital();
    throw erro;
  }
  gravar(CHAVE_LIGADA, "1");
  gravar(CHAVE_RECUSOU, null);
}

/**
 * Texto em base64url (o formato que o servidor usa) para bytes.
 * @param {string} texto
 * @returns {ArrayBuffer}
 */
export function base64urlParaBytes(texto) {
  const base64 = texto.replace(/-/g, "+").replace(/_/g, "/");
  const completo = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binario = atob(completo);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes.buffer;
}

/**
 * Bytes para texto em base64url, sem "=" no fim.
 * @param {ArrayBuffer | ArrayBufferView} bytes
 */
export function bytesParaBase64url(bytes) {
  const lista =
    bytes instanceof ArrayBuffer
      ? new Uint8Array(bytes)
      : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let binario = "";
  for (const b of lista) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * @param {any[] | undefined} lista
 * @returns {any[] | undefined}
 */
function credenciaisComBytes(lista) {
  return lista?.map((c) => ({ ...c, id: base64urlParaBytes(c.id), type: c.type || "public-key" }));
}

/**
 * Opções do servidor (JSON) para o pedido de entrada do navegador.
 * @param {any} json
 * @returns {PublicKeyCredentialRequestOptions}
 */
export function opcoesDeEntrada(json) {
  const PKC = /** @type {any} */ (globalThis).PublicKeyCredential;
  if (typeof PKC?.parseRequestOptionsFromJSON === "function") return PKC.parseRequestOptionsFromJSON(json);
  const opcoes = { ...json, challenge: base64urlParaBytes(json.challenge) };
  if (json.allowCredentials?.length) opcoes.allowCredentials = credenciaisComBytes(json.allowCredentials);
  else delete opcoes.allowCredentials;
  return opcoes;
}

/**
 * Opções do servidor (JSON) para o pedido de cadastro do navegador.
 * @param {any} json
 * @returns {PublicKeyCredentialCreationOptions}
 */
export function opcoesDeCadastro(json) {
  const PKC = /** @type {any} */ (globalThis).PublicKeyCredential;
  if (typeof PKC?.parseCreationOptionsFromJSON === "function") return PKC.parseCreationOptionsFromJSON(json);
  const opcoes = {
    ...json,
    challenge: base64urlParaBytes(json.challenge),
    user: { ...json.user, id: base64urlParaBytes(json.user.id) },
  };
  if (json.excludeCredentials?.length)
    opcoes.excludeCredentials = credenciaisComBytes(json.excludeCredentials);
  else delete opcoes.excludeCredentials;
  return opcoes;
}

/**
 * Resposta do celular (entrada ou cadastro) no formato JSON que o servidor confere.
 * @param {PublicKeyCredential} credencial
 */
export function credencialEmJson(credencial) {
  const c = /** @type {any} */ (credencial);
  if (typeof c.toJSON === "function") return c.toJSON();
  const r = c.response;
  /** @type {Record<string, string | undefined>} */
  const resposta = { clientDataJSON: bytesParaBase64url(r.clientDataJSON) };
  if (r.attestationObject) resposta.attestationObject = bytesParaBase64url(r.attestationObject);
  if (r.authenticatorData) resposta.authenticatorData = bytesParaBase64url(r.authenticatorData);
  if (r.signature) resposta.signature = bytesParaBase64url(r.signature);
  if (r.userHandle) resposta.userHandle = bytesParaBase64url(r.userHandle);
  return {
    id: c.id,
    rawId: c.id,
    response: resposta,
    type: c.type,
    clientExtensionResults: c.getClientExtensionResults?.() ?? {},
    authenticatorAttachment: c.authenticatorAttachment ?? undefined,
  };
}

/** @param {string} texto */
export const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

/**
 * Como o celular chama o desbloqueio: no iPhone e no iPad é o Face ID (ou o Touch ID).
 * @param {string} [agente] navigator.userAgent
 * @param {number} [toques] navigator.maxTouchPoints
 */
export function nomeDaDigital(
  agente = globalThis.navigator?.userAgent ?? "",
  toques = globalThis.navigator?.maxTouchPoints ?? 0,
) {
  const apple = /iphone|ipad|ipod/i.test(agente) || (agente.includes("Macintosh") && toques > 1);
  return apple ? "o Face ID" : "a digital";
}

/**
 * Aparelhos com a digital ligada nesta conta.
 * @returns {Promise<{ id: string, friendly_name?: string, created_at: string, last_used_at?: string }[]>}
 */
export async function listarDigitais() {
  const { data, error } = await db().auth.passkey.list();
  if (error) throw error;
  return /** @type {any} */ (data) ?? [];
}

/**
 * Tira a digital de um aparelho. Quem estiver nele volta a entrar com a senha.
 * @param {string} id
 * @param {boolean} ehEsteAparelho
 */
export async function removerDigital(id, ehEsteAparelho) {
  const { error } = await db().auth.passkey.delete({ passkeyId: id });
  if (error) throw error;
  if (ehEsteAparelho) gravar(CHAVE_LIGADA, null);
}

/** Esquece a marca deste aparelho (por exemplo, quando a digital dele não vale mais no servidor). */
export function esquecerDigitalAqui() {
  gravar(CHAVE_LIGADA, null);
}

/**
 * Código do erro do Supabase ou do navegador.
 * @param {unknown} erro
 * @returns {string}
 */
function codigoDoErro(erro) {
  if (!erro || typeof erro !== "object") return "";
  const e = /** @type {{ code?: unknown, error_code?: unknown, name?: unknown, cause?: unknown }} */ (erro);
  const codigo = e.code ?? e.error_code;
  if (typeof codigo === "string" && codigo) return codigo;
  if (e.cause && typeof e.cause === "object" && "name" in e.cause) return String(e.cause.name);
  return typeof e.name === "string" ? e.name : "";
}

/**
 * Erro da digital em português simples.
 * @param {unknown} erro
 * @returns {string}
 */
export function mensagemDaDigital(erro) {
  const nome = nomeDaDigital();
  const codigo = codigoDoErro(erro);
  const texto = erro && typeof erro === "object" && "message" in erro ? String(erro.message) : String(erro);
  if (codigo === "passkey_disabled" || /passkey.*(disabled|not enabled)/i.test(texto))
    return `A entrada com ${nome} ainda não foi liberada. Entre com a senha.`;
  if (
    /ERROR_CEREMONY_ABORTED|NotAllowedError|AbortError/.test(codigo) ||
    /not allowed|cancel|aborted|timed out/i.test(texto)
  )
    return "A leitura não deu certo. Tente de novo ou entre com a senha.";
  if (codigo === "webauthn_credential_not_found" || /credential.*not found/i.test(texto))
    return `Este celular não está mais ligado para entrar com ${nome}. Entre com a senha e ligue de novo em Conta.`;
  if (codigo === "webauthn_challenge_expired" || codigo === "webauthn_challenge_not_found")
    return "Demorou demais. Tente de novo.";
  if (codigo === "too_many_passkeys") return "Esta conta já tem aparelhos demais. Tire um em Conta.";
  if (codigo === "email_not_confirmed")
    return "Confirme o seu e-mail antes de entrar (veja a caixa de entrada).";
  if (codigo === "user_banned") return "Este acesso está bloqueado. Fale com o seu gerente.";
  if (/does not support WebAuthn|NotSupportedError/i.test(`${codigo} ${texto}`))
    return `Este navegador não deixa usar ${nome}. Entre com a senha.`;
  if (/Failed to fetch|NetworkError|network/i.test(texto))
    return "Sem conexão. Confira a internet e tente de novo.";
  return `Não deu para usar ${nome} agora. Entre com a senha.`;
}
