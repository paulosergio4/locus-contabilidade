// Contas do Lócus Nota (web/nota/js/calculo.js). Valores conferidos à mão.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fraseDaNota,
  inicioDoMes,
  PACOTES,
  linkWhatsApp,
  mensagemDaNota,
  nivelDoSaldo,
  pacoteSugerido,
  notasEmTexto,
  pedidoDeNovo,
  resumo,
  textoComprar,
  totalDosItens,
  usoDoLimiteMei,
} from "../../web/nota/js/calculo.js";

test("pacotes à venda (iguais ao banco)", () => {
  assert.deepEqual(PACOTES[10], { tipo: "10", notas: 10, valor_centavos: 2990 });
  assert.deepEqual(PACOTES[50], { tipo: "50", notas: 50, valor_centavos: 7990 });
  assert.equal(textoComprar("10").replace(/\s/g, " "), "Comprar 10 notas por R$ 29,90");
  assert.equal(textoComprar("50").replace(/\s/g, " "), "Comprar 50 notas por R$ 79,90");
  assert.equal(pacoteSugerido("mei"), "10");
  assert.equal(pacoteSugerido("empresa"), "50");
});

test("saldo de notas em palavras e avisos", () => {
  assert.equal(notasEmTexto(0), "Nenhuma nota");
  assert.equal(notasEmTexto(-2), "Nenhuma nota");
  assert.equal(notasEmTexto(1), "1 nota");
  assert.equal(notasEmTexto(7), "7 notas");
  assert.equal(nivelDoSaldo(-1), "acabou");
  assert.equal(nivelDoSaldo(0), "acabou");
  assert.equal(nivelDoSaldo(1), "ultima");
  assert.equal(nivelDoSaldo(3), "pouco");
  assert.equal(nivelDoSaldo(4), "ok");
});

test("total da nota: quantidade × valor, arredondado em centavos", () => {
  // 3 × R$ 29,90 = R$ 89,70; 1,5 × R$ 10,01 = R$ 15,015 → R$ 15,02
  assert.equal(totalDosItens([{ descricao: "Shampoo", quantidade: 3, valor_unitario_centavos: 2990 }]), 8970);
  assert.equal(
    totalDosItens([{ descricao: "Queijo", quantidade: 1.5, valor_unitario_centavos: 1001 }]),
    1502,
  );
});

test("resumo do mês: recusada não conta; cancelada conta na quantidade mas não no faturado", () => {
  const r = resumo([
    { situacao: "autorizada", valor_centavos: 10000, pedida_em: "" },
    { situacao: "na_fila", valor_centavos: 5000, pedida_em: "" },
    { situacao: "recusada", valor_centavos: 99999, pedida_em: "" },
    { situacao: "cancelada", valor_centavos: 7000, pedida_em: "" },
  ]);
  assert.deepEqual(r, { quantidade: 3, faturado: 15000 });
});

test("limite do MEI: R$ 81 mil no ano, aviso a partir de 80%", () => {
  assert.deepEqual(usoDoLimiteMei(4_050_000), { percentual: 50, falta: 4_050_000, nivel: "ok" });
  assert.deepEqual(usoDoLimiteMei(6_480_000), { percentual: 80, falta: 1_620_000, nivel: "perto" });
  assert.equal(usoDoLimiteMei(8_100_001).nivel, "passou");
  assert.equal(usoDoLimiteMei(8_100_001).falta, 0);
});

test("início do mês no horário de Brasília", () => {
  // 1º de dezembro, 01:00 em Brasília = 04:00 UTC: ainda é dezembro.
  assert.equal(inicioDoMes(new Date("2026-12-01T04:00:00Z")), "2026-12-01T03:00:00.000Z");
  // 1º de dezembro, 02:00 UTC = 30 de novembro, 23:00 em Brasília: ainda é novembro.
  assert.equal(inicioDoMes(new Date("2026-12-01T02:00:00Z")), "2026-11-01T03:00:00.000Z");
});

test("frase da nota em linguagem simples", () => {
  const itens = [{ descricao: "Corte de cabelo", quantidade: 1, valor_unitario_centavos: 5000 }];
  assert.equal(
    fraseDaNota({ tipo: "servico", tomador: { nome: "Joana" }, itens }),
    "Nota de serviço para Joana, de R$ 50,00, por Corte de cabelo.",
  );
  assert.equal(
    fraseDaNota({
      tipo: "produto",
      tomador: {},
      itens: [{ ...itens[0], descricao: "Shampoo", quantidade: 2 }],
    }),
    "Nota de produto para cliente sem CPF, de R$ 100,00, pela venda de 2x Shampoo.",
  );
});

test("emitir de novo copia cliente e itens sem mexer na nota antiga", () => {
  const antiga = {
    id: "n1",
    tipo: /** @type {const} */ ("servico"),
    cliente_id: "c1",
    tomador: { nome: "Joana" },
    itens: [{ descricao: "Corte", quantidade: 1, valor_unitario_centavos: 5000 }],
    descricao: null,
  };
  const nova = pedidoDeNovo(antiga);
  nova.itens[0].valor_unitario_centavos = 1;
  assert.equal(antiga.itens[0].valor_unitario_centavos, 5000);
  assert.equal(nova.refeita_de, "n1");
  assert.equal(nova.cliente_id, "c1");
});

test("mensagem e link do WhatsApp", () => {
  const texto = mensagemDaNota({ numero: "12", valor_centavos: 15000, chave: "3152006" }, "Salão da Mari");
  assert.equal(
    texto,
    "Olá! Segue a nota fiscal nº 12 de R$ 150,00, emitida por Salão da Mari.\n" +
      "Confira no site do governo: https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=3152006",
  );
  assert.equal(
    mensagemDaNota({ numero: null, valor_centavos: 100, chave: null }, "X"),
    "Olá! Segue a nota fiscal de R$ 1,00, emitida por X.",
  );
  assert.equal(linkWhatsApp("oi", "(37) 99999-0000"), "https://wa.me/5537999990000?text=oi");
  assert.equal(linkWhatsApp("oi", null), "https://wa.me/?text=oi");
});
