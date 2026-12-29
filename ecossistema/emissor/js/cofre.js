/**
 * Cofre do certificado A1: cifra e decifra o arquivo .pfx e a senha de cada empresa.
 * Funções puras (sem rede, sem banco), testadas em testes/cofre.test.js.
 *
 * Algoritmo: AES-256-GCM (cifra autenticada: se alguém mexer no texto cifrado, a
 * decifragem falha em vez de devolver lixo). A chave de 32 bytes fica só no servidor,
 * na variável de ambiente LOCUS_COFRE_CHAVE (base64). O banco guarda apenas o resultado
 * cifrado, então um vazamento do banco sozinho não expõe nenhum certificado.
 *
 * Formato gravado: base64( iv (12 bytes) | etiqueta (16 bytes) | dados cifrados ).
 * O CNPJ entra como "dado associado": o texto cifrado de uma empresa não decifra
 * se for copiado para a linha de outra.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITMO = "aes-256-gcm";
const TAMANHO_IV = 12;
const TAMANHO_ETIQUETA = 16;

/**
 * Lê a chave do cofre (base64 de 32 bytes) e confere o tamanho.
 * @param {string | undefined} base64
 * @returns {Buffer}
 */
export function lerChave(base64) {
  const chave = Buffer.from(String(base64 ?? ""), "base64");
  if (chave.length !== 32) {
    throw new Error(
      "LOCUS_COFRE_CHAVE precisa ser uma chave de 32 bytes em base64 (rode: npm run gerar-chave).",
    );
  }
  return chave;
}

/** Chave nova e aleatória, em base64, para LOCUS_COFRE_CHAVE. */
export function gerarChave() {
  return randomBytes(32).toString("base64");
}

/**
 * Cifra um conteúdo (arquivo ou senha).
 * @param {Buffer} chave 32 bytes
 * @param {Buffer | string} conteudo
 * @param {string} cnpj amarra o resultado à empresa
 * @returns {string} base64
 */
export function cifrar(chave, conteudo, cnpj) {
  const iv = randomBytes(TAMANHO_IV);
  const cifra = createCipheriv(ALGORITMO, chave, iv);
  cifra.setAAD(Buffer.from(cnpj, "utf8"));
  const dados = Buffer.concat([cifra.update(conteudo), cifra.final()]);
  return Buffer.concat([iv, cifra.getAuthTag(), dados]).toString("base64");
}

/**
 * Decifra o que `cifrar` produziu. Lança erro se a chave, o CNPJ ou o conteúdo não baterem.
 * @param {Buffer} chave 32 bytes
 * @param {string} base64
 * @param {string} cnpj
 * @returns {Buffer}
 */
export function decifrar(chave, base64, cnpj) {
  const tudo = Buffer.from(base64, "base64");
  if (tudo.length <= TAMANHO_IV + TAMANHO_ETIQUETA) throw new Error("Conteúdo do cofre incompleto.");
  const iv = tudo.subarray(0, TAMANHO_IV);
  const etiqueta = tudo.subarray(TAMANHO_IV, TAMANHO_IV + TAMANHO_ETIQUETA);
  const dados = tudo.subarray(TAMANHO_IV + TAMANHO_ETIQUETA);
  const decifra = createDecipheriv(ALGORITMO, chave, iv);
  decifra.setAAD(Buffer.from(cnpj, "utf8"));
  decifra.setAuthTag(etiqueta);
  return Buffer.concat([decifra.update(dados), decifra.final()]);
}
