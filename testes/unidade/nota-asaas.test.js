// Regras da cobrança dos pacotes no Asaas (ecossistema/supabase/functions/_compartilhado/asaas.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  URLS_ASAAS,
  acaoDoAviso,
  centavos,
  dadosDaCobranca,
  dadosDoCliente,
  diaMais,
  pacoteDaReferencia,
  tokenConfere,
  urlDoAsaas,
} from "../../ecossistema/supabase/functions/_compartilhado/asaas.js";

const PACOTE = { id: "0b6b7a6e-1c1e-4b51-9a57-3f0f1c2d3e4f", notas: 10, valor_centavos: 2990 };

test("começa no sandbox; produção só quando pedido", () => {
  assert.equal(urlDoAsaas(undefined), URLS_ASAAS.sandbox);
  assert.equal(urlDoAsaas("qualquer"), URLS_ASAAS.sandbox);
  assert.equal(urlDoAsaas("producao"), URLS_ASAAS.producao);
});

test("vencimento conta o dia de Brasília", () => {
  // 24/12 às 23h30 em Brasília já é 25/12 em UTC: o prazo conta a partir de 24/12.
  assert.equal(diaMais(new Date("2026-12-25T02:30:00Z"), 3), "2026-12-27");
  assert.equal(diaMais(new Date("2026-12-30T12:00:00Z"), 3), "2027-01-02");
});

test("cobrança do pacote: valor em reais, cliente escolhe a forma, referência do pacote", () => {
  const c = dadosDaCobranca({
    clienteAsaas: "cus_1",
    pacote: PACOTE,
    agora: new Date("2026-12-24T12:00:00Z"),
  });
  assert.equal(c.customer, "cus_1");
  assert.equal(c.billingType, "UNDEFINED");
  assert.equal(c.value, 29.9);
  assert.equal(c.dueDate, "2026-12-27");
  assert.equal(c.externalReference, `pacote:${PACOTE.id}`);
  assert.equal(pacoteDaReferencia(c.externalReference), PACOTE.id);
  assert.equal(pacoteDaReferencia("conta:x"), null);
  assert.equal(pacoteDaReferencia(undefined), null);
});

test("cliente do Asaas sai da conta da empresa", () => {
  const c = dadosDoCliente(
    { id: "c1", razao_social: "Mari Salão", documento: "22333444000155" },
    "mari@x.test",
  );
  assert.deepEqual(c, {
    name: "Mari Salão",
    cpfCnpj: "22333444000155",
    email: "mari@x.test",
    externalReference: "conta:c1",
    notificationDisabled: true,
  });
  assert.equal("email" in dadosDoCliente({ id: "c1", razao_social: "X", documento: "1" }, ""), false);
});

test("o que fazer com cada aviso", () => {
  assert.equal(acaoDoAviso("PAYMENT_RECEIVED", "RECEIVED"), "pago");
  assert.equal(acaoDoAviso("PAYMENT_CONFIRMED", "CONFIRMED"), "pago");
  // Aviso de pago, mas o Asaas diz outra coisa: não põe notas.
  assert.equal(acaoDoAviso("PAYMENT_RECEIVED", "PENDING"), "ignorar");
  assert.equal(acaoDoAviso("PAYMENT_REFUNDED", "REFUNDED"), "devolvido");
  assert.equal(acaoDoAviso("PAYMENT_CHARGEBACK_REQUESTED", "CHARGEBACK_REQUESTED"), "devolvido");
  assert.equal(acaoDoAviso("PAYMENT_OVERDUE", "OVERDUE"), "vencido");
  assert.equal(acaoDoAviso("PAYMENT_OVERDUE", "RECEIVED"), "ignorar");
  assert.equal(acaoDoAviso("PAYMENT_DELETED", undefined), "apagado");
  assert.equal(acaoDoAviso("PAYMENT_CREATED", "PENDING"), "ignorar");
});

test("token do aviso", () => {
  const t = "a".repeat(40);
  assert.equal(tokenConfere(t, t), true);
  assert.equal(tokenConfere("b".repeat(40), t), false);
  assert.equal(tokenConfere(t.slice(1), t), false);
  assert.equal(tokenConfere(null, t), false);
  // Sem token configurado (ou curto demais) nada passa.
  assert.equal(tokenConfere("", ""), false);
  assert.equal(tokenConfere("curto", "curto"), false);
});

test("valor do Asaas em centavos", () => {
  assert.equal(centavos(29.9), 2990);
  assert.equal(centavos("79.90"), 7990);
  assert.equal(centavos(0.1 + 0.2), 30);
});
