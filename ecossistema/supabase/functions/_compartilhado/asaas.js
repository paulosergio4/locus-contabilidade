// =============================================================================
// Regras da cobrança dos pacotes do Lócus Nota no Asaas, sem rede nem banco.
// Usado pelas funções nota-pacote-comprar e asaas-aviso (Deno) e testado em
// testes/unidade/nota-asaas.test.js (Node). A documentação do Asaas está em
// https://docs.asaas.com (cobranças, clientes e webhooks).
// =============================================================================

/** Endereço da API v3 do Asaas. Começa no sandbox: produção só com ASAAS_AMBIENTE=producao. */
export const URLS_ASAAS = Object.freeze({
  sandbox: "https://api-sandbox.asaas.com/v3",
  producao: "https://api.asaas.com/v3",
});

/**
 * @param {string | undefined | null} ambiente valor de ASAAS_AMBIENTE
 * @returns {string}
 */
export function urlDoAsaas(ambiente) {
  return ambiente === "producao" ? URLS_ASAAS.producao : URLS_ASAAS.sandbox;
}

/** Dias para pagar a cobrança do pacote. Depois disso ela é apagada e o cliente pede outra. */
export const DIAS_PARA_PAGAR = 3;

/**
 * Dia AAAA-MM-DD em Brasília, somando dias.
 * @param {Date} agora
 * @param {number} dias
 */
export function diaMais(agora, dias) {
  const dia = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(agora);
  const [a, m, d] = dia.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/**
 * Cliente no Asaas a partir da conta da empresa.
 * @param {{ id: string, razao_social: string, nome_fantasia?: string | null, documento: string }} conta
 * @param {string} email e-mail de quem comprou
 */
export function dadosDoCliente(conta, email) {
  return {
    name: conta.razao_social,
    cpfCnpj: conta.documento,
    ...(email ? { email } : {}),
    externalReference: `conta:${conta.id}`,
    // A nota da Lócus e os avisos de cobrança saem pelo app, não pelo e-mail do Asaas.
    notificationDisabled: true,
  };
}

/**
 * Cobrança de um pacote. O cliente escolhe Pix, boleto ou cartão na página do Asaas
 * (billingType UNDEFINED). O id do pacote vai em externalReference, para conferir no aviso.
 * @param {{ clienteAsaas: string, pacote: { id: string, notas: number, valor_centavos: number }, agora: Date }} p
 */
export function dadosDaCobranca({ clienteAsaas, pacote, agora }) {
  return {
    customer: clienteAsaas,
    billingType: "UNDEFINED",
    value: pacote.valor_centavos / 100,
    dueDate: diaMais(agora, DIAS_PARA_PAGAR),
    description: `Lócus Nota: pacote de ${pacote.notas} notas (as notas não vencem)`,
    externalReference: `pacote:${pacote.id}`,
  };
}

/**
 * O que fazer com um aviso do Asaas, a partir do evento e da cobrança lida de novo no Asaas.
 *  - "pago": põe as notas no saldo (Pix e boleto quando cai; cartão quando é aprovado);
 *  - "devolvido": tira o pacote do saldo (estorno ou chargeback);
 *  - "vencido": apaga a cobrança no Asaas e cancela o pacote (o cliente pede outra);
 *  - "apagado": cancela o pacote;
 *  - "ignorar": qualquer outro evento.
 * @param {string} evento
 * @param {string | undefined} situacaoNoAsaas campo status da cobrança no Asaas
 * @returns {"pago" | "devolvido" | "vencido" | "apagado" | "ignorar"}
 */
export function acaoDoAviso(evento, situacaoNoAsaas) {
  if (evento === "PAYMENT_RECEIVED" || evento === "PAYMENT_CONFIRMED") {
    return ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(situacaoNoAsaas ?? "") ? "pago" : "ignorar";
  }
  if (evento === "PAYMENT_REFUNDED" || evento === "PAYMENT_CHARGEBACK_REQUESTED") return "devolvido";
  if (evento === "PAYMENT_OVERDUE") return situacaoNoAsaas === "OVERDUE" ? "vencido" : "ignorar";
  if (evento === "PAYMENT_DELETED") return "apagado";
  return "ignorar";
}

/**
 * Id do pacote no externalReference da cobrança ("pacote:<uuid>"), ou null.
 * @param {string | null | undefined} referencia
 */
export function pacoteDaReferencia(referencia) {
  const m = /^pacote:([0-9a-f-]{36})$/i.exec(referencia ?? "");
  return m ? m[1].toLowerCase() : null;
}

/**
 * Compara o token do aviso com o guardado sem vazar, pelo tempo, onde eles diferem.
 * @param {string | null | undefined} recebido cabeçalho asaas-access-token
 * @param {string | null | undefined} esperado ASAAS_TOKEN_AVISO
 */
export function tokenConfere(recebido, esperado) {
  if (!esperado || esperado.length < 32 || typeof recebido !== "string") return false;
  const a = new TextEncoder().encode(recebido);
  const b = new TextEncoder().encode(esperado);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diferenca |= (a[i] ?? 0) ^ b[i];
  return diferenca === 0;
}

/**
 * Valor em reais do Asaas para centavos, sem erro de arredondamento.
 * @param {number | string} valor
 */
export function centavos(valor) {
  return Math.round(Number(valor) * 100);
}
