/**
 * Sugestão do código do serviço (item da lista da Lei Complementar 116/2003) pela
 * atividade principal da empresa (CNAE). Assim a nota já vem com o código certo e a
 * pessoa só confere. Testado em testes/unidade/nota-servicos.test.js.
 *
 * Só entram aqui as atividades em que a ligação CNAE → item da LC 116 é direta.
 * Para as outras, o app pede para a pessoa confirmar o serviço (ou a Lócus ajuda).
 * O emissor converte o item (ex.: 06.01) para o código nacional de 6 números da NFS-e.
 * Antes de ir ao ar, o contador responsável confere esta tabela.
 */

/** @typedef {{ codigo: string, descricao: string }} Servico */

/** @type {Record<string, Servico>} CNAE (7 números) → item da LC 116 */
const POR_CNAE = {
  9602501: { codigo: "06.01", descricao: "Barbearia, cabeleireiros, manicuros, pedicuros e congêneres" },
  9602502: { codigo: "06.02", descricao: "Esteticistas, tratamento de pele, depilação e congêneres" },
  6201501: { codigo: "01.01", descricao: "Análise e desenvolvimento de sistemas" },
  6201502: { codigo: "01.08", descricao: "Criação e manutenção de páginas na internet" },
  6209100: { codigo: "01.07", descricao: "Suporte técnico em informática" },
  7020400: { codigo: "17.01", descricao: "Assessoria ou consultoria de qualquer natureza" },
  7311400: { codigo: "17.06", descricao: "Propaganda e publicidade" },
  7420001: { codigo: "13.03", descricao: "Fotografia e cinematografia" },
  7420004: { codigo: "13.03", descricao: "Fotografia e cinematografia" },
  8599604: { codigo: "08.02", descricao: "Instrução, treinamento e avaliação de conhecimentos" },
  8599603: { codigo: "08.02", descricao: "Instrução, treinamento e avaliação de conhecimentos" },
  9511800: { codigo: "14.01", descricao: "Conserto e manutenção de máquinas e equipamentos" },
  9521500: { codigo: "14.01", descricao: "Conserto e manutenção de máquinas e equipamentos" },
  4520001: { codigo: "14.01", descricao: "Conserto e manutenção de veículos" },
};

/**
 * Serviço sugerido para a atividade, ou null se a atividade não está na tabela.
 * @param {string | null | undefined} cnae 7 números, com ou sem pontuação
 * @returns {Servico | null}
 */
export function sugerirServico(cnae) {
  const limpo = String(cnae ?? "").replace(/\D/g, "");
  return POR_CNAE[limpo] ?? null;
}

/**
 * CNAE com pontuação: "9602501" → "9602-5/01".
 * @param {string | null | undefined} cnae
 */
export function cnaeBR(cnae) {
  const c = String(cnae ?? "").replace(/\D/g, "");
  return c.length === 7 ? `${c.slice(0, 4)}-${c.slice(4, 5)}/${c.slice(5)}` : c;
}
