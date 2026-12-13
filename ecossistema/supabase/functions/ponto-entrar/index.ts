// =============================================================================
// Função ponto-entrar
// Deixa entrar no Lócus Ponto com CPF e senha.
//
// Entrada (POST, JSON): { cpf, senha }
// Saída:   { access_token, refresh_token }  → o app chama auth.setSession com isso
// Erro:    { erro } com a mensagem do Supabase (o app traduz)
//
// O e-mail do CPF é buscado aqui dentro, com a chave de serviço, e nunca volta
// para o navegador: quem tenta adivinhar CPFs só recebe "não conferem".
// Publicada com "Verify JWT" desligado, porque quem chama ainda não entrou.
// =============================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

// Projetos novos trazem as chaves em SUPABASE_SECRET_KEYS / SUPABASE_PUBLISHABLE_KEYS (JSON);
// os antigos, em SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY. Aceita os dois.
function chave(antiga: string, novas: string): string {
  const valor = Deno.env.get(antiga);
  if (valor) return valor;
  try {
    const lista = JSON.parse(Deno.env.get(novas) ?? "{}") as Record<string, string>;
    return lista.default ?? Object.values(lista)[0] ?? "";
  } catch (_) {
    return "";
  }
}

const NAO_CONFEREM = "Invalid login credentials";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST." }, 405);

  let entrada: { cpf?: string; senha?: string };
  try {
    entrada = await req.json();
  } catch (_) {
    return resposta({ erro: "Dados inválidos." }, 400);
  }
  const cpf = String(entrada.cpf ?? "").replace(/\D/g, "");
  const senha = String(entrada.senha ?? "");
  if (cpf.length !== 11 || !senha) return resposta({ erro: NAO_CONFEREM }, 400);

  const url = Deno.env.get("SUPABASE_URL")!;
  const opcoes = { auth: { persistSession: false, autoRefreshToken: false } };

  // 1. CPF → e-mail (só aqui dentro).
  const admin = createClient(url, chave("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS"), {
    ...opcoes,
    db: { schema: "ecossistema" },
  });
  const { data: perfil } = await admin.from("perfis").select("email").eq("cpf", cpf).maybeSingle();
  if (!perfil?.email) return resposta({ erro: NAO_CONFEREM }, 400);

  // 2. Entra com o e-mail achado e a senha digitada; o Supabase confere a senha.
  const publico = createClient(url, chave("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS"), opcoes);
  const { data, error } = await publico.auth.signInWithPassword({ email: perfil.email, password: senha });
  if (error || !data.session) return resposta({ erro: error?.message ?? NAO_CONFEREM }, 400);

  return resposta({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
});
