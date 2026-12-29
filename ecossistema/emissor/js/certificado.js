/**
 * Leitura dos dados do certificado A1 da ICP-Brasil (funções puras, testadas em
 * testes/cofre.test.js).
 */

/**
 * CNPJ que aparece no certificado ICP-Brasil (no nome, depois dos dois-pontos).
 * @param {string} assunto CN do certificado, ex.: "EMPRESA LTDA:12345678000199"
 * @returns {string | null}
 */
export function cnpjDoCertificado(assunto) {
  return assunto.match(/:(\d{14})(?!\d)/)?.[1] ?? null;
}

/**
 * Nome do titular (o CN sem o CNPJ).
 * @param {string} assunto
 */
export function titularDoCertificado(assunto) {
  const cn = assunto.match(/CN=([^,]+)/)?.[1] ?? assunto;
  return cn.replace(/:\d{11,14}$/, "").trim();
}

/**
 * CPF ou CNPJ do certificado (e-CPF tem 11 números; e-CNPJ, 14).
 * @param {string} assunto
 * @returns {string | null}
 */
export function documentoDoCertificado(assunto) {
  return assunto.match(/:(\d{14}|\d{11})(?!\d)/)?.[1] ?? null;
}
