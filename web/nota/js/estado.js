/**
 * O que o Lócus Nota sabe sobre quem está logado: perfil, empresas de que faz parte,
 * quais delas usam o Nota, a empresa aberta, a assinatura e os dados fiscais dela.
 */
import { db } from "./banco.js";
import { carregarAutorizacao } from "./procuracao.js";

/**
 * @typedef {import("../../tipos").PontoPerfil} Perfil
 * @typedef {import("../../tipos").PontoMembro} Membro
 * @typedef {import("../../tipos").NotaAssinatura} NotaAssinatura
 * @typedef {import("../../tipos").NotaEmpresa} NotaEmpresa
 */

export const estado = {
  /** @type {Perfil | null} */
  perfil: null,
  /** Todas as empresas da pessoa (inclusive as que só usam o Ponto). */
  /** @type {Membro[]} */
  contas: [],
  /** Assinaturas do Nota, uma por empresa que já usa o Nota. */
  /** @type {NotaAssinatura[]} */
  assinaturas: [],
  /** @type {Membro | null} */
  conta: null,
  /** @type {NotaAssinatura | null} */
  assinatura: null,
  /** @type {NotaEmpresa | null} */
  empresa: null,
  /** Certificado próprio ou procuração para a Lócus emitir (procuracao.js). */
  /** @type {import("./procuracao.js").Autorizacao | null} */
  autorizacao: null,
  /**
   * A empresa já pode pedir nota de verdade? Antes do lançamento só a empresa do piloto pode
   * (chave no banco: ecossistema.nota_lancamento e nota_pode_emitir).
   */
  emissaoAberta: false,
  /**
   * Notas que ainda dá para pedir (ecossistema.nota_saldo): 1 grátis + pacotes − notas pedidas.
   * null = não deu para ler agora (aí o app não diz que acabou).
   */
  /** @type {number | null} */
  saldo: null,
};

const CHAVE_CONTA = "locus-nota-conta";

/** Carrega perfil, empresas e a empresa aberta. */
export async function carregarEstado() {
  const {
    data: { session },
  } = await db().auth.getSession();
  if (!session) {
    estado.perfil = null;
    return;
  }
  const [perfil, membros, assinaturas] = await Promise.all([
    db()
      .from("perfis")
      .select("id, nome, email, telefone, trocar_senha, cpf")
      .eq("id", session.user.id)
      .single(),
    db()
      .from("conta_membros")
      .select("conta_id, papel, contas(razao_social, nome_fantasia, documento)")
      .eq("usuario_id", session.user.id),
    db().from("assinaturas").select("conta_id, plano, situacao, teste_ate").eq("produto", "nota"),
  ]);
  if (perfil.error) throw perfil.error;
  if (membros.error) throw membros.error;
  if (assinaturas.error) throw assinaturas.error;
  estado.perfil = perfil.data;
  estado.contas = /** @type {Membro[]} */ (/** @type {unknown} */ (membros.data ?? []));
  estado.assinaturas = assinaturas.data ?? [];

  const comNota = contasComNota();
  let salva = null;
  try {
    salva = localStorage.getItem(CHAVE_CONTA);
  } catch (_) {
    /* sem armazenamento: abre a primeira empresa */
  }
  estado.conta = comNota.find((c) => c.conta_id === salva) ?? comNota[0] ?? null;
  await carregarEmpresa();
}

/** Empresas da pessoa que já usam o Lócus Nota. */
export function contasComNota() {
  return estado.contas.filter((c) => estado.assinaturas.some((a) => a.conta_id === c.conta_id));
}

/** Busca a assinatura e os dados fiscais da empresa aberta. */
export async function carregarEmpresa() {
  estado.assinatura = null;
  estado.empresa = null;
  estado.autorizacao = null;
  estado.emissaoAberta = false;
  estado.saldo = null;
  if (!estado.conta) return;
  const id = estado.conta.conta_id;
  estado.assinatura = estado.assinaturas.find((a) => a.conta_id === id) ?? null;
  const [empresa, autorizacao, aberta] = await Promise.all([
    db().from("nota_empresas").select("*").eq("conta_id", id).maybeSingle(),
    carregarAutorizacao(id),
    db().rpc("nota_pode_emitir", { p_conta: id }),
  ]);
  if (empresa.error) throw empresa.error;
  estado.empresa = empresa.data;
  estado.autorizacao = autorizacao;
  // Sem resposta do banco, fica fechada: melhor não deixar pedir do que deixar a nota parada.
  estado.emissaoAberta = !aberta.error && aberta.data === true;
  await carregarSaldo();
}

/** Atualiza o saldo de notas da empresa aberta (depois de pedir uma nota, por exemplo). */
export async function carregarSaldo() {
  if (!estado.conta) return;
  const { data, error } = await db().rpc("nota_saldo", { p_conta: estado.conta.conta_id });
  estado.saldo = !error && typeof data === "number" ? data : null;
}

/** As notas do saldo acabaram (de verdade, não por falha ao ler). */
export function semSaldo() {
  return estado.saldo !== null && estado.saldo <= 0;
}

/**
 * Troca a empresa aberta (para quem emite por mais de uma).
 * @param {string} contaId
 */
export async function trocarConta(contaId) {
  estado.conta = contasComNota().find((c) => c.conta_id === contaId) ?? estado.conta;
  try {
    localStorage.setItem(CHAVE_CONTA, contaId);
  } catch (_) {
    /* sem armazenamento: vale só nesta visita */
  }
  await carregarEmpresa();
}

/** Dono ou gerente da empresa aberta. */
export function ehGestor() {
  return estado.conta?.papel === "dono" || estado.conta?.papel === "gerente";
}

/** Empresa no plano Empresa (emite nota de produto). */
export function planoEmpresa() {
  return estado.assinatura?.plano === "empresa";
}

/** Nome curto da empresa aberta. */
export function nomeDaEmpresa() {
  const c = estado.conta?.contas;
  return c?.nome_fantasia || c?.razao_social || "";
}

/** Id da empresa aberta (vazio se não houver). */
export function contaId() {
  return estado.conta?.conta_id ?? "";
}
