/**
 * Um cliente da API nacional da NFS-e por empresa, porque cada empresa assina e se
 * conecta (mTLS) com o próprio certificado A1. Os clientes ficam guardados enquanto o
 * emissor roda, para não abrir o certificado a cada nota.
 *
 * A numeração da DPS e as pendências de reenvio ficam no banco (não na memória), para
 * sobreviverem a uma queda ou reinício do emissor.
 */
import { NfseClient } from "open-nfse";
import { decifrar } from "./cofre.js";

/** Campos de data que o JSON transforma em texto e precisam voltar a ser Date. */
const DATAS = ["firstAttemptAt", "lastAttemptAt", "notBefore"];

/**
 * Pendências de reenvio de uma empresa, gravadas no banco.
 * @param {import("./banco.js").Repositorio} repo
 * @param {string} contaId
 * @returns {import("open-nfse").RetryStore}
 */
export function pendenciasNoBanco(repo, contaId) {
  return {
    async save(entrada) {
      await repo.salvarPendente(contaId, entrada.id, entrada);
    },
    async list() {
      const linhas = await repo.listarPendentes(contaId);
      return linhas.map(({ conteudo }) => {
        const e = { ...conteudo };
        for (const campo of DATAS) if (e[campo]) e[campo] = new Date(e[campo]);
        return e;
      });
    },
    async delete(id) {
      await repo.apagarPendente(id);
    },
  };
}

/**
 * Numeração da DPS no banco: atômica por CNPJ e série.
 * @param {import("./banco.js").Repositorio} repo
 * @returns {import("open-nfse").DpsCounter}
 */
export function numeracaoNoBanco(repo) {
  return {
    async next({ emitenteCnpj, serie }) {
      return String(await repo.proximoDps(emitenteCnpj, serie));
    },
  };
}

/**
 * @typedef {Pick<NfseClient, "emitir" | "cancelar" | "replayPendingEvents" | "fetchByChave"
 *   | "fetchDpsStatus" | "existsDpsStatus" | "gerarDanfse" | "close">} ClienteNfse
 * Só o que o emissor usa. O cliente falso da biblioteca (open-nfse/testing) tem a mesma forma.
 */

/**
 * O cliente da API de uma empresa e quem assina por ela.
 * @typedef {object} Emissora
 * @property {ClienteNfse} cliente
 * @property {string | null} procuradora CPF/CNPJ da procuradora quando a nota sai por procuração;
 *   null quando a empresa usa o próprio certificado
 */

/**
 * Cria a função que devolve o cliente de cada empresa. Ordem:
 *   1. a empresa tem certificado próprio no cofre → usa o dela;
 *   2. senão, se ela autorizou a Lócus (procuração informada ou confirmada) → usa o
 *      certificado da procuradora (Lócus Tecnologia);
 *   3. senão → SemAutorizacao (a nota é recusada com o passo a passo).
 * @param {{ repo: import("./banco.js").Repositorio, chaveCofre: Buffer,
 *   ambiente: import("open-nfse").Ambiente, layout: "nt004" | "nt009" }} opcoes
 * @returns {{ obter: (contaId: string) => Promise<Emissora>, fecharTodos: () => Promise<void> }}
 */
export function criarClientes({ repo, chaveCofre, ambiente, layout }) {
  /** @type {Map<string, Emissora>} */
  const abertas = new Map();

  /**
   * @param {string} contaId
   * @param {{ documento: string, pfx_cifrado: string, senha_cifrada: string }} cofre
   */
  const abrir = (contaId, cofre) =>
    new NfseClient({
      layout,
      ambiente,
      certificado: {
        pfx: decifrar(chaveCofre, cofre.pfx_cifrado, cofre.documento),
        password: decifrar(chaveCofre, cofre.senha_cifrada, cofre.documento).toString("utf8"),
      },
      dpsCounter: numeracaoNoBanco(repo),
      retryStore: pendenciasNoBanco(repo, contaId),
      timeoutMs: 60_000,
    });

  return {
    async obter(contaId) {
      const pronta = abertas.get(contaId);
      if (pronta) return pronta;

      /** @type {Emissora} */
      let emissora;
      const proprio = await repo.lerCofre(contaId);
      if (proprio) {
        emissora = { cliente: abrir(contaId, { ...proprio, documento: proprio.cnpj }), procuradora: null };
      } else {
        const situacao = await repo.situacaoProcuracao(contaId);
        if (situacao !== "informada" && situacao !== "confirmada") throw new SemAutorizacao();
        const procuradora = await repo.lerCofreProcuradora();
        if (!procuradora) throw new SemProcuradora();
        emissora = { cliente: abrir(contaId, procuradora), procuradora: procuradora.documento };
      }
      abertas.set(contaId, emissora);
      return emissora;
    },
    async fecharTodos() {
      await Promise.all([...abertas.values()].map((e) => e.cliente.close()));
      abertas.clear();
    },
  };
}

/** A empresa não tem certificado próprio e ainda não autorizou a Lócus (procuração). */
export class SemAutorizacao extends Error {
  constructor() {
    super(
      "Falta autorizar a Lócus a emitir suas notas. Abra Conta → Autorizar a Lócus e siga o passo a passo.",
    );
    this.name = "SemAutorizacao";
  }
}

/** Problema da Lócus, não do cliente: o certificado da procuradora não foi guardado no servidor. */
export class SemProcuradora extends Error {
  constructor() {
    super(
      "O certificado da Lócus (procuradora) não está no cofre. Rode: npm run guardar-certificado -- --procuradora",
    );
    this.name = "SemProcuradora";
  }
}
