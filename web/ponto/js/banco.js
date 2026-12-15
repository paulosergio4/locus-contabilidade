/**
 * Cliente do Supabase do Lócus Ponto.
 * Usa o mesmo projeto do escritório (mesma URL, mesma chave publicável e mesmo login),
 * mas lê e grava só no esquema "ecossistema". Ver ecossistema/supabase/README.md.
 */
import { CONFIG, supabaseConfigurado } from "../../compartilhado/js/config.js";

/** @type {import("../../tipos").ClienteSupabase | null} */
let cliente = null;

/**
 * Entra com CPF e senha. A troca do CPF pelo e-mail acontece na função ponto-entrar,
 * no servidor, para o e-mail de ninguém aparecer no navegador.
 * @param {string} cpf só números
 * @param {string} senha
 */
export async function entrarComCpf(cpf, senha) {
  const resposta = await fetch(`${CONFIG.supabaseUrl}/functions/v1/ponto-entrar`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: CONFIG.supabaseChave },
    body: JSON.stringify({ cpf, senha }),
  });
  /** @type {{ access_token?: string, refresh_token?: string, erro?: string }} */
  const dados = await resposta.json().catch(() => ({}));
  if (!resposta.ok || !dados.access_token || !dados.refresh_token) {
    throw new Error(dados.erro || "Invalid login credentials");
  }
  const { error } = await db().auth.setSession({
    access_token: dados.access_token,
    refresh_token: dados.refresh_token,
  });
  if (error) throw error;
}

/**
 * Cliente do Supabase apontado para o esquema "ecossistema".
 * @returns {import("../../tipos").ClienteSupabase}
 */
export function db() {
  if (cliente) return cliente;
  if (!supabaseConfigurado()) {
    throw new Error("O Supabase ainda não foi configurado (web/compartilhado/js/config.js).");
  }
  cliente = /** @type {import("../../tipos").ClienteSupabase} */ (
    /** @type {unknown} */ (
      globalThis.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseChave, {
        db: { schema: "ecossistema" },
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          // Entrar com a digital (passkeys). Ainda é recurso novo no Supabase: ver js/digital.js.
          experimental: { passkey: true },
        },
      })
    )
  );
  return cliente;
}

/**
 * Erro do banco em português simples. Começa pelas mensagens do próprio Ponto
 * (já escritas em português nas funções do banco) e cai nas mensagens gerais.
 * @param {unknown} erro
 * @returns {string}
 */
export function mensagemDeErro(erro) {
  const texto = erro && typeof erro === "object" && "message" in erro ? String(erro.message) : String(erro);
  if (/User already registered/i.test(texto)) return 'Esse e-mail já tem acesso. Use "Entrar".';
  if (/Signups not allowed/i.test(texto)) return "O cadastro ainda não está aberto. Fale com a Lócus.";
  if (/rate limit|too many requests|over_email_send_rate_limit/i.test(texto))
    return "Muitas tentativas seguidas. Espere uns minutos e tente de novo.";
  if (/only request this after/i.test(texto)) return "Espere um minuto antes de pedir de novo.";
  if (/Invalid login credentials/i.test(texto)) return "CPF/e-mail ou senha não conferem.";
  if (/Email not confirmed/i.test(texto))
    return "Confirme o seu e-mail antes de entrar (veja a caixa de entrada).";
  if (/Password should be at least/i.test(texto)) return "A senha precisa ter pelo menos 8 caracteres.";
  if (/different from the old password|same_password/i.test(texto))
    return "A senha nova precisa ser diferente da antiga.";
  if (/weak|pwned|easy to guess/i.test(texto)) return "Essa senha é fácil de adivinhar. Escolha outra.";
  if (/Auth session missing|session_not_found|reauthentication|JWT expired/i.test(texto))
    return 'O link não vale mais. Peça outro em "Esqueci minha senha".';
  if (/contas_documento_key|duplicate key.*documento/i.test(texto)) return "Essa empresa já está cadastrada.";
  if (/ponto_funcionarios_conta_id_cpf_key/i.test(texto)) return "Já existe um funcionário com esse CPF.";
  if (/schema must be one of|Invalid schema/i.test(texto))
    return "O Lócus Ponto ainda não foi liberado no servidor. Fale com a Lócus.";
  if (/row-level security|permission denied/i.test(texto)) return "Você não tem permissão para isso.";
  if (/Failed to fetch|NetworkError|network/i.test(texto))
    return "Sem conexão. Confira a internet e tente de novo.";
  return texto || "Algo deu errado. Tente de novo.";
}
