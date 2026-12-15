/** Testes do cofre do certificado (AES-256-GCM). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cifrar, decifrar, gerarChave, lerChave } from "../js/cofre.js";
import { cnpjDoCertificado, titularDoCertificado } from "../js/certificado.js";

const CNPJ = "11222333000181";

test("cifra e decifra o mesmo conteúdo", () => {
  const chave = lerChave(gerarChave());
  const arquivo = Buffer.from([0, 1, 2, 250, 251, 252]);
  assert.deepEqual(decifrar(chave, cifrar(chave, arquivo, CNPJ), CNPJ), arquivo);
  assert.equal(decifrar(chave, cifrar(chave, "senha-forte", CNPJ), CNPJ).toString("utf8"), "senha-forte");
});

test("cada cifragem sai diferente (IV aleatório)", () => {
  const chave = lerChave(gerarChave());
  assert.notEqual(cifrar(chave, "x", CNPJ), cifrar(chave, "x", CNPJ));
});

test("não abre com outra chave, com outro CNPJ ou com o texto alterado", () => {
  const chave = lerChave(gerarChave());
  const cifrado = cifrar(chave, "senha", CNPJ);
  assert.throws(() => decifrar(lerChave(gerarChave()), cifrado, CNPJ));
  assert.throws(() => decifrar(chave, cifrado, "99888777000166"));
  const bytes = Buffer.from(cifrado, "base64");
  bytes[bytes.length - 1] ^= 1;
  assert.throws(() => decifrar(chave, bytes.toString("base64"), CNPJ));
});

test("chave do cofre precisa ter 32 bytes", () => {
  assert.throws(() => lerChave(undefined), /32 bytes/);
  assert.throws(() => lerChave(Buffer.alloc(16).toString("base64")), /32 bytes/);
});

test("lê CNPJ e titular do nome do certificado e-CNPJ", () => {
  assert.equal(cnpjDoCertificado("SALAO DA MARIA LTDA:11222333000181"), CNPJ);
  assert.equal(titularDoCertificado("SALAO DA MARIA LTDA:11222333000181"), "SALAO DA MARIA LTDA");
  assert.equal(cnpjDoCertificado("MARIA DA SILVA:12345678901"), null);
});

test("documento do certificado: e-CPF ou e-CNPJ", async () => {
  const { documentoDoCertificado } = await import("../js/certificado.js");
  assert.equal(documentoDoCertificado("LOCUS TECNOLOGIA LTDA:11222333000181"), CNPJ);
  assert.equal(documentoDoCertificado("PAULO SERGIO:12345678909"), "12345678909");
  assert.equal(documentoDoCertificado("SEM DOCUMENTO"), null);
});
