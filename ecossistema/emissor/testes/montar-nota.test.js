/** Testes da montagem do pedido de emissão (js/montar-nota.js). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { codigoNacional, DadoFaltando, montarEmissao, SERIE } from "../js/montar-nota.js";

const EMPRESA = {
  documento: "11222333000181",
  razao_social: "Salão da Maria",
  regime: /** @type {const} */ ("mei"),
  municipio_ibge: "3152006",
  inscricao_municipal: null,
  servico_codigo: "06.01",
  email: null,
  telefone: null,
};
const NOTA = {
  id: "n1",
  tipo: /** @type {const} */ ("servico"),
  tomador: { nome: "Ana", documento: "123.456.789-09" },
  itens: [{ descricao: "Corte", quantidade: 2, valor_unitario_centavos: 4000 }],
  descricao: null,
  valor_centavos: 8000,
  competencia: "2026-12-14",
};

test("código nacional: item da LC 116 vira 6 números", () => {
  assert.equal(codigoNacional("06.01"), "060101");
  assert.equal(codigoNacional("17.01.02"), "170102");
  assert.equal(codigoNacional("6.1"), null);
  assert.equal(codigoNacional(null), null);
});

test("MEI: regime 2, valor em reais, tomador com CPF e descrição dos itens", () => {
  const p = /** @type {any} */ (montarEmissao(EMPRESA, NOTA));
  assert.equal(p.serie, SERIE);
  assert.deepEqual(p.emitente.regime, { opSimpNac: "2", regEspTrib: "0" });
  assert.deepEqual(p.valores, { vServ: 80 });
  assert.deepEqual(p.tomador.documento, { CPF: "12345678909" });
  assert.equal(p.servico.cTribNac, "060101");
  assert.equal(p.servico.descricao, "2x Corte");
  assert.equal(p.dCompet.toISOString(), "2026-12-14T15:00:00.000Z");
});

test("Simples: exige alíquota do ISS e percentual do Simples", () => {
  const simples = { ...EMPRESA, regime: /** @type {const} */ ("simples") };
  assert.throws(() => montarEmissao(simples, NOTA), DadoFaltando);
  assert.throws(() => montarEmissao(simples, NOTA, { aliquotaIss: 2 }), DadoFaltando);
  const p = /** @type {any} */ (montarEmissao(simples, NOTA, { aliquotaIss: 2, percentualSimples: 6 }));
  assert.equal(p.valores.aliqIss, 2);
  assert.equal(p.valores.pTotTribSN, 6);
});

test("sem documento do cliente, a nota sai sem tomador", () => {
  const p = montarEmissao(EMPRESA, { ...NOTA, tomador: { nome: "Balcão" } });
  assert.equal("tomador" in p, false);
});

test("nota de produto e dados faltando são recusados com explicação", () => {
  assert.throws(
    () => montarEmissao(EMPRESA, { ...NOTA, tipo: /** @type {any} */ ("produto") }),
    /nota de serviço/,
  );
  assert.throws(() => montarEmissao({ ...EMPRESA, servico_codigo: null }, NOTA), /código do serviço/);
});
