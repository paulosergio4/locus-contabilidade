/**
 * Grava o PDF e o XML de cada nota no bucket privado "notas" do Supabase Storage.
 * Caminho: <conta_id>/<nota_id>.pdf e .xml. O app baixa por link assinado (temporário),
 * e a regra do bucket só deixa quem é da empresa pedir esse link.
 *
 * Usa a chave secreta do projeto só para esta gravação. Ela fica no servidor do emissor,
 * nunca no app nem no repositório.
 */

/**
 * @typedef {(caminho: string, conteudo: Buffer | string, tipo: string) => Promise<string>} GuardarArquivo
 * Devolve o caminho gravado (o que vai para link_pdf / link_xml).
 */

/**
 * @param {string} supabaseUrl
 * @param {string} chaveSecreta
 * @returns {GuardarArquivo}
 */
export function criarGuardarArquivo(supabaseUrl, chaveSecreta) {
  return async (caminho, conteudo, tipo) => {
    const resposta = await fetch(`${supabaseUrl}/storage/v1/object/notas/${caminho}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${chaveSecreta}`,
        apikey: chaveSecreta,
        "Content-Type": tipo,
        // Ao cancelar, o PDF é gerado de novo com a tarja "cancelada" e substitui o anterior.
        "x-upsert": "true",
      },
      body: typeof conteudo === "string" ? conteudo : new Uint8Array(conteudo),
    });
    if (!resposta.ok) {
      throw new Error(
        `Não consegui gravar ${caminho} no Storage (${resposta.status}): ${await resposta.text()}`,
      );
    }
    return caminho;
  };
}
