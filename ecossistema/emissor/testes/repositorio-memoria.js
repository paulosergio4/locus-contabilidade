/**
 * Banco em memória com a mesma forma de js/banco.js, para testar processar.js sem Postgres.
 * Imita só o que importa: situações da nota, marcação provedor_ref, numeração e pendências.
 */

/**
 * @param {{ empresa: import("../js/banco.js").Empresa, notas: Partial<import("../js/banco.js").Nota & { situacao: string }>[], comCertificado?: boolean }} dados
 */
export function repositorioEmMemoria({ empresa, notas, comCertificado = true }) {
  /** @type {Map<string, any>} */
  const tabela = new Map(
    notas.map((n, i) => [
      n.id ?? `nota-${i + 1}`,
      {
        id: n.id ?? `nota-${i + 1}`,
        conta_id: empresa.conta_id,
        tipo: "servico",
        tomador: {},
        itens: [{ descricao: "Serviço", quantidade: 1, valor_unitario_centavos: 10000 }],
        descricao: null,
        valor_centavos: 10000,
        competencia: "2026-12-14",
        situacao: "na_fila",
        provedor_ref: null,
        chave: null,
        motivo_cancelamento: null,
        enviada_em: null,
        ...n,
      },
    ]),
  );
  /** @type {Map<string, number>} */
  const numeros = new Map();
  /** @type {Map<string, { conta_id: string, conteudo: any }>} */
  const pendentes = new Map();

  /** @param {any} n */
  const comEmpresa = (n) => ({ nota: { ...n }, empresa });

  /** @type {import("../js/banco.js").Repositorio & { tabela: typeof tabela, pendentes: typeof pendentes, procuracao: "nao_feita" | "informada" | "confirmada" | "recusada" }} */
  const repo = {
    tabela,
    pendentes,
    async pegarDaFila() {
      const n = [...tabela.values()].find((x) => x.situacao === "na_fila" && x.provedor_ref === null);
      if (!n) return null;
      n.provedor_ref = "reservando";
      n.enviada_em = new Date();
      return comEmpresa(n);
    },
    async proximoDps(cnpj, serie) {
      const chave = `${cnpj}/${serie}`;
      const proximo = (numeros.get(chave) ?? 0) + 1;
      numeros.set(chave, proximo);
      return proximo;
    },
    async marcarEnviada(id, idDps) {
      Object.assign(tabela.get(id), { provedor_ref: idDps, enviada_em: new Date() });
    },
    async devolverParaFila(id) {
      const n = tabela.get(id);
      if (n.situacao === "na_fila") Object.assign(n, { provedor_ref: null, enviada_em: null });
    },
    async autorizar(id, a) {
      Object.assign(tabela.get(id), {
        situacao: "autorizada",
        numero: a.numero,
        chave: a.chave,
        link_pdf: a.linkPdf,
        link_xml: a.linkXml,
        autorizada_em: a.autorizadaEm,
      });
    },
    async recusar(id, motivo) {
      const n = tabela.get(id);
      if (n.situacao === "na_fila") {
        Object.assign(n, { situacao: "recusada", motivo_recusa: motivo });
        if (n.provedor_ref === "reservando") n.provedor_ref = null;
      }
    },
    async enviadasSemResposta(minutos) {
      const limite = Date.now() - minutos * 60_000;
      return [...tabela.values()]
        .filter((n) => n.situacao === "na_fila" && n.provedor_ref && n.enviada_em.getTime() < limite)
        .map(comEmpresa);
    },
    async notaPorIdDps(idDps) {
      return [...tabela.values()].find((n) => n.provedor_ref === idDps && n.situacao === "na_fila") ?? null;
    },
    async notaPorChave(chave) {
      return [...tabela.values()].find((n) => n.chave === chave && n.situacao === "cancelando") ?? null;
    },
    async autorizadasSemArquivo() {
      return [...tabela.values()].filter((n) => n.situacao === "autorizada" && n.chave && !n.link_pdf);
    },
    async guardarLinks(id, pdf, xml) {
      const n = tabela.get(id);
      n.link_pdf = pdf ?? n.link_pdf;
      n.link_xml = xml ?? n.link_xml;
    },
    async cancelamentosPedidos() {
      return [...tabela.values()].filter((n) => n.situacao === "cancelando").map(comEmpresa);
    },
    async marcarCancelada(id, linkPdf) {
      const n = tabela.get(id);
      n.situacao = "cancelada";
      n.link_pdf = linkPdf ?? n.link_pdf;
    },
    async cancelamentoRecusado(id, motivo) {
      const n = tabela.get(id);
      if (n.situacao === "cancelando")
        Object.assign(n, { situacao: "autorizada", motivo_cancelamento: motivo });
    },
    async lerCofre() {
      return comCertificado ? { cnpj: empresa.documento, pfx_cifrado: "", senha_cifrada: "" } : null;
    },
    procuracao: /** @type {"nao_feita" | "informada" | "confirmada" | "recusada"} */ ("nao_feita"),
    async lerCofreProcuradora() {
      return null;
    },
    async guardarCofreProcuradora() {},
    async situacaoProcuracao() {
      return repo.procuracao;
    },
    async marcarProcuracao(_contaId, situacao) {
      repo.procuracao = situacao;
    },
    async guardarCofre() {},
    async lerConta() {
      return { documento: empresa.documento, razao_social: empresa.razao_social };
    },
    async contasComPendentes() {
      return [...new Set([...pendentes.values()].map((p) => p.conta_id))];
    },
    async salvarPendente(contaId, id, conteudo) {
      pendentes.set(id, { conta_id: contaId, conteudo: JSON.parse(JSON.stringify(conteudo)) });
    },
    async listarPendentes(contaId) {
      return [...pendentes.entries()]
        .filter(([, p]) => p.conta_id === contaId)
        .map(([id, p]) => ({ id, conteudo: p.conteudo }));
    },
    async apagarPendente(id) {
      pendentes.delete(id);
    },
    async fechar() {},
  };
  return repo;
}
