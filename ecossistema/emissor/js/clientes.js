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
 * Cria a função que devolve o cliente de cada empresa, abrindo o certificado do cofre.
 * @param {{ repo: import("./banco.js").Repositorio, chaveCofre: Buffer,
 *   ambiente: import("open-nfse").Ambiente, layout: "nt004" | "nt009" }} opcoes
 * @returns {{ obter: (contaId: string) => Promise<ClienteNfse>, fecharTodos: () => Promise<void> }}
 */
export function criarClientes({ repo, chaveCofre, ambiente, layout }) {
  /** @type {Map<string, ClienteNfse>} */
  const abertos = new Map();

  return {
    async obter(contaId) {
      const pronto = abertos.get(contaId);
      if (pronto) return pronto;
      const cofre = await repo.lerCofre(contaId);
      if (!cofre) throw new SemCertificado();
      const cliente = new NfseClient({
        layout,
        ambiente,
        certificado: {
          pfx: decifrar(chaveCofre, cofre.pfx_cifrado, cofre.cnpj),
          password: decifrar(chaveCofre, cofre.senha_cifrada, cofre.cnpj).toString("utf8"),
        },
        dpsCounter: numeracaoNoBanco(repo),
        retryStore: pendenciasNoBanco(repo, contaId),
        timeoutMs: 60_000,
      });
      abertos.set(contaId, cliente);
      return cliente;
    },
    async fecharTodos() {
      await Promise.all([...abertos.values()].map((c) => c.close()));
      abertos.clear();
    },
  };
}

/** A empresa ainda não mandou o certificado A1. */
export class SemCertificado extends Error {
  constructor() {
    super("A empresa ainda não enviou o certificado digital A1. Envie em Conta, com a ajuda da Lócus.");
    this.name = "SemCertificado";
  }
}
