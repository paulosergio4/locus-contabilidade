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
