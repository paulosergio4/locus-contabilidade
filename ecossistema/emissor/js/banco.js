/**
 * Acesso ao banco do emissor (Postgres do Supabase), com o usuário locus_emissor.
 * Todo SQL do emissor fica aqui; processar.js só chama estas funções. Assim os testes
 * trocam o banco por uma versão em memória (testes/repositorio-memoria.js) com a mesma forma.
 *
 * Marcação da nota durante o envio (coluna provedor_ref):
 *   null          → na fila, ninguém pegou ainda;
 *   "reservando"  → o emissor pegou e está montando (dura milissegundos);
 *   "DPS..."      → número da DPS reservado e enviado (ou a caminho) ao governo.
 * Com isso, se o emissor cair no meio do envio, a nota nunca é emitida duas vezes:
 * ela fica esperando a conferência (reconciliar) em vez de voltar para a fila.
 */
import pg from "pg";

/**
 * @typedef {object} Empresa
 * @property {string} conta_id
 * @property {string} documento CNPJ (14 números)
 * @property {string} razao_social
 * @property {"mei" | "simples" | "outro"} regime
 * @property {string | null} municipio_ibge
 * @property {string | null} inscricao_municipal
 * @property {string | null} servico_codigo
 * @property {string | null} email
 * @property {string | null} telefone
 * @property {number | null} aliquota_iss
 * @property {number | null} percentual_simples
 *
 * @typedef {import("./montar-nota.js").NotaFila & { conta_id: string, provedor_ref: string | null, chave: string | null, motivo_cancelamento: string | null, enviada_em: Date | null }} Nota
 *
 * @typedef {object} Cofre
 * @property {string} cnpj
 * @property {string} pfx_cifrado
 * @property {string} senha_cifrada
 *
 * @typedef {object} CofreProcuradora
 * @property {string} documento CPF ou CNPJ da procuradora
 * @property {string} pfx_cifrado
 * @property {string} senha_cifrada
 *
 * @typedef {object} Autorizacao
 * @property {string} numero
 * @property {string} chave
 * @property {string | null} linkPdf caminho no bucket "notas"
 * @property {string | null} linkXml
 * @property {Date} autorizadaEm
 *
 * @typedef {object} Repositorio
 * @property {() => Promise<{ nota: Nota, empresa: Empresa } | null>} pegarDaFila
 * @property {(cnpj: string, serie: string) => Promise<number>} proximoDps
 * @property {(notaId: string, idDps: string) => Promise<void>} marcarEnviada
 * @property {(notaId: string) => Promise<void>} devolverParaFila
 * @property {(notaId: string, a: Autorizacao) => Promise<void>} autorizar
 * @property {(notaId: string, motivo: string) => Promise<void>} recusar
 * @property {(minutos: number) => Promise<{ nota: Nota, empresa: Empresa }[]>} enviadasSemResposta
 * @property {(idDps: string) => Promise<Nota | null>} notaPorIdDps
 * @property {(chave: string) => Promise<Nota | null>} notaPorChave nota "cancelando" com essa chave
 * @property {() => Promise<Nota[]>} autorizadasSemArquivo dos últimos 7 dias
 * @property {(notaId: string, linkPdf: string | null, linkXml: string | null) => Promise<void>} guardarLinks
 * @property {() => Promise<{ nota: Nota, empresa: Empresa }[]>} cancelamentosPedidos
 * @property {(notaId: string, linkPdf: string | null) => Promise<void>} marcarCancelada
 * @property {(notaId: string, motivo: string) => Promise<void>} cancelamentoRecusado
 * @property {(contaId: string) => Promise<Cofre | null>} lerCofre
 * @property {() => Promise<CofreProcuradora | null>} lerCofreProcuradora
 * @property {(c: CofreProcuradora & { titular: string, validoAte: Date }) => Promise<void>} guardarCofreProcuradora
 * @property {(contaId: string) => Promise<"nao_feita" | "informada" | "confirmada" | "recusada">} situacaoProcuracao
 * @property {(contaId: string, situacao: "confirmada" | "recusada") => Promise<void>} marcarProcuracao
 * @property {(contaId: string, c: Cofre & { titular: string, validoAte: Date }) => Promise<void>} guardarCofre
 * @property {(contaId: string) => Promise<{ documento: string, razao_social: string } | null>} lerConta
 * @property {() => Promise<string[]>} contasComPendentes
 * @property {(contaId: string, id: string, conteudo: unknown) => Promise<void>} salvarPendente
 * @property {(contaId: string) => Promise<{ id: string, conteudo: any }[]>} listarPendentes
 * @property {(id: string) => Promise<void>} apagarPendente
 * @property {() => Promise<void>} fechar
 */

