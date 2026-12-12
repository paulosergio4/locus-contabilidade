/**
 * O que o app sabe sobre quem está logado: perfil, empresas (contas) de que faz
 * parte, qual empresa está aberta e o papel dentro dela.
 */
import { db } from "./banco.js";

/**
 * @typedef {import("../../tipos").PontoPerfil} PontoPerfil
 * @typedef {import("../../tipos").PontoMembro} PontoMembro
 * @typedef {import("../../tipos").PontoFuncionario} PontoFuncionario
 */

export const estado = {
  /** @type {PontoPerfil | null} */
  perfil: null,
  /** @type {PontoMembro[]} */
  contas: [],
  /** @type {PontoMembro | null} */
  conta: null,
  /** Cadastro de funcionário de quem está logado na empresa aberta (se houver). */
  /** @type {PontoFuncionario | null} */
  eu: null,
};

const CHAVE_CONTA = "locus-ponto-conta";

/** Carrega perfil, empresas e o cadastro de funcionário de quem está logado. */
export async function carregarEstado() {
  const {
    data: { session },
  } = await db().auth.getSession();
  if (!session) {
    estado.perfil = null;
    return;
  }
  const [perfil, membros] = await Promise.all([
    db()
      .from("perfis")
      .select("id, nome, email, telefone, trocar_senha, cpf")
      .eq("id", session.user.id)
      .single(),
    db()
      .from("conta_membros")
      .select("conta_id, papel, contas(razao_social, nome_fantasia, documento)")
      .eq("usuario_id", session.user.id),
  ]);
  if (perfil.error) throw perfil.error;
  if (membros.error) throw membros.error;
  estado.perfil = perfil.data;
  estado.contas = /** @type {PontoMembro[]} */ (/** @type {unknown} */ (membros.data ?? []));

  let salva = null;
  try {
    salva = localStorage.getItem(CHAVE_CONTA);
  } catch (_) {
    /* sem armazenamento: abre a primeira empresa */
  }
  estado.conta = estado.contas.find((c) => c.conta_id === salva) ?? estado.contas[0] ?? null;
  await carregarEu();
}

/** Busca o cadastro de funcionário de quem está logado na empresa aberta. */
async function carregarEu() {
  estado.eu = null;
  if (!estado.conta || !estado.perfil) return;
  const { data, error } = await db()
    .from("ponto_funcionarios")
    .select("id, conta_id, usuario_id, nome, cpf, escala_id, admissao, ativo, convite_codigo")
    .eq("conta_id", estado.conta.conta_id)
    .eq("usuario_id", estado.perfil.id)
    .maybeSingle();
  if (error) throw error;
  estado.eu = data;
}

/**
 * Troca a empresa aberta (para quem trabalha em mais de uma).
 * @param {string} contaId
 */
export async function trocarConta(contaId) {
  estado.conta = estado.contas.find((c) => c.conta_id === contaId) ?? estado.conta;
  try {
    localStorage.setItem(CHAVE_CONTA, contaId);
  } catch (_) {
    /* sem armazenamento: vale só nesta visita */
  }
  await carregarEu();
}

/** Dono ou gerente da empresa aberta. */
export function ehGestor() {
  return estado.conta?.papel === "dono" || estado.conta?.papel === "gerente";
}

/** Nome curto da empresa aberta. */
export function nomeDaEmpresa() {
  const c = estado.conta?.contas;
  return c?.nome_fantasia || c?.razao_social || "";
}
