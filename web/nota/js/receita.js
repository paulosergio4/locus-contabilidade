/**
 * Dados públicos de um CNPJ (Receita Federal) pela BrasilAPI, gratuita e sem chave.
 * Usado no cadastro da empresa (a pessoa só digita o CNPJ) e no cadastro de clientes.
 * A conversão (empresaDaReceita) é pura e testada em testes/unidade/nota-receita.test.js.
 */

const ENDERECO = "https://brasilapi.com.br/api/cnpj/v1/";

/**
 * @typedef {{ razao_social: string, nome_fantasia: string, regime: "mei" | "simples" | "outro",
 *   cnae: string | null, atividade: string, cep: string | null, logradouro: string, numero: string,
 *   complemento: string, bairro: string, municipio: string, municipio_ibge: string | null, uf: string | null,
 *   email: string, telefone: string, ativa: boolean, situacao: string }} EmpresaDaReceita
 */

/** Preposições que ficam em minúsculas no nome da cidade. */
const MINUSCULAS = new Set(["de", "da", "do", "das", "dos", "e"]);

/**
 * "POMPEU" → "Pompeu"; "SAO JOAO DEL REI" → "Sao Joao del Rei" (a Receita não usa acento).
 * @param {string} texto
 */
export function nomeProprio(texto) {
  return String(texto ?? "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((p, i) => (i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}

/**
 * Converte a resposta da BrasilAPI para os campos do Lócus Nota.
 * @param {Record<string, any>} r
 * @returns {EmpresaDaReceita}
 */
export function empresaDaReceita(r) {
  const regime = r.opcao_pelo_mei ? "mei" : r.opcao_pelo_simples ? "simples" : "outro";
  const cnae = r.cnae_fiscal ? String(r.cnae_fiscal).padStart(7, "0") : null;
  const cep = String(r.cep ?? "").replace(/\D/g, "");
  const ibge = String(r.codigo_municipio_ibge ?? "").replace(/\D/g, "");
  const tipoRua = r.descricao_tipo_de_logradouro ? `${nomeProprio(r.descricao_tipo_de_logradouro)} ` : "";
  const situacao = String(r.descricao_situacao_cadastral ?? "");
  return {
    razao_social: String(r.razao_social ?? "").trim(),
    nome_fantasia: nomeProprio(r.nome_fantasia ?? ""),
    regime,
    cnae: cnae && /^\d{7}$/.test(cnae) ? cnae : null,
    atividade: String(r.cnae_fiscal_descricao ?? ""),
    cep: cep.length === 8 ? cep : null,
    logradouro: `${tipoRua}${nomeProprio(r.logradouro ?? "")}`.trim(),
    numero: String(r.numero ?? "").trim(),
    complemento: String(r.complemento ?? "").trim(),
    bairro: nomeProprio(r.bairro ?? ""),
    municipio: nomeProprio(r.municipio ?? ""),
    municipio_ibge: ibge.length === 7 ? ibge : null,
    uf: /^[A-Z]{2}$/.test(String(r.uf ?? "")) ? String(r.uf) : null,
    email: String(r.email ?? "").toLowerCase(),
    telefone: String(r.ddd_telefone_1 ?? "").replace(/\D/g, ""),
    ativa: situacao.toUpperCase() === "ATIVA",
    situacao,
  };
}

/**
 * Nome do regime em linguagem simples.
 * @param {"mei" | "simples" | "outro"} regime
 */
export function nomeDoRegime(regime) {
  return { mei: "MEI", simples: "Simples Nacional", outro: "Lucro Presumido ou Real" }[regime];
}

/**
 * Busca o CNPJ na Receita (BrasilAPI). Devolve null se não achar ou se estiver fora do ar,
 * para o app pedir os dados à mão em vez de travar o cadastro.
 * @param {string} cnpj só números
 * @param {typeof fetch} [buscar]
 * @returns {Promise<EmpresaDaReceita | null>}
 */
export async function buscarCnpj(cnpj, buscar = fetch) {
  try {
    const resposta = await buscar(`${ENDERECO}${cnpj}`, { headers: { Accept: "application/json" } });
    if (!resposta.ok) return null;
    return empresaDaReceita(await resposta.json());
  } catch (_) {
    return null;
  }
}
