/** Testes do nome e do tipo de caminho dos arquivos da nota (web/nota/js/arquivos.js). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ehEnderecoPronto, nomeDoArquivo } from "../../web/nota/js/arquivos.js";

test("nome do arquivo baixado leva o número da nota", () => {
  assert.equal(nomeDoArquivo("12", "pdf"), "nota-12.pdf");
  assert.equal(nomeDoArquivo(null, "xml"), "nota.xml");
  assert.equal(nomeDoArquivo("1/2", "pdf"), "nota-12.pdf");
});

test("caminho no bucket x endereço pronto", () => {
  assert.equal(ehEnderecoPronto("conta/nota.pdf"), false);
  assert.equal(ehEnderecoPronto("https://exemplo.test/nota.pdf"), true);
});
