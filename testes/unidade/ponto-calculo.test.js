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
  diasDoMes,
  horasMinutos,
  espelhoDoMes,
  csvDaFolha,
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

test("diasDoMes e horasMinutos", () => {
  assert.equal(diasDoMes(2027, 2).length, 28);
  assert.equal(diasDoMes(2026, 12).at(-1), "2026-12-31");
  assert.equal(horasMinutos(465), "07:45");
  assert.equal(horasMinutos(-90), "-01:30");
});

test("espelhoDoMes soma horas, extras, faltas e ajustes aprovados", () => {
  // Dezembro/2026: dia 14 (seg) normal, 15 (ter) 1h extra, 16 (qua) falta, 17 (qui) esqueceu a entrada.
  /** @param {number} dia @param {string} hora @param {string} [id] */
  const b = (dia, hora, id) => ({
    id,
    marcado_em: new Date(`2026-12-${dia}T${hora}:00-03:00`).toISOString(),
  });
  const batidas = [
    b(14, "08:00"),
    b(14, "12:00"),
    b(14, "13:00"),
    b(14, "17:00"),
    b(15, "08:00"),
    b(15, "12:00"),
    b(15, "13:00"),
    b(15, "18:00"),
    b(17, "12:00"),
    b(17, "13:00"),
    b(17, "17:00"),
    b(17, "13:01", "duplicada"),
  ];
  const ajustes = [
    {
      tipo: /** @type {const} */ ("incluir"),
      horario: new Date("2026-12-17T08:00:00-03:00").toISOString(),
      marcacao_id: null,
      situacao: /** @type {const} */ ("aprovado"),
    },
    {
      tipo: /** @type {const} */ ("desconsiderar"),
      horario: null,
      marcacao_id: "duplicada",
      situacao: /** @type {const} */ ("aprovado"),
    },
    {
      tipo: /** @type {const} */ ("incluir"),
      horario: new Date("2026-12-14T07:00:00-03:00").toISOString(),
      marcacao_id: null,
      situacao: /** @type {const} */ ("recusado"),
    },
  ];
  const { dias, totais } = espelhoDoMes({
    ano: 2026,
    mes: 12,
    escala: COMERCIAL,
    batidas,
    ajustes,
    hoje: new Date("2026-12-18T09:00:00-03:00"),
  });
  /** @param {string} d */
  const dia = (d) => dias.find((x) => x.dia === `2026-12-${d}`);
  assert.equal(dia("14")?.saldo, 0);
  assert.equal(dia("15")?.saldo, 60);
  assert.equal(dia("16")?.falta, true);
  assert.equal(dia("17")?.trabalhado, 480);
  assert.equal(dia("17")?.batidas.filter((x) => x.ajuste).length, 1);
  assert.equal(dias.at(-1)?.dia, "2026-12-18");
  assert.equal(totais.extras, 60);
  assert.ok(totais.faltas >= 1);
  const desdeDia14 = espelhoDoMes({
    ano: 2026,
    mes: 12,
    escala: COMERCIAL,
    batidas,
    ajustes,
    hoje: new Date("2026-12-18T09:00:00-03:00"),
    inicio: "2026-12-14",
  });
  assert.equal(desdeDia14.totais.faltas, 1);
});

test("csvDaFolha monta a planilha com ponto e vírgula", () => {
  const csv = csvDaFolha("2026-12", [
    {
      nome: "Fábio; Souza",
      cpf: "52998224725",
      totais: { previsto: 480, trabalhado: 540, saldo: 60, extras: 60, devidas: 0, faltas: 0 },
    },
  ]);
  const [cab, linha] = csv.split("\r\n");
  assert.ok(cab.startsWith("Competência;Funcionário"));
  assert.equal(linha, '2026-12;"Fábio; Souza";52998224725;08:00;09:00;01:00;00:00;01:00;0');
});

test("espelhoDoMes: ajuste que inclui a entrada sem tirar a batida atrasada deixa o dia sem par", () => {
  // O caso real de 14/12: bateu 08:44, pediu 08:00 e a 08:44 continuou contando.
  /** @param {string} hora @param {string} id */
  const b = (hora, id) => ({ id, marcado_em: new Date(`2026-12-14T${hora}:00-03:00`).toISOString() });
  const batidas = [b("08:44", "atrasada"), b("11:03", "a"), b("13:16", "b"), b("18:05", "c")];
  const incluir = {
    tipo: /** @type {const} */ ("incluir"),
    horario: new Date("2026-12-14T08:00:00-03:00").toISOString(),
    marcacao_id: null,
    situacao: /** @type {const} */ ("aprovado"),
  };
  const hoje = new Date("2026-12-15T13:00:00-03:00");
  const errado = espelhoDoMes({ ano: 2026, mes: 12, escala: COMERCIAL, batidas, ajustes: [incluir], hoje });
  const dia14 = errado.dias.find((d) => d.dia === "2026-12-14");
  assert.equal(dia14?.semPar, true);
  assert.equal(
    dia14?.batidas.find((x) => x.id === "atrasada")?.ajuste,
    false,
    "batida original tem id para pedir o ajuste",
  );

  // Com a 08:44 desconsiderada, os pares voltam ao lugar: 08:00–11:03 e 13:16–18:05.
  const desconsiderar = {
    tipo: /** @type {const} */ ("desconsiderar"),
    horario: null,
    marcacao_id: "atrasada",
    situacao: /** @type {const} */ ("aprovado"),
  };
  const certo = espelhoDoMes({
    ano: 2026,
    mes: 12,
    escala: COMERCIAL,
    batidas,
    ajustes: [incluir, desconsiderar],
    hoje,
  });
  const dia14certo = certo.dias.find((d) => d.dia === "2026-12-14");
  assert.equal(dia14certo?.semPar, false);
  assert.equal(dia14certo?.trabalhado, 3 * 60 + 3 + 4 * 60 + 49);
});
