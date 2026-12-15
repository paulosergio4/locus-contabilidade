/**
 * Testes do ciclo do emissor com o cliente falso da biblioteca (sem rede, sem certificado)
 * e um banco em memória. Rodar: npm test (dentro de ecossistema/emissor).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDpsId } from "open-nfse";
import { NfseClientFake } from "open-nfse/testing";
import { SemAutorizacao } from "../js/clientes.js";
import {
  ciclo,
  motivoDoErro,
  reconciliar,
  reenviarPendentes,
  MINUTOS_SEM_RESPOSTA,
} from "../js/processar.js";
import { SERIE } from "../js/montar-nota.js";
import { repositorioEmMemoria } from "./repositorio-memoria.js";

/** @type {import("../js/banco.js").Empresa} */
const EMPRESA = {
  conta_id: "conta-1",
  documento: "11222333000181",
  razao_social: "Salão da Maria",
  regime: "mei",
  municipio_ibge: "3152006",
  inscricao_municipal: null,
  servico_codigo: "06.01",
  email: null,
  telefone: null,
  aliquota_iss: null,
  percentual_simples: null,
};

const silencio = { info() {}, erro() {} };

/**
 * Monta as dependências do ciclo.
 * @param {ReturnType<typeof repositorioEmMemoria>} repo
 * @param {{ cliente?: any, semAutorizacao?: boolean, storageQuebrado?: boolean, procuradora?: string | null }} [opcoes]
 */
function preparar(repo, opcoes = {}) {
  const cliente = opcoes.cliente ?? new NfseClientFake({ layout: "nt009" });
  /** @type {Map<string, Buffer | string>} */
  const arquivos = new Map();
  const deps = {
    repo,
    obterCliente: async () => {
      if (opcoes.semAutorizacao) throw new SemAutorizacao();
      return { cliente, procuradora: opcoes.procuradora ?? null };
    },
    /** @type {import("../js/arquivos.js").GuardarArquivo} */
    guardarArquivo: async (caminho, conteudo) => {
      if (opcoes.storageQuebrado) throw new Error("Storage fora do ar");
      arquivos.set(caminho, conteudo);
      return caminho;
    },
    log: silencio,
  };
  return { deps, cliente, arquivos };
}

test("nota de MEI na fila sai autorizada, com número, chave, PDF e XML", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const { deps, arquivos } = preparar(repo);
  assert.equal(await ciclo(deps), 1);

  const nota = repo.tabela.get("n1");
  assert.equal(nota.situacao, "autorizada");
  assert.ok(nota.numero);
  assert.match(nota.chave, /^\d{50}$|^[0-9A-Z]{50}$/);
  assert.equal(nota.link_pdf, "conta-1/n1.pdf");
  assert.equal(nota.link_xml, "conta-1/n1.xml");
  assert.match(nota.provedor_ref, /^DPS/);
  assert.equal(String(arquivos.get("conta-1/n1.pdf")).slice(0, 4), "%PDF");
});

test("falta a cidade da empresa: recusa antes de enviar e não gasta número de DPS", async () => {
  const repo = repositorioEmMemoria({ empresa: { ...EMPRESA, municipio_ibge: null }, notas: [{ id: "n1" }] });
  const { deps } = preparar(repo);
  await ciclo(deps);
  const nota = repo.tabela.get("n1");
  assert.equal(nota.situacao, "recusada");
  assert.match(nota.motivo_recusa, /cidade/);
  assert.equal(await repo.proximoDps(EMPRESA.documento, SERIE), 1, "o primeiro número continua livre");
});

test("empresa sem certificado e sem procuração: recusa com o passo a passo", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const { deps } = preparar(repo, { semAutorizacao: true });
  await ciclo(deps);
  assert.equal(repo.tabela.get("n1").situacao, "recusada");
  assert.match(repo.tabela.get("n1").motivo_recusa, /autorizar a Lócus/);
});

test("por procuração: nota autorizada confirma a procuração", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  repo.procuracao = "informada";
  const { deps } = preparar(repo, { procuradora: "12345678909" });
  await ciclo(deps);
  assert.equal(repo.tabela.get("n1").situacao, "autorizada");
  assert.equal(repo.procuracao, "confirmada");
});

