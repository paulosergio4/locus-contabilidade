// =============================================================================
// Função nota-pacote-comprar
// O dono ou o gerente compra um pacote de notas do Lócus Nota. Cria (uma vez) o cliente
// da empresa no Asaas e a cobrança do pacote, e devolve o link da página de pagamento
// do Asaas (Pix, boleto ou cartão).
//
// Entrada (POST, JSON, com o login do app no Authorization): { conta_id, notas: 10 | 50 }
// Saída:   { link }   ·   Erro: { erro } em português
//
// Quem pode comprar e o preço vêm do banco (ecossistema.nota_pedir_pacote), nunca do app.
// Dois toques antes de pagar devolvem a mesma cobrança.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   ASAAS_CHAVE     chave de API do Asaas (começa com $aact_). Só aqui, nunca no app nem no GitHub.
//   ASAAS_AMBIENTE  "sandbox" (padrão, sem dinheiro de verdade) ou "producao".
// Publicada com "Verify JWT" ligado.
// =============================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";
import { dadosDaCobranca, dadosDoCliente, urlDoAsaas } from "../_compartilhado/asaas.js";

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

const FALHOU = "Não deu para abrir o pagamento agora. Tente de novo em alguns minutos.";

async function asaas(caminho: string, metodo: string, corpo?: unknown) {
  const r = await fetch(`${urlDoAsaas(Deno.env.get("ASAAS_AMBIENTE"))}${caminho}`, {
    method: metodo,
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "locus-nota",
      access_token: Deno.env.get("ASAAS_CHAVE") ?? "",
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error("Asaas recusou", metodo, caminho, r.status, JSON.stringify(dados?.errors ?? dados));
    throw new Error(FALHOU);
  }
  return dados;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resposta({ erro: "Use POST." }, 405);
  if (!Deno.env.get("ASAAS_CHAVE"))
    return resposta({ erro: "A compra de notas ainda não foi liberada." }, 503);

  let entrada: { conta_id?: string; notas?: number };
  try {
    entrada = await req.json();
  } catch (_) {
    return resposta({ erro: "Dados inválidos." }, 400);
  }
  const contaId = String(entrada.conta_id ?? "");
  const notas = Number(entrada.notas) === 50 ? 50 : 10;

  const url = Deno.env.get("SUPABASE_URL")!;
  const opcoes = { auth: { persistSession: false, autoRefreshToken: false }, db: { schema: "ecossistema" } };
  // Como a pessoa logada: o banco confere se ela é dona ou gerente e escolhe o preço.
  const usuario = createClient(url, chave("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS"), {
    ...opcoes,
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  // Com a chave de serviço: grava o que veio do Asaas.
  const servidor = createClient(url, chave("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS"), opcoes);

  const { data: pacote, error } = await usuario.rpc("nota_pedir_pacote", {
    p_conta: contaId,
    p_notas: notas,
  });
  if (error || !pacote) return resposta({ erro: error?.message ?? FALHOU }, 400);
  if (pacote.link_pagamento) return resposta({ link: pacote.link_pagamento });

  try {
    const { data: conta } = await servidor
      .from("contas")
      .select("id, razao_social, nome_fantasia, documento, asaas_cliente_id")
      .eq("id", contaId)
      .single();
    if (!conta) throw new Error(FALHOU);

    let clienteAsaas: string = conta.asaas_cliente_id ?? "";
    if (!clienteAsaas) {
      const { data: perfil } = await servidor
        .from("perfis")
        .select("email")
        .eq("id", pacote.pedido_por)
        .maybeSingle();
      clienteAsaas = (await asaas("/customers", "POST", dadosDoCliente(conta, perfil?.email ?? ""))).id;
      await servidor
        .from("contas")
        .update({ asaas_cliente_id: clienteAsaas })
        .eq("id", contaId)
        .is("asaas_cliente_id", null);
    }

    const cobranca = await asaas(
      "/payments",
      "POST",
      dadosDaCobranca({ clienteAsaas, pacote, agora: new Date() }),
    );
    // Só grava se ninguém gravou antes (dois toques ao mesmo tempo); senão apaga a cobrança a mais.
    const { data: gravado } = await servidor
      .from("nota_pacote_pedidos")
      .update({ asaas_cobranca_id: cobranca.id, link_pagamento: cobranca.invoiceUrl })
      .eq("id", pacote.id)
      .is("asaas_cobranca_id", null)
      .select("link_pagamento")
      .maybeSingle();
    if (!gravado) {
      await asaas(`/payments/${cobranca.id}`, "DELETE").catch(() => null);
      const { data: atual } = await servidor
        .from("nota_pacote_pedidos")
        .select("link_pagamento")
        .eq("id", pacote.id)
        .single();
      if (!atual?.link_pagamento) throw new Error(FALHOU);
      return resposta({ link: atual.link_pagamento });
    }
    return resposta({ link: gravado.link_pagamento });
  } catch (e) {
    return resposta({ erro: e instanceof Error ? e.message : FALHOU }, 502);
  }
});
