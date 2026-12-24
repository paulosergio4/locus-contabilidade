/**
 * Contas do Lócus Nota: total da nota, resumo do mês, limite do MEI, saldo de notas e textos
 * prontos (resumo da nota e mensagem do WhatsApp). Funções puras, sem navegador nem
 * banco, testadas em testes/unidade/nota-calculo.test.js.
 */
import { reais } from "../../compartilhado/js/formatos.js";

const FUSO = "America/Sao_Paulo";
const DIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Limite de faturamento do MEI por ano (R$ 81 mil), em centavos. */
export const LIMITE_MEI_CENTAVOS = 8_100_000;

/**
 * @typedef {{ descricao: string, quantidade: number, valor_unitario_centavos: number,
 *   servico_codigo?: string | null, ncm?: string | null, unidade?: string }} ItemNota
 * @typedef {{ nome?: string, documento?: string, email?: string | null, telefone?: string | null }} Tomador
 * @typedef {"na_fila" | "autorizada" | "recusada" | "cancelando" | "cancelada"} SituacaoNota
 * @typedef {{ situacao: SituacaoNota, valor_centavos: number, pedida_em: string, competencia?: string }} NotaResumo
 */

/**
 * Pacotes à venda (iguais a ecossistema_privado.nota_pacote_oferta no banco).
 * O "50" é para quem emite mais, como as empresas fora do MEI.
 */
export const PACOTES = /** @type {const} */ ({
  10: { tipo: "10", notas: 10, valor_centavos: 2990 },
  50: { tipo: "50", notas: 50, valor_centavos: 7990 },
});

/**
 * Texto do botão de compra: "Comprar 10 notas por R$ 29,90".
 * @param {"10" | "50"} tipo
 */
export function textoComprar(tipo) {
  const p = PACOTES[tipo];
  return `Comprar ${p.notas} notas por ${reais(p.valor_centavos)}`;
}

/**
 * Pacote que aparece primeiro: o de 50 para empresa fora do MEI, o de 10 para o MEI.
 * @param {string | null | undefined} plano
 * @returns {"10" | "50"}
 */
export function pacoteSugerido(plano) {
  return plano === "empresa" ? "50" : "10";
}

/**
 * Saldo em palavras: "Nenhuma nota", "1 nota", "7 notas".
 * @param {number | null | undefined} saldo
 */
export function notasEmTexto(saldo) {
  const n = Math.max(0, Number(saldo) || 0);
  if (n === 0) return "Nenhuma nota";
  return n === 1 ? "1 nota" : `${n} notas`;
}

/**
 * Situação do saldo para os avisos: acabou (0 ou menos), ultima (1), pouco (2 ou 3), ok.
 * @param {number | null | undefined} saldo
 * @returns {"acabou" | "ultima" | "pouco" | "ok"}
 */
export function nivelDoSaldo(saldo) {
  const n = Number(saldo) || 0;
  if (n <= 0) return "acabou";
  if (n === 1) return "ultima";
  return n <= 3 ? "pouco" : "ok";
}

/**
 * Soma da nota em centavos (o banco faz a mesma conta e é ele quem vale).
 * @param {ItemNota[]} itens
 */
export function totalDosItens(itens) {
  return itens.reduce(
    (soma, i) => soma + Math.round(Number(i.quantidade) * Number(i.valor_unitario_centavos)),
    0,
  );
}

/**
 * Dia de Brasília (AAAA-MM-DD) de um momento.
 * @param {string | Date} momento
 */
export function diaBR(momento) {
  return DIA.format(new Date(momento));
}

/**
 * Primeiro instante do mês de Brasília, em ISO, para filtrar no banco.
 * @param {Date} [agora]
 */
export function inicioDoMes(agora = new Date()) {
  return new Date(`${diaBR(agora).slice(0, 7)}-01T00:00:00-03:00`).toISOString();
}

/**
 * Primeiro instante do ano de Brasília, em ISO.
 * @param {Date} [agora]
 */
export function inicioDoAno(agora = new Date()) {
  return new Date(`${diaBR(agora).slice(0, 4)}-01-01T00:00:00-03:00`).toISOString();
}

/**
 * Nota que conta como faturamento: emitida ou ainda na fila (recusada e cancelada não contam).
 * @param {{ situacao: SituacaoNota }} nota
 */
export function contaComoFaturada(nota) {
  return nota.situacao === "autorizada" || nota.situacao === "na_fila" || nota.situacao === "cancelando";
}

/**
 * Resumo de um conjunto de notas: quantas contam no plano e quanto foi faturado.
 * @param {NotaResumo[]} notas
 */
