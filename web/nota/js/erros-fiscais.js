/**
 * Quando a prefeitura ou a Sefaz recusam uma nota, a resposta vem em linguagem técnica
 * ("Rejeição 778: Informado NCM inexistente"). Aqui ela vira uma explicação simples, com
 * o que a pessoa precisa fazer. Testado em testes/unidade/nota-erros.test.js.
 *
 * A busca é por palavras do motivo, não por código, porque cada fornecedor de API e cada
 * prefeitura escreve de um jeito. A primeira regra que combina vale.
 */

/**
 * @typedef {{ titulo: string, oQueFazer: string, rota?: string }} Explicacao
 * @typedef {{ busca: RegExp, titulo: string, oQueFazer: string, rota?: string }} Regra
 */

/** @type {Regra[]} */
const REGRAS = [
  {
    // E0718: a Lócus emitiu como procuradora, mas a Receita não achou a autorização da empresa.
    busca: /\bE0718\b|procura[cç][aã]o|autorizar a L[oó]cus/i,
    titulo: "Falta a autorização da Lócus na Receita",
    oQueFazer:
      "Abra Conta → Autorizar a Lócus e siga o passo a passo (uns 5 minutos). Depois é só emitir de novo.",
    rota: "conta",
  },
  {
    busca: /certificad\w*.*(venc|expir|validade)|(venc|expir)\w*.*certificad/i,
    titulo: "O certificado digital da empresa venceu",
    oQueFazer: "Renove o certificado A1 com a certificadora e envie o arquivo novo em Conta.",
    rota: "conta",
  },
  {
    busca: /certificad/i,
    titulo: "Problema com o certificado digital",
    oQueFazer: "Confira se o certificado enviado é o desta empresa (arquivo .pfx) e se a senha está certa.",
    rota: "conta",
  },
  {
    busca: /duplicidade|duplicad|j[aá] (foi )?(emitid|autorizad|existe)/i,
    titulo: "Essa nota já tinha sido enviada",
    oQueFazer: "Veja na lista de notas: ela provavelmente já está emitida. Não precisa emitir de novo.",
    rota: "notas",
  },
  {
    busca: /denegad|irregularidade fiscal/i,
    titulo: "A Sefaz bloqueou a nota por pendência no cadastro",
    oQueFazer:
      "Há uma pendência no cadastro da sua empresa ou do cliente na Sefaz. Fale com a Lócus pelo WhatsApp para resolver.",
  },
  {
    busca: /\bNCM\b/i,
    titulo: "O código NCM do produto está errado",
    oQueFazer: "Confira o NCM (8 números). Ele aparece na nota de compra que o seu fornecedor mandou.",
  },
  {
    busca: /\bCFOP\b/i,
    titulo: "O tipo da venda não combina com o cliente",
    oQueFazer: "Isso acontece com venda para outro estado ou para revenda. Fale com a Lócus pelo WhatsApp.",
  },
  {
    busca: /inscri[cç][aã]o municipal/i,
    titulo: "A inscrição municipal não confere",
    oQueFazer: "Confira a inscrição municipal em Conta → Dados das notas. Ela está no alvará da prefeitura.",
    rota: "conta",
  },
  {
    busca: /inscri[cç][aã]o estadual|\bIE\b/i,
    titulo: "A inscrição estadual não confere",
    oQueFazer: "Confira a inscrição estadual em Conta → Dados das notas (ou a do cliente, se ele tiver).",
    rota: "conta",
  },
  {
    busca:
      /(tomador|destinat[aá]rio).*(CPF|CNPJ|documento)|(CPF|CNPJ).*(tomador|destinat[aá]rio)|(CPF|CNPJ) inv[aá]lido/i,
    titulo: "O CPF ou CNPJ do cliente está errado",
    oQueFazer: "Confira o documento do cliente e emita de novo.",
    rota: "clientes",
  },
  {
    busca: /c[oó]digo (de |do )?(tributa|servi[cç]o)|cTribNac|item da lista|lista de servi[cç]os/i,
    titulo: "A prefeitura não aceitou o código do serviço",
    oQueFazer:
      "O código do serviço não combina com a atividade da empresa. Ajuste em Conta → Dados das notas, ou fale com a Lócus.",
    rota: "conta",
  },
  {
    busca: /munic[ií]pio.*(n[aã]o (est[aá] )?(conveniad|aderi|habilitad|integrad))|n[aã]o aderiu/i,
    titulo: "A sua prefeitura ainda não recebe por este caminho",
    oQueFazer: "Fale com a Lócus pelo WhatsApp: vemos o jeito certo de emitir na sua cidade.",
  },
  {
    busca: /al[ií]quota/i,
    titulo: "A alíquota do imposto não confere",
    oQueFazer: "Fale com a Lócus pelo WhatsApp para conferir o imposto da sua atividade.",
  },
  {
    busca: /(fora do ar|indispon[ií]vel|timeout|tempo esgotado|paralisad|servi[cç]o (em )?manuten)/i,
    titulo: "O sistema da prefeitura ou da Sefaz estava fora do ar",
    oQueFazer: 'Não foi erro seu. Toque em "Emitir de novo" daqui a alguns minutos.',
  },
];

/**
 * Explicação simples para o motivo de uma nota recusada.
 * @param {string | null | undefined} motivo texto técnico que veio da prefeitura ou da Sefaz
 * @returns {Explicacao}
 */
export function explicarRecusa(motivo) {
  const texto = String(motivo ?? "");
  const regra = REGRAS.find((r) => r.busca.test(texto));
  if (regra) return { titulo: regra.titulo, oQueFazer: regra.oQueFazer, rota: regra.rota };
  return {
    titulo: "A nota não foi aceita",
    oQueFazer:
      'O motivo técnico está logo abaixo. Se não ficar claro, toque em "Falar com a Lócus" que ajudamos você.',
  };
}
