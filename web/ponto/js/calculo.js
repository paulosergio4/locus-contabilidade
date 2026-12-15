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

/* -------------------------------------------------------------- espelho -- */

/**
 * @typedef {{ tipo: "incluir" | "desconsiderar", horario: string | null, marcacao_id: string | null,
 *   situacao: "pendente" | "aprovado" | "recusado" }} Ajuste
 * @typedef {{ id?: string, marcado_em: string }} BatidaComId
 * @typedef {{ marcado_em: string, ajuste: boolean, id: string | null }} BatidaDoEspelho
 *   id: a batida original (para pedir "essa batida está errada"); null quando veio de ajuste.
 * @typedef {{ dia: string, batidas: BatidaDoEspelho[], trabalhado: number, previsto: number,
 *   saldo: number, falta: boolean, semPar: boolean }} DiaDoEspelho
 *   semPar: dia que já passou com número ímpar de batidas (uma entrada sem saída, ou uma a mais).
 * @typedef {{ trabalhado: number, previsto: number, saldo: number, extras: number, devidas: number,
 *   faltas: number }} TotaisDoEspelho
 */

/**
 * Todos os dias de um mês: (2026, 2) → ["2026-02-01", ..., "2026-02-28"].
 * @param {number} ano
 * @param {number} mes 1 a 12
 */
export function diasDoMes(ano, mes) {
  const total = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const prefixo = `${ano}-${String(mes).padStart(2, "0")}`;
  return Array.from({ length: total }, (_, i) => `${prefixo}-${String(i + 1).padStart(2, "0")}`);
}

/**
 * Minutos com sinal para "HH:MM": 465 → "07:45", -90 → "-01:30".
 * @param {number} minutos
 */
export function horasMinutos(minutos) {
  const m = Math.round(minutos);
  const abs = Math.abs(m);
  const texto = `${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
  return m < 0 ? `-${texto}` : texto;
}

/**
 * Espelho de ponto do mês de um funcionário.
 * - Batidas originais nunca somem: as desconsideradas por ajuste aprovado só deixam de contar.
 * - Ajuste "incluir" aprovado entra como batida marcada de ajuste.
 * - Dia passado com número ímpar de batidas fica marcado (semPar): os pares saem trocados
 *   e as horas erradas. O espelho avisa e oferece o ajuste.
 * - Saldo do dia = trabalhado - previsto. Dias futuros não contam. Hoje conta só o que já foi feito.
 * Dias antes do início (admissão ou cadastro) não contam como falta.
 * @param {{ ano: number, mes: number, escala: Escala | null, batidas: BatidaComId[], ajustes: Ajuste[],
 *   hoje?: Date, inicio?: string | null }} dados
 * @returns {{ dias: DiaDoEspelho[], totais: TotaisDoEspelho }}
 */
export function espelhoDoMes({ ano, mes, escala, batidas, ajustes, hoje = new Date(), inicio = null }) {
  const aprovados = ajustes.filter((a) => a.situacao === "aprovado");
  const fora = new Set(aprovados.filter((a) => a.tipo === "desconsiderar").map((a) => a.marcacao_id));
  /** @type {BatidaDoEspelho[]} */
  const todas = [
    ...batidas
      .filter((b) => !fora.has(b.id ?? ""))
      .map((b) => ({ marcado_em: b.marcado_em, ajuste: false, id: b.id ?? null })),
    ...aprovados
      .filter((a) => a.tipo === "incluir" && a.horario)
      .map((a) => ({ marcado_em: /** @type {string} */ (a.horario), ajuste: true, id: null })),
  ].sort((a, b) => a.marcado_em.localeCompare(b.marcado_em));

  const diaDeHoje = diaBR(hoje);
  const dias = diasDoMes(ano, mes)
    .filter((dia) => dia <= diaDeHoje && (!inicio || dia >= inicio.slice(0, 10)))
    .map((dia) => {
      const doDia = todas.filter((b) => diaBR(b.marcado_em) === dia);
      // Turno aberto em dia passado não conta até a meia-noite: sem saída, só soma os pares fechados.
      const fechadas = dia < diaDeHoje && doDia.length % 2 === 1 ? doDia.slice(0, -1) : doDia;
      const trabalhado = minutosTrabalhados(fechadas, hoje);
      const previsto = escala && trabalhaNoDia(escala, dia) && dia < diaDeHoje ? jornadaPrevista(escala) : 0;
      return {
        dia,
        batidas: doDia,
        trabalhado,
        previsto,
        saldo: previsto || dia < diaDeHoje ? trabalhado - previsto : 0,
        falta: previsto > 0 && doDia.length === 0,
        semPar: dia < diaDeHoje && doDia.length % 2 === 1,
      };
    });

  const totais = dias.reduce(
    (t, d) => ({
      trabalhado: t.trabalhado + d.trabalhado,
      previsto: t.previsto + d.previsto,
      saldo: t.saldo + d.saldo,
      extras: t.extras + Math.max(0, d.saldo),
      devidas: t.devidas + Math.max(0, -d.saldo),
      faltas: t.faltas + (d.falta ? 1 : 0),
    }),
    { trabalhado: 0, previsto: 0, saldo: 0, extras: 0, devidas: 0, faltas: 0 },
  );
  return { dias, totais };
}

/**
 * Planilha (CSV com ponto e vírgula, como o Excel brasileiro abre) com as horas do mês para a folha.
 * @param {string} competencia AAAA-MM
 * @param {Array<{ nome: string, cpf: string, totais: TotaisDoEspelho }>} linhas
 */
export function csvDaFolha(competencia, linhas) {
  /** @param {string} v */
  const celula = (v) => (/[;"\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  const cabecalho = [
    "Competência",
    "Funcionário",
    "CPF",
    "Previstas",
    "Trabalhadas",
    "Extras",
    "Devidas",
    "Saldo",
    "Faltas",
  ];
  const corpo = linhas.map(({ nome, cpf, totais: t }) =>
    [
      competencia,
      nome,
      cpf,
      horasMinutos(t.previsto),
      horasMinutos(t.trabalhado),
      horasMinutos(t.extras),
      horasMinutos(t.devidas),
      horasMinutos(t.saldo),
      String(t.faltas),
    ]
      .map(celula)
      .join(";"),
  );
  return [cabecalho.join(";"), ...corpo].join("\r\n");
}