// Colunas da empresa que a nota precisa, com o CNPJ da conta e os tributos que a Lócus confere.
const EMPRESA = `
  e.conta_id, c.documento, c.razao_social, e.regime, e.municipio_ibge, e.inscricao_municipal,
  e.servico_codigo, e.email, e.telefone, t.aliquota_iss::float8, t.percentual_simples::float8`;
const JUNTA_EMPRESA = `
  join ecossistema.contas c on c.id = n.conta_id
  join ecossistema.nota_empresas e on e.conta_id = n.conta_id
  left join ecossistema_privado.nota_empresa_tributos t on t.conta_id = n.conta_id`;
const NOTA = `n.id, n.conta_id, n.tipo, n.tomador, n.itens, n.descricao, n.valor_centavos,
  to_char(n.competencia, 'YYYY-MM-DD') as competencia, n.provedor_ref, n.chave,
  n.motivo_cancelamento, n.enviada_em`;

/**
 * Separa a linha do SQL em { nota, empresa }.
 * @param {Record<string, any>} l
 */
function separar(l) {
  return {
    nota: /** @type {Nota} */ ({
      id: l.id,
      conta_id: l.conta_id,
      tipo: l.tipo,
      tomador: l.tomador,
      itens: l.itens,
      descricao: l.descricao,
      valor_centavos: Number(l.valor_centavos),
      competencia: l.competencia,
      provedor_ref: l.provedor_ref,
      chave: l.chave,
      motivo_cancelamento: l.motivo_cancelamento,
      enviada_em: l.enviada_em,
    }),
    empresa: /** @type {Empresa} */ ({
      conta_id: l.conta_id,
      documento: l.documento,
      razao_social: l.razao_social,
      regime: l.regime,
      municipio_ibge: l.municipio_ibge,
      inscricao_municipal: l.inscricao_municipal,
      servico_codigo: l.servico_codigo,
      email: l.email,
      telefone: l.telefone,
      aliquota_iss: l.aliquota_iss,
      percentual_simples: l.percentual_simples,
    }),
  };
}

/**
 * Abre o repositório sobre o Postgres.
 * @param {string} url conexão do usuário locus_emissor
 * @returns {Repositorio}
 */
