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
 * @returns {Promise<boolean>}
 */
export async function digitalDisponivel() {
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

/** Entra com a digital. O celular mostra as contas guardadas e pede a digital. */
export async function entrarComDigital() {
  const { error } = await db().auth.signInWithPasskey();
  if (error) throw error;
  gravar(CHAVE_LIGADA, "1");
}

/** Liga a digital para quem já está logado: o celular pede a digital e guarda a chave. */
export async function ligarDigital() {
  const { error } = await db().auth.registerPasskey();
  // Este celular já estava cadastrado: para a pessoa, a digital está ligada do mesmo jeito.
  if (error && codigoDoErro(error) !== "webauthn_credential_exists") throw error;
  gravar(CHAVE_LIGADA, "1");
  gravar(CHAVE_RECUSOU, null);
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
  const codigo = codigoDoErro(erro);
  const texto = erro && typeof erro === "object" && "message" in erro ? String(erro.message) : String(erro);
  if (codigo === "passkey_disabled" || /passkey.*(disabled|not enabled)/i.test(texto))
    return "A entrada com a digital ainda não foi liberada. Entre com a senha.";
  if (
    /ERROR_CEREMONY_ABORTED|NotAllowedError|AbortError/.test(codigo) ||
    /not allowed|cancel|aborted|timed out/i.test(texto)
  )
    return "A digital não foi lida. Tente de novo ou entre com a senha.";
  if (codigo === "webauthn_credential_not_found" || /credential.*not found/i.test(texto))
    return "Esta digital não está mais ligada. Entre com a senha e ligue de novo em Conta.";
  if (codigo === "webauthn_challenge_expired" || codigo === "webauthn_challenge_not_found")
    return "Demorou demais. Tente de novo.";
  if (codigo === "too_many_passkeys") return "Esta conta já tem aparelhos demais. Tire um em Conta.";
  if (codigo === "email_not_confirmed")
    return "Confirme o seu e-mail antes de entrar (veja a caixa de entrada).";
  if (codigo === "user_banned") return "Este acesso está bloqueado. Fale com o seu gerente.";
  if (/does not support WebAuthn|NotSupportedError/i.test(`${codigo} ${texto}`))
    return "Este navegador não deixa usar a digital. Entre com a senha.";
  if (/Failed to fetch|NetworkError|network/i.test(texto))
    return "Sem conexão. Confira a internet e tente de novo.";
  return "Não deu para usar a digital agora. Entre com a senha.";
}
