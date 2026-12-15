/**
 * PDF e XML das notas. O emissor grava os arquivos no bucket privado "notas" do Supabase
 * (caminho <conta>/<nota>.pdf) e guarda esse caminho em link_pdf e link_xml. Para abrir,
 * o app pede um link assinado, que vale poucos minutos; a regra do bucket só entrega o
 * link a quem é da empresa. Ver ecossistema/supabase/migrations/20261213000000_ecossistema_nota_emissor.sql.
 */
import { db } from "./banco.js";

/** Validade do link assinado, em segundos. Curta: o link é usado na hora. */
const VALIDADE = 300;

/**
 * Caminho no bucket ou endereço completo? Notas antigas podem ter um endereço pronto.
 * @param {string} caminho
 */
export function ehEnderecoPronto(caminho) {
  return /^https?:\/\//i.test(caminho);
}

/**
 * Nome do arquivo baixado: "nota-12.pdf" (ou "nota.pdf" sem número).
 * @param {string | null} numero
 * @param {"pdf" | "xml"} tipo
 */
export function nomeDoArquivo(numero, tipo) {
  return `nota${numero ? `-${String(numero).replace(/[^\w-]/g, "")}` : ""}.${tipo}`;
}

/**
 * Pede o link assinado e abre o arquivo. A janela é aberta antes da espera, senão o
 * navegador do celular bloqueia como pop-up.
 * @param {string} caminho valor de link_pdf ou link_xml
 * @param {string} nome nome do arquivo para baixar
 */
export async function abrirArquivo(caminho, nome) {
  if (ehEnderecoPronto(caminho)) {
    window.open(caminho, "_blank", "noopener");
    return;
  }
  const janela = window.open("", "_blank");
  try {
    const { data, error } = await db()
      .storage.from("notas")
      .createSignedUrl(caminho, VALIDADE, { download: nome });
    if (error || !data?.signedUrl) throw error ?? new Error("Arquivo não encontrado.");
    if (janela) janela.location.href = data.signedUrl;
    else window.location.href = data.signedUrl;
  } catch (erro) {
    janela?.close();
    throw erro;
  }
}
