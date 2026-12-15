/**
 * Monta o pedido de emissão da biblioteca open-nfse a partir da nota que o app gravou.
 * Função pura (sem rede, sem banco): testada em ecossistema/emissor/testes/montar-nota.test.js.
 *
 * O app guarda o que o cliente entende (quem, o quê, quanto). Aqui entra a parte técnica:
 * código nacional do serviço, regime no Simples, município, série e número da DPS.
 *
 * Os valores dos códigos seguem o leiaute da NFS-e nacional (Anexo I):
 *   opSimpNac: 1 = não optante, 2 = MEI, 3 = ME/EPP
 *   regApTribSN: 1 = tributos federais e municipal pelo Simples
 *   regEspTrib: 0 = nenhum
 */

/** Série da DPS usada pelo Lócus Nota (o governo pede 1 a 5 números). */
export const SERIE = "900";

/**
 * Item da lista da LC 116 (ex.: "06.01") → código de tributação nacional de 6 números
 * (item, subitem e desdobramento): "060101". Sem desdobramento próprio, usa "01".
 * @param {string | null | undefined} item
 * @returns {string | null}
 */
export function codigoNacional(item) {
  const m = String(item ?? "").match(/^(\d{2})\.(\d{2})(?:\.(\d{2}))?$/);
  if (!m) return null;
  return `${m[1]}${m[2]}${m[3] ?? "01"}`;
}

/**
 * Data de competência (AAAA-MM-DD) como meio-dia em Brasília, para não virar o dia
 * quando convertida para UTC.
 * @param {string} dia
 */
function diaDeBrasilia(dia) {
  return new Date(`${dia}T12:00:00-03:00`);
}

/**
 * Erro de dado faltando, explicado para quem vai corrigir (o cliente ou a Lócus).
 * O texto vai para motivo_recusa e o app mostra em português simples.
 */
export class DadoFaltando extends Error {
  /** @param {string} mensagem */
  constructor(mensagem) {
    super(mensagem);
    this.name = "DadoFaltando";
  }
}

/**
 * @typedef {object} EmpresaNota
 * @property {string} documento CNPJ da conta (14 números)
 * @property {string} razao_social
 * @property {"mei" | "simples" | "outro"} regime
 * @property {string | null} municipio_ibge
 * @property {string | null} inscricao_municipal
 * @property {string | null} servico_codigo
 * @property {string | null} email
 * @property {string | null} telefone
 */

/**
 * @typedef {object} NotaFila
 * @property {string} id
 * @property {"servico" | "produto"} tipo
 * @property {{ nome?: string, documento?: string, email?: string | null, telefone?: string | null }} tomador
 * @property {{ descricao: string, quantidade: number, valor_unitario_centavos: number, servico_codigo?: string | null }[]} itens
 * @property {string | null} descricao
 * @property {number} valor_centavos
 * @property {string} competencia AAAA-MM-DD
 */

/**
 * Pedido de emissão no formato de open-nfse (`cliente.emitir(...)`), sem o certificado.
 * @param {EmpresaNota} empresa
 * @param {NotaFila} nota
 * @param {{ aliquotaIss?: number, percentualSimples?: number }} [extra] para ME/EPP no Simples
 */
export function montarEmissao(empresa, nota, extra = {}) {
  if (nota.tipo !== "servico") throw new DadoFaltando("Só a nota de serviço sai pelo sistema nacional.");
  if (!/^\d{14}$/.test(empresa.documento)) throw new DadoFaltando("O CNPJ da empresa está incompleto.");
  if (!/^\d{7}$/.test(empresa.municipio_ibge ?? "")) {
    throw new DadoFaltando("Falta a cidade da empresa (código do IBGE). Confira os dados da empresa.");
  }

  const itemLc = nota.itens.find((i) => i.servico_codigo)?.servico_codigo ?? empresa.servico_codigo;
  const cTribNac = codigoNacional(itemLc);
  if (!cTribNac) throw new DadoFaltando("Falta o código do serviço. Confira os dados da empresa.");

  const descricao =
    nota.descricao?.trim() ||
    nota.itens.map((i) => (i.quantidade > 1 ? `${i.quantidade}x ${i.descricao}` : i.descricao)).join("; ");

  const mei = empresa.regime === "mei";
  const simples = empresa.regime === "simples";
  const regime = mei
    ? { opSimpNac: "2", regEspTrib: "0" }
    : simples
      ? { opSimpNac: "3", regApTribSN: "1", regEspTrib: "0" }
      : { opSimpNac: "1", regEspTrib: "0" };

  /** @type {Record<string, unknown>} */
  const valores = { vServ: nota.valor_centavos / 100 };
  if (!mei) {
    if (extra.aliquotaIss === undefined) {
      throw new DadoFaltando("Falta a alíquota do ISS da empresa. A Lócus precisa conferir.");
    }
    valores.aliqIss = extra.aliquotaIss;
    if (simples) {
      if (extra.percentualSimples === undefined) {
        throw new DadoFaltando("Falta o percentual do Simples da empresa. A Lócus precisa conferir.");
      }
      valores.pTotTribSN = extra.percentualSimples;
    } else {
      // Não optante: sem estimativa de tributos na nota (a Lócus ajusta quando tiver cliente assim).
      valores.indTotTrib = "0";
    }
  }

  const doc = String(nota.tomador?.documento ?? "").replace(/\D/g, "");
  const tomador =
    doc.length === 11 || doc.length === 14
      ? {
          documento: doc.length === 11 ? { CPF: doc } : { CNPJ: doc },
          nome: nota.tomador.nome?.trim() || "Cliente",
          ...(nota.tomador.email ? { email: nota.tomador.email } : {}),
        }
      : undefined;

  return {
    emitente: {
      cnpj: empresa.documento,
      codMunicipio: empresa.municipio_ibge,
      ...(empresa.inscricao_municipal ? { inscricaoMunicipal: empresa.inscricao_municipal } : {}),
      regime,
      ...(empresa.email ? { email: empresa.email } : {}),
    },
    serie: SERIE,
    dCompet: diaDeBrasilia(nota.competencia),
    servico: { cTribNac, descricao: descricao.slice(0, 2000) },
    valores,
    ...(tomador ? { tomador } : {}),
  };
}
