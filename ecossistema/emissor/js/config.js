/**
 * Configuração do emissor, lida das variáveis de ambiente (nunca do código).
 * Modelo com todas as variáveis: ecossistema/emissor/.env.exemplo
 */
import { Ambiente } from "open-nfse";

/**
 * Lê uma variável obrigatória.
 * @param {string} nome
 * @returns {string}
 */
function obrigatoria(nome) {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Falta a variável de ambiente ${nome} (veja .env.exemplo).`);
  return valor;
}

/**
 * @typedef {object} Config
 * @property {string} bancoUrl conexão Postgres do usuário locus_emissor
 * @property {string} supabaseUrl https://<projeto>.supabase.co
 * @property {string} supabaseChaveSecreta chave secreta, só para gravar PDF e XML no Storage
 * @property {string} chaveCofre base64 de 32 bytes
 * @property {import("open-nfse").Ambiente} ambiente
 * @property {"nt004" | "nt009"} layout
 * @property {number} intervaloSegundos
 */

/** @returns {Config} */
export function lerConfig() {
  const producao = process.env.NFSE_AMBIENTE === "producao";
  const layout = process.env.NFSE_LAYOUT === "nt004" ? "nt004" : "nt009";
  // A produção restrita só aceita o leiaute 1.02 (nt009).
  if (!producao && layout !== "nt009") throw new Error("Na produção restrita use NFSE_LAYOUT=nt009.");
  return {
    bancoUrl: obrigatoria("BANCO_URL"),
    supabaseUrl: obrigatoria("SUPABASE_URL").replace(/\/$/, ""),
    supabaseChaveSecreta: obrigatoria("SUPABASE_CHAVE_SECRETA"),
    chaveCofre: obrigatoria("LOCUS_COFRE_CHAVE"),
    ambiente: producao ? Ambiente.Producao : Ambiente.ProducaoRestrita,
    layout,
    intervaloSegundos: Math.max(10, Number(process.env.INTERVALO_SEGUNDOS) || 30),
  };
}
