// Entrar com a digital e a trava ao abrir o Lócus Ponto. Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { deveOferecer, mensagemDaDigital } from "../../web/ponto/js/digital.js";
import { MINUTOS_FORA, sessaoNoEndereco, travarAoAbrir, travarAoVoltar } from "../../web/ponto/js/trava.js";

test("oferece a digital só quando o celular tem leitor, ainda não ligou e não recusou", () => {
  assert.equal(deveOferecer({ disponivel: true, ligadaAqui: false, recusou: false }), true);
  assert.equal(deveOferecer({ disponivel: false, ligadaAqui: false, recusou: false }), false);
  assert.equal(deveOferecer({ disponivel: true, ligadaAqui: true, recusou: false }), false);
  assert.equal(deveOferecer({ disponivel: true, ligadaAqui: false, recusou: true }), false);
});

test("erros da digital viram português simples", () => {
  assert.match(mensagemDaDigital({ code: "passkey_disabled", message: "x" }), /ainda não foi liberada/);
  assert.match(mensagemDaDigital({ code: "ERROR_CEREMONY_ABORTED", message: "x" }), /não foi lida/);
  assert.match(
    mensagemDaDigital({ name: "WebAuthnError", message: "x", cause: { name: "NotAllowedError" } }),
    /não foi lida/,
  );
  assert.match(
    mensagemDaDigital({ code: "webauthn_credential_not_found", message: "x" }),
    /não está mais ligada/,
  );
  assert.match(mensagemDaDigital({ code: "webauthn_challenge_expired", message: "x" }), /Demorou/);
  assert.match(mensagemDaDigital(new Error("Browser does not support WebAuthn")), /não deixa usar a digital/);
  assert.match(mensagemDaDigital(new Error("Failed to fetch")), /Sem conexão/);
  assert.match(mensagemDaDigital(new Error("???")), /Entre com a senha/);
});

test("ao abrir, sempre pede a digital ou a senha", () => {
  assert.equal(travarAoAbrir({ temSessaoNoEndereco: false, liberadoEm: null, agora: 1_000_000 }), true);
});

test("não trava quem acabou de entrar pelo link do e-mail ou pela senha nova", () => {
  assert.equal(travarAoAbrir({ temSessaoNoEndereco: true, liberadoEm: null, agora: 1_000_000 }), false);
  assert.equal(travarAoAbrir({ temSessaoNoEndereco: false, liberadoEm: 990_000, agora: 1_000_000 }), false);
  // aviso velho ou do futuro não vale
  assert.equal(travarAoAbrir({ temSessaoNoEndereco: false, liberadoEm: 900_000, agora: 1_000_000 }), true);
  assert.equal(travarAoAbrir({ temSessaoNoEndereco: false, liberadoEm: 2_000_000, agora: 1_000_000 }), true);
});

test("reconhece o acesso no endereço, mas não as telas do app", () => {
  assert.equal(sessaoNoEndereco({ hash: "#access_token=a&refresh_token=b", search: "" }), true);
  assert.equal(sessaoNoEndereco({ hash: "", search: "?code=abc" }), true);
  assert.equal(sessaoNoEndereco({ hash: "#/bater", search: "" }), false);
  assert.equal(sessaoNoEndereco({ hash: "", search: "" }), false);
});

test("trava de novo depois de um tempo fora do app", () => {
  const limite = MINUTOS_FORA * 60_000;
  assert.equal(travarAoVoltar(null, 5_000_000), false);
  assert.equal(travarAoVoltar(5_000_000, 5_000_000 + limite - 1), false);
  assert.equal(travarAoVoltar(5_000_000, 5_000_000 + limite), true);
});