test("por procuração: E0718 recusa a nota e volta a pedir a autorização", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  repo.procuracao = "informada";
  const { deps, cliente } = preparar(repo, { procuradora: "12345678909" });
  cliente.failNextEmit({ kind: "rejection", codigo: "E0718", descricao: "Procurador sem procuração" });
  await ciclo(deps);
  assert.equal(repo.tabela.get("n1").situacao, "recusada");
  assert.match(repo.tabela.get("n1").motivo_recusa, /^E0718/);
  assert.equal(repo.procuracao, "recusada");
});

test("por procuração: o cancelamento sai em nome da procuradora", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  repo.procuracao = "confirmada";
  const { deps, cliente } = preparar(repo, { procuradora: "12345678909" });
  await ciclo(deps);
  /** @type {any[]} */
  const autores = [];
  const cancelarDeVerdade = cliente.cancelar.bind(cliente);
  cliente.cancelar = async (/** @type {any} */ p) => (autores.push(p.autor), cancelarDeVerdade(p));
  Object.assign(repo.tabela.get("n1"), {
    situacao: "cancelando",
    motivo_cancelamento: "Cliente desistiu do serviço",
  });
  await ciclo(deps);
  assert.deepEqual(autores, [{ CPF: "12345678909" }]);
  assert.equal(repo.tabela.get("n1").situacao, "cancelada");
});

test("governo recusa: grava o código e a descrição para o app explicar", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const { deps, cliente } = preparar(repo);
  cliente.failNextEmit({
    kind: "rejection",
    codigo: "E0312",
    descricao: "Código de tributação nacional inexistente",
  });
  await ciclo(deps);
  const nota = repo.tabela.get("n1");
  assert.equal(nota.situacao, "recusada");
  assert.equal(nota.motivo_recusa, "E0312: Código de tributação nacional inexistente");
});

test("falha passageira: a nota não é recusada nem emitida de novo no ciclo seguinte", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const { deps, cliente } = preparar(repo);
  cliente.failNextEmit({ kind: "transient", message: "503" });
  await ciclo(deps);
  await ciclo(deps);
  const nota = repo.tabela.get("n1");
  assert.equal(nota.situacao, "na_fila");
  assert.match(nota.provedor_ref, /^DPS/);
  assert.equal(cliente.emittedChaves.length, 0, "nada foi emitido em dobro");
});

test("reconciliar: DPS que virou nota é gravada; DPS que não chegou volta para a fila", async () => {
  const velho = new Date(Date.now() - (MINUTOS_SEM_RESPOSTA + 1) * 60_000);
  const idChegou = buildDpsId({
    cLocEmi: "3152006",
    tipoInsc: "CNPJ",
    inscricaoFederal: EMPRESA.documento,
    serie: SERIE,
    nDPS: "7",
  });
  const idPerdido = idChegou.replace(/7$/, "8");
  const repo = repositorioEmMemoria({
    empresa: EMPRESA,
    notas: [
      { id: "chegou", provedor_ref: idChegou, enviada_em: velho },
      { id: "perdida", provedor_ref: idPerdido, enviada_em: velho },
      { id: "travada", provedor_ref: "reservando", enviada_em: velho },
    ],
  });
  const { deps, cliente } = preparar(repo);
  // Simula o envio que aconteceu antes da queda do emissor.
  const { montarEmissao } = await import("../js/montar-nota.js");
  const nota = repo.tabela.get("chegou");
  await cliente.emitir(/** @type {any} */ ({ ...montarEmissao(EMPRESA, nota), nDPS: "7" }));

  await reconciliar(deps);
  assert.equal(repo.tabela.get("chegou").situacao, "autorizada");
  assert.equal(repo.tabela.get("perdida").provedor_ref, null);
  assert.equal(repo.tabela.get("travada").provedor_ref, null);
});

test("cancelamento pedido no app: cancela no governo e refaz o PDF com a tarja", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const { deps, cliente, arquivos } = preparar(repo);
  await ciclo(deps);
  const pdfAntes = arquivos.get("conta-1/n1.pdf");
  Object.assign(repo.tabela.get("n1"), {
    situacao: "cancelando",
    motivo_cancelamento: "Cliente desistiu do serviço",
  });
  await ciclo(deps);
  assert.equal(repo.tabela.get("n1").situacao, "cancelada");
  assert.equal(cliente.cancelledChaves.length, 1);
  assert.notDeepEqual(arquivos.get("conta-1/n1.pdf"), pdfAntes, "PDF novo, com a tarja de cancelada");
});

