// Passo a passo para instalar o Lócus Ponto conforme o aparelho. Rode com: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { ehCelular, qualAparelho } from "../../web/ponto/js/instalar.js";

const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

test("Safari no iPhone e no iPad", () => {
  assert.equal(qualAparelho(`${IOS} Version/18.5 Mobile/15E148 Safari/604.1`, 5), "iphone-safari");
  const ipad =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
  assert.equal(qualAparelho(ipad, 5), "iphone-safari");
});

test("Chrome, Edge e Firefox no iPhone", () => {
  assert.equal(qualAparelho(`${IOS} CriOS/131.0 Mobile/15E148 Safari/604.1`, 5), "iphone-outro");
  assert.equal(qualAparelho(`${IOS} FxiOS/133.0 Mobile/15E148 Safari/605.1.15`, 5), "iphone-outro");
  assert.equal(
    qualAparelho(`${IOS} EdgiOS/131.0 Version/18.0 Mobile/15E148 Safari/604.1`, 5),
    "iphone-outro",
  );
});

test("navegador de dentro de outro app no iPhone não instala", () => {
  assert.equal(qualAparelho(`${IOS} Mobile/15E148 Instagram 360.0.0`, 5), "iphone-app");
  assert.equal(qualAparelho(`${IOS} Mobile/15E148 [FBAN/FBIOS;FBAV/490.0]`, 5), "iphone-app");
  assert.equal(qualAparelho(`${IOS} Mobile/15E148`, 5), "iphone-app"); // sem "Safari/"
});

test("Android e computador", () => {
  const android =
    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36";
  assert.equal(qualAparelho(android, 5), "outro");
  const mac =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15";
  assert.equal(qualAparelho(mac, 0), "outro");
});

test("Instalar no celular: só em celular e tablet", () => {
  const android =
    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36";
  const iphone = `${IOS} Version/18.5 Mobile/15E148 Safari/604.1`;
  const windows =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36";
  const mac =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15";
  assert.equal(ehCelular(android, 5), true);
  assert.equal(ehCelular(iphone, 5), true);
  assert.equal(ehCelular(windows, 0), false);
  assert.equal(ehCelular(mac, 0), false);
});
