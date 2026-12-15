/**
 * O trabalho do emissor, um ciclo de cada vez:
 *   1. reenviar o que ficou pendente por falha de rede ou do governo;
 *   2. conferir notas que foram enviadas mas ficaram sem resposta (queda do emissor);
 *   3. emitir as notas da fila;
 *   4. cancelar as notas que o cliente pediu para cancelar;
 *   5. gerar de novo o PDF das notas autorizadas que ficaram sem arquivo.
 *
 * Nada aqui fala direto com o banco, o Storage ou a API: tudo chega por `deps`, para os
 * testes rodarem com o cliente falso da biblioteca e um banco em memória
 * (testes/processar.test.js).
 *
 * Regra de ouro: uma nota nunca é emitida duas vezes. Antes de enviar, o número da DPS
 * é reservado e gravado na nota (marcarEnviada). Se algo cair no meio, a nota não volta
 * para a fila sem antes perguntar ao governo se aquela DPS já virou nota (reconciliar).
 */
import {
  buildDpsId,
  JustificativaCancelamento,
  parseNfseXml,
  ReceitaRejectionError,
  UnreadableAuthorizedNfseError,
  ValidationError,
} from "open-nfse";
import { DadoFaltando, montarEmissao, SERIE } from "./montar-nota.js";
import { SemAutorizacao } from "./clientes.js";

/**
 * @typedef {import("./clientes.js").ClienteNfse} ClienteNfse
 * @typedef {import("./banco.js").Nota} Nota
 * @typedef {import("./banco.js").Empresa} Empresa
 *
 * @typedef {object} Deps
 * @property {import("./banco.js").Repositorio} repo
 * @property {(contaId: string) => Promise<import("./clientes.js").Emissora>} obterCliente
 *   cliente da API da empresa e, se for por procuração, o documento da procuradora
 * @property {import("./arquivos.js").GuardarArquivo} guardarArquivo
 * @property {{ info: (m: string, d?: object) => void, erro: (m: string, d?: object) => void }} log
 */

/** Minutos sem resposta até o emissor perguntar ao governo o que aconteceu com a DPS. */
export const MINUTOS_SEM_RESPOSTA = 10;
/** Limite de notas por ciclo, para o ciclo não ficar longo demais. */
const NOTAS_POR_CICLO = 50;

/**
 * Motivo da recusa, em texto, a partir do erro. Devolve null quando o erro é passageiro
 * (rede, governo fora do ar): aí a nota não é recusada, espera a próxima tentativa.
 * O app traduz o texto para português simples (web/nota/js/erros-fiscais.js).
 * @param {unknown} erro
 * @returns {string | null}
 */
export function motivoDoErro(erro) {
  if (erro instanceof ReceitaRejectionError) {
    return erro.mensagens
      .map((m) => `${m.codigo}: ${m.descricao}${m.complemento ? ` (${m.complemento})` : ""}`)
      .join(" | ");
  }
  if (erro instanceof DadoFaltando || erro instanceof SemAutorizacao) return erro.message;
  if (erro instanceof ValidationError) return `Dados da nota inválidos: ${erro.message}`;
  return null;
}

/**
 * O governo recusou porque a procuradora não tem procuração da empresa (E0718)?
 * @param {unknown} erro
 */
export function semProcuracao(erro) {
  return erro instanceof ReceitaRejectionError && erro.mensagens.some((m) => m.codigo === "E0718");
}

/**
 * Autor do evento de cancelamento: quem assina. Na procuração é a procuradora (CPF ou CNPJ).
 * A conferir na produção restrita: há relatos de erro 500 ao cancelar por procuração.
 * @param {string} documento
 * @returns {{ CNPJ: string } | { CPF: string }}
 */
export function autorDoEvento(documento) {
  return documento.length === 11 ? { CPF: documento } : { CNPJ: documento };
}

/**
 * Guarda XML e PDF e marca a nota como autorizada. Se o Storage falhar, a nota é marcada
 * do mesmo jeito (ela existe no governo); o PDF é refeito depois (refazerArquivos).
 * Se esta função falhar, a nota continua marcada com a DPS e o reconciliar termina o serviço:
 * por isso quem chama nunca transforma esse erro em recusa.
 * @param {Deps} deps
 * @param {ClienteNfse} cliente
 * @param {Nota} nota
 * @param {{ chave: string, xml?: string | null, nfse?: import("open-nfse").NFSe }} resultado
 */
