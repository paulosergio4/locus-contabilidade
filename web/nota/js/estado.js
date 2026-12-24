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
 * @typedef {import("../../tipos").NotaPacote} NotaPacote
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
  /** Notas que a empresa ainda pode emitir (pacotes pagos menos notas pedidas). */
  saldo: 0,
  /** Pacotes da empresa, do mais novo para o mais velho. */
  /** @type {NotaPacote[]} */
  pacotes: [],
  /** Certificado próprio ou procuração para a Lócus emitir (procuracao.js). */
  /** @type {import("./procuracao.js").Autorizacao | null} */
  autorizacao: null,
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
  if (!estado.conta) return;
  const id = estado.conta.conta_id;
  estado.assinatura = estado.assinaturas.find((a) => a.conta_id === id) ?? null;
  const [empresa, autorizacao] = await Promise.all([
    db().from("nota_empresas").select("*").eq("conta_id", id).maybeSingle(),
    carregarAutorizacao(id),
    carregarSaldo(),
  ]);
  if (empresa.error) throw empresa.error;
  estado.empresa = empresa.data;
  estado.autorizacao = autorizacao;
}

/** Busca de novo o saldo de notas e os pacotes da empresa aberta. */
export async function carregarSaldo() {
  estado.saldo = 0;
  estado.pacotes = [];
  if (!estado.conta) return;
  const id = estado.conta.conta_id;
  const [saldo, pacotes] = await Promise.all([
    db().rpc("nota_saldo", { p_conta: id }),
    db()
      .from("nota_pacotes")
      .select("id, conta_id, origem, notas, valor_centavos, situacao, link_pagamento, criado_em, pago_em")
      .eq("conta_id", id)
      .order("criado_em", { ascending: false })
      .limit(20),
  ]);
  if (saldo.error) throw saldo.error;
  if (pacotes.error) throw pacotes.error;
  estado.saldo = Number(saldo.data) || 0;
  estado.pacotes = /** @type {NotaPacote[]} */ (pacotes.data ?? []);
}

/** Pacote comprado que ainda espera o pagamento (para mostrar o link de pagar). */
export function pacoteAguardando() {
  return estado.pacotes.find((p) => p.situacao === "aguardando" && p.link_pagamento) ?? null;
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
