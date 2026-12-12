// Testes das contas do Lócus Ponto. Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cpfMascarado,
  diaBR,
  duracao,
  horaBR,
  jornadaPrevista,
  minutosTrabalhados,
  nomeDaBatida,
  situacaoAgora,
  trabalhaNoDia,
} from "../../web/ponto/js/calculo.js";

/** @type {import("../../web/ponto/js/calculo.js").Escala} */
const COMERCIAL = {
  tipo: "semanal",
  entrada: "08:00",
  saida: "17:00",
  intervalo_minutos: 60,
  dias_semana: [1, 2, 3, 4, 5],
  inicio_ciclo: null,
};

test("horaBR e diaBR usam o horário de Brasília", () => {
  assert.equal(horaBR("2026-12-14T11:05:00Z"), "08:05");
  // 01h UTC do dia 15 ainda é dia 14 em Brasília.
  assert.equal(diaBR("2026-12-15T01:00:00Z"), "2026-12-14");
});

test("duracao escreve horas e minutos", () => {
  assert.equal(duracao(465), "7h45");
  assert.equal(duracao(480), "8h");
  assert.equal(duracao(30), "30 min");
  assert.equal(duracao(-5), "0 min");
});

test("nomeDaBatida segue a ordem do dia", () => {
  assert.equal(nomeDaBatida(0), "Entrada");
  assert.equal(nomeDaBatida(3), "Saída");
  assert.equal(nomeDaBatida(4), "Batida extra");
});

test("minutosTrabalhados soma os pares e conta o turno aberto", () => {
  const dia = [
    { marcado_em: "2026-12-14T11:00:00Z" },
    { marcado_em: "2026-12-14T15:00:00Z" },
    { marcado_em: "2026-12-14T16:00:00Z" },
    { marcado_em: "2026-12-14T20:00:00Z" },
  ];
  assert.equal(minutosTrabalhados(dia), 480);
  const aberto = [{ marcado_em: "2026-12-14T11:00:00Z" }];
  assert.equal(minutosTrabalhados(aberto, new Date("2026-12-14T12:30:00Z")), 90);
});

test("jornadaPrevista desconta o intervalo e aceita turno da noite", () => {
  assert.equal(jornadaPrevista(COMERCIAL), 480);
  assert.equal(
    jornadaPrevista({ ...COMERCIAL, entrada: "19:00", saida: "07:00", intervalo_minutos: 60 }),
    660,
  );
});

test("trabalhaNoDia na escala semanal e na 12x36", () => {
  assert.equal(trabalhaNoDia(COMERCIAL, "2026-12-14"), true); // segunda
  assert.equal(trabalhaNoDia(COMERCIAL, "2026-12-13"), false); // domingo
  const plantao = { ...COMERCIAL, tipo: /** @type {const} */ ("12x36"), inicio_ciclo: "2026-12-01" };
  assert.equal(trabalhaNoDia(plantao, "2026-12-03"), true);
  assert.equal(trabalhaNoDia(plantao, "2026-12-04"), false);
});

test("situacaoAgora mostra atraso só depois da tolerância", () => {
  /** @param {string} hora */
  const segunda = (hora) => new Date(`2026-12-14T${hora}:00-03:00`);
  assert.equal(
    situacaoAgora({ escala: COMERCIAL, batidas: [], agora: segunda("08:09") }).situacao,
    "aguardando",
  );
  const atrasado = situacaoAgora({ escala: COMERCIAL, batidas: [], agora: segunda("08:25") });
  assert.deepEqual(atrasado, { situacao: "atrasado", atrasoMinutos: 25 });
  assert.equal(
    situacaoAgora({ escala: COMERCIAL, batidas: [], agora: segunda("17:30") }).situacao,
    "ausente",
  );
  assert.equal(
    situacaoAgora({ escala: COMERCIAL, batidas: [], agora: new Date("2026-12-13T12:00:00-03:00") }).situacao,
    "folga",
  );
  const uma = [{ marcado_em: "2026-12-14T11:00:00Z" }];
  assert.equal(situacaoAgora({ escala: COMERCIAL, batidas: uma }).situacao, "trabalhando");
});

test("cpfMascarado esconde o meio", () => {
  assert.equal(cpfMascarado("12345678901"), "123.***.***-01");
  assert.equal(cpfMascarado("123"), "");
});