export function abrirBanco(url) {
  const pool = new pg.Pool({ connectionString: url, max: 3 });

  /**
   * @param {string} sql
   * @param {unknown[]} [valores]
   */
  const q = (sql, valores = []) => pool.query(sql, valores);

  return {
    async pegarDaFila() {
      // "for update skip locked": dois emissores ao mesmo tempo nunca pegam a mesma nota.
      const { rows } = await q(
        `with escolhida as (
           select id from ecossistema.nota_emitidas
           where situacao = 'na_fila' and provedor_ref is null
           order by pedida_em
           limit 1
           for update skip locked
         )
         update ecossistema.nota_emitidas n set provedor_ref = 'reservando', enviada_em = now()
         from escolhida where n.id = escolhida.id
         returning n.id`,
      );
      if (!rows[0]) return null;
      const r = await q(
        `select ${NOTA}, ${EMPRESA} from ecossistema.nota_emitidas n ${JUNTA_EMPRESA} where n.id = $1`,
        [rows[0].id],
      );
      if (!r.rows[0]) {
        // Empresa sem dados de nota: não há como emitir.
        await q(
          `update ecossistema.nota_emitidas set situacao = 'recusada', provedor_ref = null,
             motivo_recusa = 'Faltam os dados da empresa para a nota. Confira os dados da empresa.'
           where id = $1`,
          [rows[0].id],
        );
        return null;
      }
      return separar(r.rows[0]);
    },

    async proximoDps(cnpj, serie) {
      const { rows } = await q("select ecossistema_privado.nota_proximo_dps($1, $2) as n", [cnpj, serie]);
      return Number(rows[0].n);
    },

    async marcarEnviada(notaId, idDps) {
      await q("update ecossistema.nota_emitidas set provedor_ref = $2, enviada_em = now() where id = $1", [
        notaId,
        idDps,
      ]);
    },

    async devolverParaFila(notaId) {
      await q(
        `update ecossistema.nota_emitidas set provedor_ref = null, enviada_em = null
         where id = $1 and situacao = 'na_fila'`,
        [notaId],
      );
    },

    async autorizar(notaId, a) {
      await q(
        `update ecossistema.nota_emitidas
         set situacao = 'autorizada', numero = $2, chave = $3, link_pdf = $4, link_xml = $5,
             autorizada_em = $6, motivo_recusa = null
         where id = $1`,
        [notaId, a.numero, a.chave, a.linkPdf, a.linkXml, a.autorizadaEm],
      );
    },

    async recusar(notaId, motivo) {
      await q(
        `update ecossistema.nota_emitidas set situacao = 'recusada', motivo_recusa = left($2, 1000),
           provedor_ref = nullif(provedor_ref, 'reservando')
         where id = $1 and situacao = 'na_fila'`,
        [notaId, motivo],
      );
    },

    async enviadasSemResposta(minutos) {
      const { rows } = await q(
        `select ${NOTA}, ${EMPRESA} from ecossistema.nota_emitidas n ${JUNTA_EMPRESA}
         where n.situacao = 'na_fila' and n.provedor_ref is not null
           and n.enviada_em < now() - make_interval(mins => $1)`,
        [minutos],
      );
      return rows.map(separar);
    },

    async notaPorIdDps(idDps) {
      const { rows } = await q(
        `select ${NOTA} from ecossistema.nota_emitidas n where n.provedor_ref = $1 and n.situacao = 'na_fila'`,
        [idDps],
      );
      return rows[0] ? separar(rows[0]).nota : null;
    },

    async notaPorChave(chave) {
      const { rows } = await q(
        `select ${NOTA} from ecossistema.nota_emitidas n where n.chave = $1 and n.situacao = 'cancelando'`,
        [chave],
      );
      return rows[0] ? separar(rows[0]).nota : null;
    },

    async autorizadasSemArquivo() {
      const { rows } = await q(
        `select ${NOTA} from ecossistema.nota_emitidas n
         where n.situacao = 'autorizada' and n.chave is not null and (n.link_pdf is null or n.link_xml is null)
           and n.autorizada_em > now() - interval '7 days'`,
      );
      return rows.map((/** @type {Record<string, any>} */ l) => separar(l).nota);
    },

    async guardarLinks(notaId, linkPdf, linkXml) {
      await q(
        `update ecossistema.nota_emitidas
         set link_pdf = coalesce($2, link_pdf), link_xml = coalesce($3, link_xml) where id = $1`,
        [notaId, linkPdf, linkXml],
      );
    },

    async cancelamentosPedidos() {
      const { rows } = await q(
        `select ${NOTA}, ${EMPRESA} from ecossistema.nota_emitidas n ${JUNTA_EMPRESA}
         where n.situacao = 'cancelando' order by n.pedida_em`,
      );
      return rows.map(separar);
    },

    async marcarCancelada(notaId, linkPdf) {
      await q(
        `update ecossistema.nota_emitidas set situacao = 'cancelada', link_pdf = coalesce($2, link_pdf)
         where id = $1`,
        [notaId, linkPdf],
      );
    },

    async cancelamentoRecusado(notaId, motivo) {
      // A nota continua valendo; o motivo explica por que o governo não cancelou.
      await q(
        `update ecossistema.nota_emitidas set situacao = 'autorizada',
           motivo_cancelamento = left('Não foi cancelada: ' || $2, 255)
         where id = $1 and situacao = 'cancelando'`,
        [notaId, motivo],
      );
    },

    async lerCofre(contaId) {
      const { rows } = await q(
        "select cnpj, pfx_cifrado, senha_cifrada from ecossistema_privado.nota_certificados_cofre where conta_id = $1",
        [contaId],
      );
      return rows[0] ?? null;
    },

    async guardarCofre(contaId, c) {
      const cliente = await pool.connect();
      try {
        await cliente.query("begin");
        await cliente.query(
          `insert into ecossistema_privado.nota_certificados_cofre (conta_id, cnpj, pfx_cifrado, senha_cifrada)
           values ($1, $2, $3, $4)
           on conflict (conta_id) do update set cnpj = excluded.cnpj, pfx_cifrado = excluded.pfx_cifrado,
             senha_cifrada = excluded.senha_cifrada, atualizado_em = now()`,
          [contaId, c.cnpj, c.pfx_cifrado, c.senha_cifrada],
        );
        // Só o titular e a validade aparecem no app.
        await cliente.query(
          `insert into ecossistema.nota_certificados (conta_id, titular, valido_ate)
           values ($1, $2, $3)
           on conflict (conta_id) do update set titular = excluded.titular, valido_ate = excluded.valido_ate,
             enviado_em = now()`,
          [contaId, c.titular.slice(0, 200), c.validoAte],
        );
        await cliente.query("commit");
      } catch (erro) {
        await cliente.query("rollback");
        throw erro;
      } finally {
        cliente.release();
      }
    },

    async lerCofreProcuradora() {
      const { rows } = await q(
        "select documento, pfx_cifrado, senha_cifrada from ecossistema_privado.nota_procuradora_cofre where id",
      );
      return rows[0] ?? null;
    },

    async guardarCofreProcuradora(c) {
      await q(
        `insert into ecossistema_privado.nota_procuradora_cofre
           (id, documento, titular, valido_ate, pfx_cifrado, senha_cifrada)
         values (true, $1, $2, $3, $4, $5)
         on conflict (id) do update set documento = excluded.documento, titular = excluded.titular,
           valido_ate = excluded.valido_ate, pfx_cifrado = excluded.pfx_cifrado,
           senha_cifrada = excluded.senha_cifrada, atualizado_em = now()`,
        [c.documento, c.titular.slice(0, 200), c.validoAte, c.pfx_cifrado, c.senha_cifrada],
      );
    },

    async situacaoProcuracao(contaId) {
      const { rows } = await q("select situacao from ecossistema.nota_procuracoes where conta_id = $1", [
        contaId,
      ]);
      return rows[0]?.situacao ?? "nao_feita";
    },

    async marcarProcuracao(contaId, situacao) {
      await q(
        `insert into ecossistema.nota_procuracoes (conta_id, situacao, confirmada_em)
         values ($1, $2::ecossistema.nota_procuracao_situacao,
           case when $2::text = 'confirmada' then now() end)
         on conflict (conta_id) do update set situacao = excluded.situacao,
           confirmada_em = coalesce(excluded.confirmada_em, ecossistema.nota_procuracoes.confirmada_em),
           atualizado_em = now()`,
        [contaId, situacao],
      );
    },

    async lerConta(contaId) {
      const { rows } = await q("select documento, razao_social from ecossistema.contas where id = $1", [
        contaId,
      ]);
      return rows[0] ?? null;
    },

    async contasComPendentes() {
      const { rows } = await q("select distinct conta_id from ecossistema_privado.nota_pendentes");
      return rows.map((/** @type {{ conta_id: string }} */ l) => l.conta_id);
    },

    async salvarPendente(contaId, id, conteudo) {
      await q(
        `insert into ecossistema_privado.nota_pendentes (id, conta_id, conteudo) values ($1, $2, $3)
         on conflict (id) do update set conteudo = excluded.conteudo`,
        [id, contaId, JSON.stringify(conteudo)],
      );
    },

    async listarPendentes(contaId) {
      const { rows } = await q(
        "select id, conteudo from ecossistema_privado.nota_pendentes where conta_id = $1 order by criado_em",
        [contaId],
      );
      return rows;
    },

    async apagarPendente(id) {
      await q("delete from ecossistema_privado.nota_pendentes where id = $1", [id]);
    },

    async fechar() {
      await pool.end();
    },
  };
}