export function resumo(notas) {
  const validas = notas.filter((n) => n.situacao !== "recusada");
  return {
    quantidade: validas.length,
    faturado: notas.filter(contaComoFaturada).reduce((s, n) => s + n.valor_centavos, 0),
  };
}

/**
 * Quanto do limite anual do MEI já foi usado.
 * @param {number} faturadoNoAno centavos
 * @returns {{ percentual: number, falta: number, nivel: "ok" | "perto" | "passou" }}
 */
export function usoDoLimiteMei(faturadoNoAno) {
  const percentual = Math.round((faturadoNoAno / LIMITE_MEI_CENTAVOS) * 100);
  const falta = Math.max(0, LIMITE_MEI_CENTAVOS - faturadoNoAno);
  const nivel = faturadoNoAno > LIMITE_MEI_CENTAVOS ? "passou" : percentual >= 80 ? "perto" : "ok";
  return { percentual, falta, nivel };
}

/**
 * Texto e cor de cada situação da nota (cores das etiquetas do app: ok, due, bad, new).
 * @type {Record<SituacaoNota, [string, "ok" | "due" | "bad" | "new"]>}
 */
export const SITUACOES = {
  na_fila: ["Emitindo", "new"],
  autorizada: ["Emitida", "ok"],
  recusada: ["Não aceita", "bad"],
  cancelando: ["Cancelando", "due"],
  cancelada: ["Cancelada", "new"],
};

/**
 * Nome do tipo de nota em linguagem simples.
 * @param {"servico" | "produto"} tipo
 */
export function nomeDoTipo(tipo) {
  return tipo === "produto" ? "Nota de produto" : "Nota de serviço";
}

/**
 * Frase que resume a nota antes de emitir: "Nota de serviço para Joana, de R$ 100,00, por Corte."
 * @param {{ tipo: "servico" | "produto", tomador: Tomador, itens: ItemNota[] }} nota
 */
export function fraseDaNota(nota) {
  const para = nota.tomador.nome ? `para ${nota.tomador.nome}` : "para cliente sem CPF";
  const oQue = nota.itens
    .map((i) => (i.quantidade > 1 ? `${i.quantidade}x ${i.descricao}` : i.descricao))
    .join(", ");
  const por = nota.tipo === "produto" ? "pela venda de" : "por";
  return `${nomeDoTipo(nota.tipo)} ${para}, de ${reais(totalDosItens(nota.itens))}, ${por} ${oQue}.`;
}

/**
 * Pedido novo a partir de uma nota antiga ("emitir de novo"): mesmo cliente, mesmos itens.
 * @param {{ id: string, tipo: "servico" | "produto", cliente_id: string | null, tomador: Tomador,
 *   itens: ItemNota[], descricao: string | null }} nota
 */
export function pedidoDeNovo(nota) {
  return {
    tipo: nota.tipo,
    cliente_id: nota.cliente_id,
    tomador: { ...nota.tomador },
    itens: nota.itens.map((i) => ({ ...i })),
    descricao: nota.descricao,
    refeita_de: nota.id,
  };
}

/** Consulta pública oficial da NFS-e pela chave de acesso (vale para sempre, sem login). */
export const CONSULTA_NFSE = "https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=";

/**
 * Mensagem pronta para mandar a nota ao cliente pelo WhatsApp. Leva o link da consulta
 * pública do governo (o PDF fica num bucket privado, com link que vence em minutos).
 * @param {{ numero: string | null, valor_centavos: number, chave: string | null, tipo?: "servico" | "produto" }} nota
 * @param {string} empresa nome da empresa que emitiu
 */
export function mensagemDaNota(nota, empresa) {
  const numero = nota.numero ? ` nº ${nota.numero}` : "";
  const link =
    nota.chave && nota.tipo !== "produto"
      ? `\nConfira no site do governo: ${CONSULTA_NFSE}${nota.chave}`
      : "";
  return `Olá! Segue a nota fiscal${numero} de ${reais(nota.valor_centavos)}, emitida por ${empresa}.${link}`;
}

/**
 * Link do WhatsApp com a mensagem pronta (com ou sem número de destino).
 * @param {string} texto
 * @param {string | null} [telefone] só números, com DDD
 */
export function linkWhatsApp(texto, telefone) {
  const numero = String(telefone ?? "").replace(/\D/g, "");
  const destino = numero ? (numero.length <= 11 ? `55${numero}` : numero) : "";
  return `https://wa.me/${destino}?text=${encodeURIComponent(texto)}`;
}
