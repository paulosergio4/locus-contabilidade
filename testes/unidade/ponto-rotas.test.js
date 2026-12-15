// Qual tela o Lócus Ponto abre. Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { escolherTela, TELA_INICIAL } from "../../web/ponto/js/rotas.js";

const FUNCIONARIO = ["bater", "espelho", "ajustes", "conta"];
const GESTOR_QUE_BATE = ["hoje", "equipe", "bater", "espelho", "ajustes", "conta"];
const GESTOR = ["hoje", "equipe", "espelho", "ajustes", "conta"];

test("sem tela no endereço, abre em Bater ponto", () => {
  assert.equal(TELA_INICIAL, "bater");
  assert.equal(escolherTela("", FUNCIONARIO), "bater");
  assert.equal(escolherTela("", GESTOR_QUE_BATE), "bater");
});

test("gestor que não bate ponto abre na primeira aba dele", () => {
  assert.equal(escolherTela("", GESTOR), "hoje");
  assert.equal(escolherTela("bater", GESTOR), "hoje");
});

test("tela pedida que a pessoa tem continua valendo", () => {
  assert.equal(escolherTela("equipe", GESTOR_QUE_BATE), "equipe");
  assert.equal(escolherTela("conta", FUNCIONARIO), "conta");
});

test("tela que a pessoa não tem vai para Bater ponto", () => {
  assert.equal(escolherTela("equipe", FUNCIONARIO), "bater");
  assert.equal(escolherTela("nao-existe", GESTOR_QUE_BATE), "bater");
});

import { MAXIMO_DE_ABAS, montarMenu, telasDaPessoa } from "../../web/ponto/js/rotas.js";

test("funcionário: 4 abas, sem Mais", () => {
  const { abas, mais } = montarMenu(telasDaPessoa({ gestor: false, bate: true }));
  assert.deepEqual(
    abas.map(([r]) => r),
    ["bater", "espelho", "ajustes", "conta"],
  );
  assert.equal(mais.length, 0);
});

test("gestor que não bate ponto: 5 abas, sem Mais", () => {
  const { abas, mais } = montarMenu(telasDaPessoa({ gestor: true, bate: false }));
  assert.deepEqual(
    abas.map(([r]) => r),
    ["hoje", "equipe", "espelho", "ajustes", "conta"],
  );
  assert.equal(mais.length, 0);
});

test("gestor que bate ponto: Bater primeiro, no máximo 5 abas, Ajustes e Conta no Mais", () => {
  const { abas, mais } = montarMenu(telasDaPessoa({ gestor: true, bate: true }));
  assert.ok(abas.length <= MAXIMO_DE_ABAS);
  assert.deepEqual(
    abas.map(([r]) => r),
    ["bater", "hoje", "equipe", "espelho", "mais"],
  );
  assert.deepEqual(
    mais.map(([r]) => r),
    ["ajustes", "conta"],
  );
  assert.equal(
    escolherTela(
      "",
      [...abas, ...mais].map(([r]) => r),
    ),
    "bater",
  );
});