async function concluirAutorizada(deps, cliente, nota, resultado) {
  let xml = resultado.xml ?? null;
  let nfse = resultado.nfse;
  if (!xml || !nfse) {
    if (xml) {
      nfse = parseNfseXml(xml);
    } else {
      const consulta = await cliente.fetchByChave(resultado.chave);
      xml = consulta.xmlNfse;
      nfse = consulta.nfse;
    }
  }
  const arquivos = await guardarArquivos(deps, cliente, nota, xml, nfse);
  await deps.repo.autorizar(nota.id, {
    numero: String(nfse.infNFSe.nNFSe),
    chave: resultado.chave,
    linkPdf: arquivos.pdf,
    linkXml: arquivos.xml,
    autorizadaEm: new Date(nfse.infNFSe.dhProc ?? Date.now()),
  });
  deps.log.info("nota autorizada", { nota: nota.id, chave: resultado.chave });
}

/**
 * Gera o PDF (DANFSe, NT 008) e grava PDF e XML. Falha de Storage não derruba nada.
 * @param {Deps} deps
 * @param {ClienteNfse} cliente
 * @param {Nota} nota
 * @param {string} xml
 * @param {import("open-nfse").NFSe} nfse
 * @param {import("open-nfse").GerarDanfseOptions} [opcoes]
 * @returns {Promise<{ pdf: string | null, xml: string | null }>}
 */
async function guardarArquivos(deps, cliente, nota, xml, nfse, opcoes) {
  const base = `${nota.conta_id}/${nota.id}`;
  /** @type {{ pdf: string | null, xml: string | null }} */
  const salvos = { pdf: null, xml: null };
  try {
    salvos.xml = await deps.guardarArquivo(`${base}.xml`, xml, "application/xml");
  } catch (erro) {
    deps.log.erro("não gravou o XML", { nota: nota.id, erro: String(erro) });
  }
  try {
    const pdf = await cliente.gerarDanfse(nfse, opcoes);
    salvos.pdf = await deps.guardarArquivo(`${base}.pdf`, pdf, "application/pdf");
  } catch (erro) {
    deps.log.erro("não gerou ou gravou o PDF", { nota: nota.id, erro: String(erro) });
  }
  return salvos;
}

/**
 * Emite a próxima nota da fila. Devolve false quando a fila está vazia.
 * @param {Deps} deps
 * @returns {Promise<boolean>}
 */
export async function emitirUma(deps) {
  const { repo } = deps;
  const item = await repo.pegarDaFila();
  if (!item) return false;
  const { nota, empresa } = item;

  // 1. Montar, abrir o certificado e validar ANTES de reservar o número: nota com erro não gasta número.
  let params;
  let cliente;
  /** @type {string | null} */
  let procuradora;
  try {
    params = montarEmissao(empresa, nota, {
      aliquotaIss: empresa.aliquota_iss ?? undefined,
      percentualSimples: empresa.percentual_simples ?? undefined,
    });
    ({ cliente, procuradora } = await deps.obterCliente(nota.conta_id));
    // Validação completa sem enviar (XSD, CPF/CNPJ, regras do Anexo I), com um número de mentira.
    await cliente.emitir(/** @type {any} */ ({ ...params, nDPS: "1", dryRun: true }));
  } catch (erro) {
    const motivo = motivoDoErro(erro);
    if (motivo) {
      await repo.recusar(nota.id, motivo);
      deps.log.info("nota recusada antes do envio", { nota: nota.id, motivo });
    } else {
      // Ex.: chave do cofre errada no servidor. Problema da Lócus, não do cliente: a nota espera.
      await repo.devolverParaFila(nota.id);
      deps.log.erro("não consegui preparar a nota", { nota: nota.id, erro: String(erro) });
    }
    return true;
  }

  // 2. Reservar o número da DPS e gravar na nota antes de enviar.
  const nDPS = String(await repo.proximoDps(empresa.documento, SERIE));
  const idDps = buildDpsId({
    cLocEmi: /** @type {string} */ (empresa.municipio_ibge),
    tipoInsc: "CNPJ",
    inscricaoFederal: empresa.documento,
    serie: SERIE,
    nDPS,
  });
  await repo.marcarEnviada(nota.id, idDps);

  // 3. Enviar. Só os erros do envio podem virar recusa.
  /** @type {{ chave: string, xml?: string | null, nfse?: import("open-nfse").NFSe } | null} */
  let autorizada = null;
  try {
    // (o "unknown" só acerta o tipo: com nDPS e sem dryRun, o resultado é EmitirResult)
    const r = /** @type {import("open-nfse").EmitirResult} */ (
      /** @type {unknown} */ (await cliente.emitir(/** @type {any} */ ({ ...params, nDPS })))
    );
    if (r.status === "ok") {
      autorizada = { chave: r.nfse.chaveAcesso, xml: r.nfse.xmlNfse, nfse: r.nfse.nfse };
    } else {
      // Falha passageira: a DPS assinada ficou nas pendências e volta no próximo ciclo.
      deps.log.info("nota pendente, vai ser reenviada", { nota: nota.id, erro: String(r.error) });
    }
  } catch (erro) {
    if (erro instanceof UnreadableAuthorizedNfseError) {
      // Autorizada, mas a resposta veio ilegível: nunca emitir de novo.
      autorizada = { chave: erro.chaveAcesso, xml: erro.xmlNfse };
    } else {
      const motivo = motivoDoErro(erro);
      if (motivo) {
        await repo.recusar(nota.id, motivo);
        // Sem procuração válida na Receita: o app volta a pedir a autorização.
        if (procuradora && semProcuracao(erro)) await repo.marcarProcuracao(nota.conta_id, "recusada");
        deps.log.info("nota recusada", { nota: nota.id, motivo });
      } else {
        // Erro inesperado: a nota fica marcada e o reconciliar decide depois.
        deps.log.erro("erro ao enviar a nota", { nota: nota.id, erro: String(erro) });
      }
    }
  }

  // 4. Gravar a nota autorizada. Erro aqui não recusa: o reconciliar termina depois.
  if (autorizada) {
    try {
      await concluirAutorizada(deps, cliente, nota, autorizada);
      // O governo aceitou a nota da procuradora: a procuração está valendo.
      if (procuradora) await repo.marcarProcuracao(nota.conta_id, "confirmada");
    } catch (erro) {
      deps.log.erro("autorizada, mas não consegui gravar; o reconciliar termina", {
        nota: nota.id,
        erro: String(erro),
      });
    }
  }
  return true;
}

