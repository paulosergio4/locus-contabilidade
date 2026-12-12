// Sugestão do código do serviço pela atividade (web/nota/js/servicos.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { cnaeBR, sugerirServico } from "../../web/nota/js/servicos.js";

test("atividades comuns de MEI têm código sugerido", () => {
  assert.equal(sugerirServico("9602501")?.codigo, "06.01");
  assert.equal(sugerirServico("9602-5/02")?.codigo, "06.02");
  assert.equal(sugerirServico("6201501")?.codigo, "01.01");
});

test("atividade fora da tabela fica sem sugestão", () => {
  assert.equal(sugerirServico("4711302"), null);
  assert.equal(sugerirServico(null), null);
});

test("CNAE com pontuação", () => {
  assert.equal(cnaeBR("9602501"), "9602-5/01");
});
