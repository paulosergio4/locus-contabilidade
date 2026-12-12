/**
 * Contas do Lócus Ponto: horas trabalhadas, nome de cada batida, escala do dia e situação
 * do funcionário. Funções puras, sem navegador nem banco, testadas em
 * testes/unidade/ponto-calculo.test.js.
 *
 * Os horários do banco vêm em UTC; aqui tudo é mostrado no horário de Brasília.
 */

const FUSO = "America/Sao_Paulo";
const HORA = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
const DIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Nome de cada batida do dia, na ordem. Da quinta em diante vira "Batida extra". */
const NOMES_BATIDA = ["Entrada", "Saída para o intervalo", "Volta do intervalo", "Saída"];

/**
 * @typedef {{ marcado_em: string }} Batida
 * @typedef {{ tipo: "semanal" | "12x36", entrada: string, saida: string, intervalo_minutos: number,
 *   dias_semana: number[], inicio_ciclo: string | null }} Escala
 * @typedef {"folga" | "aguardando" | "atrasado" | "trabalhando" | "intervalo" | "saiu" | "ausente"} Situacao
 */

/**
 * Hora de Brasília de um horário do banco: "2026-12-12T11:05:00Z" → "08:05".
 * @param {string | Date} momento
 */
export function horaBR(momento) {
  return HORA.format(new Date(momento));
}

/**
 * Data de Brasília (AAAA-MM-DD) de um momento. Usada para saber "o dia" da batida.
 * @param {string | Date} momento
 */
export function diaBR(momento) {
  return DIA.format(new Date(momento));
}

/**
 * Minutos para texto curto: 465 → "7h45", 30 → "30 min", 0 → "0 min".
 * @param {number} minutos
 */
export function duracao(minutos) {
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const resto = m % 60;
  return resto ? `${h}h${String(resto).padStart(2, "0")}` : `${h}h`;
}

/**
 * Nome da batida pela posição no dia (0 = primeira).
 * @param {number} posicao
 */
export function nomeDaBatida(posicao) {
  return NOMES_BATIDA[posicao] ?? "Batida extra";
}

/**
 * Minutos trabalhados no dia: soma os pares entrada → saída.
 * Se a última entrada ainda não teve saída, conta até `agora`.
 * @param {Batida[]} batidas do mesmo dia, em qualquer ordem
 * @param {Date} [agora]
 */
export function minutosTrabalhados(batidas, agora = new Date()) {
  const tempos = batidas.map((b) => new Date(b.marcado_em).getTime()).sort((a, b) => a - b);
  let total = 0;
  for (let i = 0; i < tempos.length; i += 2) {
    const fim = tempos[i + 1] ?? agora.getTime();
    total += Math.max(0, fim - tempos[i]);
  }
  return Math.round(total / 60000);
}

/**
 * "08:00" → 480 (minutos desde a meia-noite).
 * @param {string} hora
 */
export function minutosDoDia(hora) {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Minutos previstos de trabalho num dia da escala (sem o intervalo).
 * Turno que passa da meia-noite (ex.: 19h às 7h) é contado certo.
 * @param {Escala} escala
 */
export function jornadaPrevista(escala) {
  let minutos = minutosDoDia(escala.saida) - minutosDoDia(escala.entrada);
  if (minutos <= 0) minutos += 24 * 60;
  return Math.max(0, minutos - (escala.intervalo_minutos ?? 0));
}

/**
 * A escala manda trabalhar neste dia?
 * Semanal: olha o dia da semana. 12x36: trabalha um dia sim, um dia não, a partir do início do ciclo.
 * @param {Escala} escala
 * @param {string} dia AAAA-MM-DD
 */
export function trabalhaNoDia(escala, dia) {
  const data = new Date(`${dia}T12:00:00Z`);
  if (escala.tipo === "12x36") {
    if (!escala.inicio_ciclo) return false;
    const inicio = new Date(`${escala.inicio_ciclo}T12:00:00Z`);
    const dias = Math.round((data.getTime() - inicio.getTime()) / 86400000);
    return dias % 2 === 0;
  }
  return escala.dias_semana.includes(data.getUTCDay());
}

/**
 * Situação do funcionário agora, para o painel do gestor.
 * Tolerância de 10 minutos para atraso (CLT, art. 58, § 1º).
 * @param {{ escala: Escala | null, batidas: Batida[], agora?: Date }} dados batidas só de hoje
 * @returns {{ situacao: Situacao, atrasoMinutos: number }}
 */
export function situacaoAgora({ escala, batidas, agora = new Date() }) {
  const n = batidas.length;
  if (n > 0) {
    if (n % 2 === 1) return { situacao: "trabalhando", atrasoMinutos: 0 };
    return { situacao: n === 2 ? "intervalo" : "saiu", atrasoMinutos: 0 };
  }
  if (!escala || !trabalhaNoDia(escala, diaBR(agora))) return { situacao: "folga", atrasoMinutos: 0 };
  const agoraMin = minutosDoDia(horaBR(agora));
  const atraso = agoraMin - minutosDoDia(escala.entrada);
  if (atraso <= 10) return { situacao: "aguardando", atrasoMinutos: 0 };
  if (agoraMin >= minutosDoDia(escala.saida) && minutosDoDia(escala.saida) > minutosDoDia(escala.entrada)) {
    return { situacao: "ausente", atrasoMinutos: 0 };
  }
  return { situacao: "atrasado", atrasoMinutos: atraso };
}

/**
 * Esconde o meio do CPF no comprovante: "12345678901" → "123.***.***-01".
 * @param {string} cpf
 */
export function cpfMascarado(cpf) {
  const d = String(cpf ?? "").replace(/\D/g, "");
  if (d.length !== 11) return "";
  return `${d.slice(0, 3)}.***.***-${d.slice(9)}`;
}