/**
 * Notas enviadas que ficaram sem resposta (o emissor caiu, por exemplo). Pergunta ao
 * governo se a DPS virou nota: se sim, grava; se não, devolve para a fila.
 * @param {Deps} deps
 */
export async function reconciliar(deps) {
  const { repo } = deps;
  for (const { nota } of await repo.enviadasSemResposta(MINUTOS_SEM_RESPOSTA)) {
    try {
      const idDps = /** @type {string} */ (nota.provedor_ref);
      if (idDps === "reservando") {
        await repo.devolverParaFila(nota.id);
        continue;
      }
      // Se está nas pendências, quem cuida é o reenvio.
      const pendentes = await repo.listarPendentes(nota.conta_id);
      if (pendentes.some((p) => p.conteudo?.idDps === idDps)) continue;

      const { cliente } = await deps.obterCliente(nota.conta_id);
      if (await cliente.existsDpsStatus(idDps)) {
        const status = await cliente.fetchDpsStatus(idDps);
        await concluirAutorizada(deps, cliente, nota, { chave: status.chaveAcesso });
      } else {
        await repo.devolverParaFila(nota.id);
        deps.log.info("DPS não chegou ao governo, nota volta para a fila", { nota: nota.id });
      }
    } catch (erro) {
      deps.log.erro("não consegui conferir a nota", { nota: nota.id, erro: String(erro) });
    }
  }
}

/**
 * Reenvia emissões e cancelamentos que ficaram pendentes e grava o resultado.
 * @param {Deps} deps
 */
export async function reenviarPendentes(deps) {
  const { repo } = deps;
  for (const contaId of await repo.contasComPendentes()) {
    try {
      const antes = new Map((await repo.listarPendentes(contaId)).map((p) => [p.id, p.conteudo]));
      const { cliente } = await deps.obterCliente(contaId);
      for (const item of await cliente.replayPendingEvents()) {
        const entrada = antes.get(item.id);
        if (item.status === "success_emission") {
          const nota = await repo.notaPorIdDps(item.emission.idDps);
          if (nota) {
            await concluirAutorizada(deps, cliente, nota, {
              chave: item.emission.chaveAcesso,
              xml: item.emission.xmlNfse,
              nfse: item.emission.nfse,
            });
          }
        } else if (item.status === "success_emission_unreadable") {
          const nota = await repo.notaPorIdDps(item.error.idDps);
          if (nota) {
            await concluirAutorizada(deps, cliente, nota, {
              chave: item.error.chaveAcesso,
              xml: item.error.xmlNfse,
            });
          }
        } else if (item.status === "success" && entrada?.chaveNfse) {
          const nota = await repo.notaPorChave(entrada.chaveNfse);
          if (nota) await finalizarCancelamento(deps, cliente, nota);
        } else if (item.status === "failed_permanent") {
          const motivo = motivoDoErro(item.error) ?? String(item.error);
          if (entrada?.idDps) {
            const nota = await repo.notaPorIdDps(entrada.idDps);
            if (nota) await repo.recusar(nota.id, motivo);
          } else if (entrada?.chaveNfse) {
            const nota = await repo.notaPorChave(entrada.chaveNfse);
            if (nota) await repo.cancelamentoRecusado(nota.id, motivo);
          }
        }
      }
    } catch (erro) {
      deps.log.erro("não consegui reenviar as pendências", { conta: contaId, erro: String(erro) });
    }
  }
}

