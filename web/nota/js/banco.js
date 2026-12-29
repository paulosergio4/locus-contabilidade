/**
 * Cliente do Supabase do Lócus Nota.
 * Mesmo projeto, mesmo login e mesmo esquema ("ecossistema") do Lócus Ponto: quem já
 * tem acesso ao Ponto entra no Nota com o mesmo CPF (ou e-mail) e senha.
 * Ver ecossistema/supabase/README.md.
 */
import { CONFIG, supabaseConfigurado } from "../../compartilhado/js/config.js";

/** @type {import("../../tipos").ClienteSupabase | null} */
let cliente = null;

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
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    )
  );
  return cliente;
}

/**
 * Entra com CPF e senha. Usa a mesma função do servidor do Ponto (ponto-entrar), que troca
 * o CPF pelo e-mail sem mostrar o e-mail no navegador. Ela serve a todo o Ecossistema.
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
 * Erro do banco em português simples. As funções do Nota no banco já respondem em
 * português; aqui entram as mensagens do Supabase e das restrições das tabelas.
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
  if (/contas_documento_key|duplicate key.*documento/i.test(texto) && /contas/i.test(texto))
    return "Essa empresa já está cadastrada. Peça para quem cadastrou incluir você.";
  if (/nota_clientes_conta_id_documento_key/i.test(texto)) return "Esse cliente já está cadastrado.";
  if (/schema must be one of|Invalid schema/i.test(texto))
    return "O Lócus Nota ainda não foi liberado no servidor. Fale com a Lócus.";
  if (/row-level security|permission denied/i.test(texto)) return "Você não tem permissão para isso.";
  if (/Failed to fetch|NetworkError|network/i.test(texto))
    return "Sem conexão. Confira a internet e tente de novo.";
  return texto || "Algo deu errado. Tente de novo.";
}
