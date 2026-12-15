// Entrar com a digital e a trava ao abrir o Lócus Ponto. Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  VALIDADE_PREPARO_MS,
  base64urlParaBytes,
  bytesParaBase64url,
  credencialEmJson,
  deveOferecer,
  mensagemDaDigital,
  nomeDaDigital,
  opcoesDeCadastro,
  opcoesDeEntrada,
  preparoValido,
} from "../../web/ponto/js/digital.js";
import { MINUTOS_FORA, sessaoNoEndereco, travarAoAbrir, travarAoVoltar } from "../../web/ponto/js/trava.js";

test("oferece a digital só quando o celular tem leitor, ainda não ligou e não recusou", () => {
  assert.equal(deveOferecer({ disponivel: true, ligadaAqui: false, recusou: false }), true);
  assert.equal(deveOferecer({ disponivel: false, ligadaAqui: false, recusou: false }), false);
  assert.equal(deveOferecer({ disponivel: true, ligadaAqui: true, recusou: false }), false);
  assert.equal(deveOferecer({ disponivel: true, ligadaAqui: false, recusou: true }), false);
});

test("erros da digital viram português simples", () => {
  assert.match(mensagemDaDigital({ code: "passkey_disabled", message: "x" }), /ainda não foi liberada/);
  assert.match(mensagemDaDigital({ code: "ERROR_CEREMONY_ABORTED", message: "x" }), /leitura não deu certo/);
  assert.match(
    mensagemDaDigital({ name: "WebAuthnError", message: "x", cause: { name: "NotAllowedError" } }),
    /leitura não deu certo/,
  );
  assert.match(
    mensagemDaDigital({ code: "webauthn_credential_not_found", message: "x" }),
    /não está mais ligado/,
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

test("o desafio preparado antes do toque vale por pouco tempo", () => {
  const preparo = { desafio: { challenge_id: "c", options: {} }, em: 1_000_000 };
  assert.equal(preparoValido(preparo, 1_000_000 + 1_000), true);
  assert.equal(preparoValido(preparo, 1_000_000 + VALIDADE_PREPARO_MS), false);
  assert.equal(preparoValido(preparo, 999_000), false); // relógio voltou
  assert.equal(preparoValido(null, 1_000_000), false);
});

test("base64url vai e volta sem perder bytes", () => {
  const bytes = new Uint8Array([0, 1, 250, 251, 252, 253, 254, 255, 62, 63]);
  const texto = bytesParaBase64url(bytes);
  assert.doesNotMatch(texto, /[+/=]/);
  assert.deepEqual(new Uint8Array(base64urlParaBytes(texto)), bytes);
  assert.deepEqual(new Uint8Array(base64urlParaBytes(bytesParaBase64url(bytes.buffer))), bytes);
});

test("opções do servidor viram o pedido do navegador (entrada e cadastro)", () => {
  const desafio = bytesParaBase64url(new Uint8Array([9, 8, 7]));
  const id = bytesParaBase64url(new Uint8Array([1, 2]));
  const entrada = /** @type {any} */ (
    opcoesDeEntrada({
      challenge: desafio,
      rpId: "contabilidadelocus.com.br",
      allowCredentials: [{ id, type: "public-key" }],
    })
  );
  assert.deepEqual(new Uint8Array(entrada.challenge), new Uint8Array([9, 8, 7]));
  assert.equal(entrada.rpId, "contabilidadelocus.com.br");
  assert.deepEqual(new Uint8Array(entrada.allowCredentials[0].id), new Uint8Array([1, 2]));
  const semLista = /** @type {any} */ (opcoesDeEntrada({ challenge: desafio, allowCredentials: [] }));
  assert.equal("allowCredentials" in semLista, false);

  const cadastro = /** @type {any} */ (
    opcoesDeCadastro({
      challenge: desafio,
      rp: { id: "contabilidadelocus.com.br", name: "Lócus" },
      user: { id, name: "a@b.c", displayName: "A" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      excludeCredentials: [{ id }],
    })
  );
  assert.deepEqual(new Uint8Array(cadastro.user.id), new Uint8Array([1, 2]));
  assert.equal(cadastro.user.name, "a@b.c");
  assert.equal(cadastro.excludeCredentials[0].type, "public-key");
});

test("resposta do celular vira o JSON que o servidor confere", () => {
  const b = (/** @type {number[]} */ ...n) => new Uint8Array(n).buffer;
  const json = credencialEmJson(
    /** @type {any} */ ({
      id: "abc",
      type: "public-key",
      authenticatorAttachment: "platform",
      getClientExtensionResults: () => ({}),
      response: { clientDataJSON: b(1), authenticatorData: b(2), signature: b(3), userHandle: b(4) },
    }),
  );
  assert.equal(json.rawId, "abc");
  assert.equal(json.response.signature, bytesParaBase64url(new Uint8Array([3])));
  assert.equal(json.response.attestationObject, undefined);
});

test("no iPhone e no iPad o desbloqueio se chama Face ID", () => {
  const iphone =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1";
  const ipad =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15";
  const android = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36";
  assert.equal(nomeDaDigital(iphone, 5), "o Face ID");
  assert.equal(nomeDaDigital(ipad, 5), "o Face ID");
  assert.equal(nomeDaDigital(ipad, 0), "a digital"); // Mac de verdade
  assert.equal(nomeDaDigital(android, 5), "a digital");
});
