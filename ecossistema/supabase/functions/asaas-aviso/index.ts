// =============================================================================
// Função asaas-aviso
// Recebe os avisos (webhook) de cobrança do Asaas e põe ou tira as notas do saldo do
// Lócus Nota. Não confia no corpo do aviso: lê a cobrança de novo no Asaas antes de agir.
//
// Configurar no Asaas (Integrações → Webhooks), uma vez em cada ambiente:
//   URL:    https://<projeto>.supabase.co/functions/v1/asaas-aviso
//   Token:  o mesmo valor do segredo ASAAS_TOKEN_AVISO (32 a 255 letras e números, sem espaço)
//   Eventos de cobrança: PAYMENT_CONFIRMED, PAYMENT_RECEIVED, PAYMENT_OVERDUE,
//                        PAYMENT_DELETED, PAYMENT_REFUNDED, PAYMENT_CHARGEBACK_REQUESTED
//
// Segredos: ASAAS_CHAVE, ASAAS_AMBIENTE (ver nota-pacote-comprar) e ASAAS_TOKEN_AVISO.
// Publicada com "Verify JWT" DESLIGADO (quem chama é o Asaas); a proteção é o token.
// Responde 200 quando já tratou (ou quando o aviso não é de pacote), para o Asaas não
// repetir nem pausar a fila; 401 sem token certo; 500 só em falha que vale repetir.
// =============================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  acaoDoAviso,
  centavos,
  pacoteDaReferencia,
  tokenConfere,
  urlDoAsaas,
} from "../_compartilhado/asaas.js";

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

async function asaas(caminho: string, metodo = "GET") {
  const r = await fetch(`${urlDoAsaas(Deno.env.get("ASAAS_AMBIENTE"))}${caminho}`, {
    method: metodo,
    headers: { "User-Agent": "locus-nota", access_token: Deno.env.get("ASAAS_CHAVE") ?? "" },
  });
  if (!r.ok) throw new Error(`Asaas ${metodo} ${caminho}: ${r.status}`);
  return await r.json();
}

const ok = () => new Response("ok", { status: 200 });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Use POST.", { status: 405 });
  if (!tokenConfere(req.headers.get("asaas-access-token"), Deno.env.get("ASAAS_TOKEN_AVISO"))) {
    return new Response("Token inválido.", { status: 401 });
  }

  let aviso: { event?: string; payment?: { id?: string } };
  try {
    aviso = await req.json();
  } catch (_) {
    return ok(); // corpo estranho: não adianta o Asaas repetir
  }
  const evento = String(aviso.event ?? "");
  const cobrancaId = String(aviso.payment?.id ?? "");
  if (!evento.startsWith("PAYMENT_") || !cobrancaId) return ok();

  const banco = createClient(
    Deno.env.get("SUPABASE_URL")!,
    chave("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS"),
    {
      auth: { persistSession: false, autoRefreshToken: false },
      db: { schema: "ecossistema" },
    },
  );

  try {
    // Só cobranças de pacote nossas (outras cobranças da conta Asaas passam direto).
    const { data: pacote } = await banco
      .from("nota_pacote_pedidos")
      .select("id, situacao")
      .eq("asaas_cobranca_id", cobrancaId)
      .maybeSingle();
    if (!pacote) return ok();

    // Apagada não dá para ler de novo; as outras, sim (e assim o aviso não precisa ser confiável).
    const cobranca = evento === "PAYMENT_DELETED" ? null : await asaas(`/payments/${cobrancaId}`);
    if (cobranca && pacoteDaReferencia(cobranca.externalReference) !== pacote.id) {
      console.error("Cobrança não bate com o pacote", cobrancaId);
      return ok();
    }

    switch (acaoDoAviso(evento, cobranca?.status)) {
      case "pago": {
        const { error } = await banco.rpc("nota_pacote_pago", {
          p_cobranca: cobrancaId,
          p_valor_centavos: centavos(cobranca.value),
        });
        // Pago a menos não põe notas e não adianta repetir: fica no registro para a Lócus ver.
        if (error && /menor que o do pacote/.test(error.message))
          console.error("Pago a menos", cobrancaId, error.message);
        else if (error) throw error;
        break;
      }
      case "vencido":
        // Vencida sem pagar: apaga no Asaas (não dá para pagar atrasado) e libera um pedido novo.
        if (pacote.situacao === "aguardando") {
          await asaas(`/payments/${cobrancaId}`, "DELETE");
          const { error } = await banco.rpc("nota_pacote_cancelado", { p_cobranca: cobrancaId });
          if (error) throw error;
        }
        break;
      case "apagado":
        if (pacote.situacao === "aguardando") {
          const { error } = await banco.rpc("nota_pacote_cancelado", { p_cobranca: cobrancaId });
          if (error) throw error;
        }
        break;
      case "devolvido": {
        const { error } = await banco.rpc("nota_pacote_cancelado", { p_cobranca: cobrancaId });
        if (error) throw error;
        break;
      }
      default:
        break;
    }
    return ok();
  } catch (e) {
    console.error("asaas-aviso falhou", evento, cobrancaId, e instanceof Error ? e.message : e);
    return new Response("Tente de novo.", { status: 500 });
  }
});