test("cancelamento recusado pelo governo: a nota volta a valer e o motivo fica gravado", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const { deps, cliente } = preparar(repo);
  await ciclo(deps);
  Object.assign(repo.tabela.get("n1"), {
    situacao: "cancelando",
    motivo_cancelamento: "Cliente desistiu do serviço",
  });
  cliente.failNextCancel({
    kind: "rejection",
    codigo: "E0840",
    descricao: "Prazo para cancelamento expirado",
  });
  await ciclo(deps);
  const nota = repo.tabela.get("n1");
  assert.equal(nota.situacao, "autorizada");
  assert.match(nota.motivo_cancelamento, /E0840/);
});

test("Storage fora do ar: a nota é autorizada mesmo assim e o PDF é refeito depois", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const quebrado = preparar(repo, { storageQuebrado: true });
  await ciclo(quebrado.deps);
  assert.equal(repo.tabela.get("n1").situacao, "autorizada");
  assert.equal(repo.tabela.get("n1").link_pdf, null);

  const consertado = preparar(repo, { cliente: quebrado.cliente });
  await ciclo(consertado.deps);
  assert.equal(repo.tabela.get("n1").link_pdf, "conta-1/n1.pdf");
});

test("reenvio de pendência que virou nota grava a nota certa", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const falso = new NfseClientFake({ layout: "nt009" });
  const { montarEmissao } = await import("../js/montar-nota.js");
  const r = /** @type {any} */ (
    await falso.emitir(/** @type {any} */ ({ ...montarEmissao(EMPRESA, repo.tabela.get("n1")), nDPS: "3" }))
  );
  Object.assign(repo.tabela.get("n1"), { provedor_ref: r.nfse.idDps });
  await repo.salvarPendente("conta-1", `emission:${r.nfse.idDps}`, { kind: "emission", idDps: r.nfse.idDps });

  // Cliente que devolve o resultado do reenvio, como o real faz.
  const cliente = Object.assign(Object.create(falso), {
    replayPendingEvents: async () => [
      { id: `emission:${r.nfse.idDps}`, status: "success_emission", emission: r.nfse },
    ],
  });
  const { deps } = preparar(repo, { cliente });
  await reenviarPendentes(deps);
  assert.equal(repo.tabela.get("n1").situacao, "autorizada");
  assert.equal(repo.tabela.get("n1").chave, r.nfse.chaveAcesso);
});

test("motivoDoErro: erro passageiro não vira recusa", () => {
  assert.equal(motivoDoErro(new Error("socket hang up")), null);
});

test("erro ao gravar uma nota já autorizada nunca vira recusa: o reconciliar termina", async () => {
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const { deps } = preparar(repo);
  const autorizarDeVerdade = repo.autorizar;
  repo.autorizar = async () => {
    throw new Error("banco caiu");
  };
  await ciclo(deps);
  assert.equal(repo.tabela.get("n1").situacao, "na_fila");
  assert.match(repo.tabela.get("n1").provedor_ref, /^DPS/);

  repo.autorizar = autorizarDeVerdade;
  repo.tabela.get("n1").enviada_em = new Date(Date.now() - (MINUTOS_SEM_RESPOSTA + 1) * 60_000);
  await reconciliar(deps);
  assert.equal(repo.tabela.get("n1").situacao, "autorizada");
});

test("CNPJ com dígito errado: a validação recusa antes e não gasta número de DPS", async () => {
  const repo = repositorioEmMemoria({
    empresa: { ...EMPRESA, documento: "22333444000155" },
    notas: [{ id: "n1" }],
  });
  const { deps } = preparar(repo);
  await ciclo(deps);
  assert.equal(repo.tabela.get("n1").situacao, "recusada");
  assert.match(repo.tabela.get("n1").motivo_recusa, /CNPJ/);
  assert.equal(repo.tabela.get("n1").provedor_ref, null, "nenhum número de DPS foi gravado");
  assert.equal(await repo.proximoDps("22333444000155", SERIE), 1);
});

test("certificado da Lócus fora do cofre: problema nosso, a nota espera na fila", async () => {
  const { SemProcuradora } = await import("../js/clientes.js");
  const repo = repositorioEmMemoria({ empresa: EMPRESA, notas: [{ id: "n1" }] });
  const { deps } = preparar(repo);
  deps.obterCliente = async () => {
    throw new SemProcuradora();
  };
  await ciclo(deps);
  assert.equal(repo.tabela.get("n1").situacao, "na_fila");
  assert.equal(repo.tabela.get("n1").provedor_ref, null);
});