/**
 * Gera o PDF com a tarja de cancelada e marca a nota.
 * @param {Deps} deps
 * @param {ClienteNfse} cliente
 * @param {Nota} nota
 */
async function finalizarCancelamento(deps, cliente, nota) {
  let linkPdf = null;
  try {
    const consulta = await cliente.fetchByChave(/** @type {string} */ (nota.chave));
    const arquivos = await guardarArquivos(deps, cliente, nota, consulta.xmlNfse, consulta.nfse, {
      situacao: "cancelada",
    });
    linkPdf = arquivos.pdf;
  } catch (erro) {
    deps.log.erro("cancelada, mas não refiz o PDF", { nota: nota.id, erro: String(erro) });
  }
  await deps.repo.marcarCancelada(nota.id, linkPdf);
  deps.log.info("nota cancelada", { nota: nota.id });
}

/**
 * Atende os pedidos de cancelamento feitos no app.
 * @param {Deps} deps
 */
export async function cancelarPedidos(deps) {
  const { repo } = deps;
  for (const { nota, empresa } of await repo.cancelamentosPedidos()) {
    try {
      if (!nota.chave) {
        await repo.cancelamentoRecusado(nota.id, "a nota não tem chave de acesso.");
        continue;
      }
      // Já tem um cancelamento pendente desta nota? Então espera o reenvio.
      const pendentes = await repo.listarPendentes(nota.conta_id);
      if (pendentes.some((p) => p.conteudo?.chaveNfse === nota.chave)) continue;

      const { cliente, procuradora } = await deps.obterCliente(nota.conta_id);
      const r = await cliente.cancelar({
        chaveAcesso: nota.chave,
        autor: autorDoEvento(procuradora ?? empresa.documento),
        cMotivo: JustificativaCancelamento.Outros,
        xMotivo: String(nota.motivo_cancelamento ?? "Cancelada a pedido do emitente").slice(0, 255),
      });
      if (r.status === "ok") await finalizarCancelamento(deps, cliente, nota);
      else deps.log.info("cancelamento pendente, vai ser reenviado", { nota: nota.id });
    } catch (erro) {
      const motivo = motivoDoErro(erro);
      if (motivo) await repo.cancelamentoRecusado(nota.id, motivo);
      else deps.log.erro("erro ao cancelar", { nota: nota.id, erro: String(erro) });
    }
  }
}

/**
 * Notas autorizadas que ficaram sem PDF (Storage fora do ar na hora): tenta de novo.
 * @param {Deps} deps
 */
export async function refazerArquivos(deps) {
  for (const nota of await deps.repo.autorizadasSemArquivo()) {
    try {
      const { cliente } = await deps.obterCliente(nota.conta_id);
      const consulta = await cliente.fetchByChave(/** @type {string} */ (nota.chave));
      const arquivos = await guardarArquivos(deps, cliente, nota, consulta.xmlNfse, consulta.nfse);
      await deps.repo.guardarLinks(nota.id, arquivos.pdf, arquivos.xml);
    } catch (erro) {
      deps.log.erro("não consegui refazer o PDF", { nota: nota.id, erro: String(erro) });
    }
  }
}

/**
 * Um ciclo completo. Cada etapa se protege sozinha: erro numa nota não para as outras.
 * @param {Deps} deps
 * @returns {Promise<number>} quantas notas da fila foram processadas
 */
export async function ciclo(deps) {
  await reenviarPendentes(deps);
  await reconciliar(deps);
  let feitas = 0;
  while (feitas < NOTAS_POR_CICLO) {
    try {
      if (!(await emitirUma(deps))) break;
    } catch (erro) {
      deps.log.erro("erro inesperado na fila", { erro: String(erro) });
      break;
    }
    feitas += 1;
  }
  await cancelarPedidos(deps);
  await refazerArquivos(deps);
  return feitas;
}
