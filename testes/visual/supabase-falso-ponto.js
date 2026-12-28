// Supabase de mentira para o Lócus Ponto: tabelas do esquema "ecossistema" em memória.
// Usado só por testes/visual/telas-ponto.mjs. ?papel=dono, ?papel=funcionario ou ?papel=dono-bate
// (dona que também bate ponto) escolhe quem entra.
(function () {
  const papel = new URLSearchParams(location.search).get("papel") || "dono";
  const DONO = "d0000000-0000-0000-0000-000000000001";
  const FUNC = "f0000000-0000-0000-0000-000000000001";
  const CONTA = "c0000000-0000-0000-0000-000000000001";
  const uid = papel === "funcionario" ? FUNC : DONO;
  const id = () => crypto.randomUUID();
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const as = (h) => new Date(`${hoje}T${h}:00-03:00`).toISOString();
  const empresa = {
    razao_social: "Padaria Pão de Minas Ltda",
    nome_fantasia: "Pão de Minas",
    documento: "11222333000181",
  };

  const db = {
    perfis: [
      { id: DONO, nome: "Marta Dona", email: "marta@padaria.test", telefone: null, trocar_senha: false },
      { id: FUNC, nome: "Fábio Souza", email: "fabio@padaria.test", telefone: null, trocar_senha: false },
    ],
    conta_membros: [
      { conta_id: CONTA, usuario_id: DONO, papel: "dono", contas: empresa },
      { conta_id: CONTA, usuario_id: FUNC, papel: "funcionario", contas: empresa },
    ],
    assinaturas: [
      { conta_id: CONTA, produto: "ponto", plano: "inicial", situacao: "teste", teste_ate: "2027-01-11" },
    ],
    ponto_escalas: [
      {
        id: "e1",
        conta_id: CONTA,
        nome: "Comercial",
        tipo: "semanal",
        entrada: "07:00:00",
        saida: "16:00:00",
        intervalo_minutos: 60,
        dias_semana: [0, 1, 2, 3, 4, 5, 6],
        inicio_ciclo: null,
      },
    ],
    ponto_funcionarios: [
      {
        id: "p1",
        conta_id: CONTA,
        usuario_id: FUNC,
        nome: "Fábio Souza",
        cpf: "52998224725",
        escala_id: "e1",
        admissao: null,
        ativo: true,
        convite_codigo: null,
      },
      {
        id: "p2",
        conta_id: CONTA,
        usuario_id: null,
        nome: "Gina Lima",
        cpf: "11144477735",
        escala_id: "e1",
        admissao: null,
        ativo: true,
        convite_codigo: "K7M2Q9XA",
      },
    ],
    ponto_configuracoes: [
      {
        conta_id: CONTA,
        latitude: -19.22,
        longitude: -45,
        raio_metros: 200,
        permite_celular: true,
        exige_foto: false,
        permite_aparelho_fixo: false,
      },
    ],
    ponto_marcacoes: [
      {
        id: id(),
        conta_id: CONTA,
        funcionario_id: "p1",
        nsr: 1,
        marcado_em: as("07:02"),
        origem: "celular",
        fora_da_area: false,
        distancia_metros: 12,
        hash: "a".repeat(64),
      },
    ],
    ponto_espelhos: [],
    ponto_ajustes: [
      {
        id: "a1",
        conta_id: CONTA,
        funcionario_id: "p1",
        tipo: "incluir",
        horario: as("07:00"),
        motivo: "O celular descarregou",
        situacao: "pendente",
        criado_em: as("07:30"),
        ponto_funcionarios: { nome: "Fábio Souza" },
      },
    ],
  };
  if (papel === "dono-bate") {
    db.ponto_funcionarios.push({
      id: "p0",
      conta_id: CONTA,
      usuario_id: DONO,
      nome: "Marta Dona",
      cpf: "39053344705",
      escala_id: "e1",
      admissao: null,
      ativo: true,
      convite_codigo: null,
    });
  }
  // Dias anteriores do mês: jornada completa, com 1 hora extra em dias pares.
  const diaHoje = Number(hoje.slice(8));
  for (let d = 1; d < diaHoje; d += 1) {
    const dia = `${hoje.slice(0, 8)}${String(d).padStart(2, "0")}`;
    const saida = d % 2 ? "16:00" : "17:00";
    if (d === 3) continue; // um dia de falta
    // Dia 2: bateu duas vezes na entrada (batida sem par), para o aviso e o ajuste "batida errada".
    for (const h of d === 2
      ? ["07:00", "07:01", "11:00", "12:00", saida]
      : ["07:00", "11:00", "12:00", saida]) {
      db.ponto_marcacoes.push({
        id: id(),
        conta_id: CONTA,
        funcionario_id: "p1",
        nsr: 0,
        marcado_em: new Date(`${dia}T${h}:00-03:00`).toISOString(),
        origem: "celular",
        fora_da_area: false,
        distancia_metros: 8,
        hash: "d".repeat(64),
      });
    }
  }
  let nsr = 1;

  function consulta(tabela) {
    const filtros = [];
    let ordem = null,
      limite = null,
      modo = "lista",
      acao = null,
      carga = null,
      opcoesSelect = {};
    const q = {
      select(_c, o) {
        opcoesSelect = o || {};
        return q;
      },
      eq(c, v) {
        filtros.push((l) => String(l[c]) === String(v));
        return q;
      },
      in(c, vs) {
        filtros.push((l) => vs.includes(l[c]));
        return q;
      },
      lt(c, v) {
        filtros.push((l) => l[c] < v);
        return q;
      },
      gte(c, v) {
        filtros.push((l) => l[c] >= v);
        return q;
      },
      order(c, o) {
        ordem = [c, o && o.ascending === false ? -1 : 1];
        return q;
      },
      limit(n) {
        limite = n;
        return q;
      },
      single() {
        modo = "um";
        return q;
      },
      maybeSingle() {
        modo = "talvez";
        return q;
      },
      insert(v) {
        acao = "insert";
        carga = v;
        return q;
      },
      upsert(v) {
        acao = "insert";
        carga = v;
        return q;
      },
      then(ok, falha) {
        return Promise.resolve(executar()).then(ok, falha);
      },
    };
    function executar() {
      const linhas = db[tabela] || (db[tabela] = []);
      if (acao === "insert") {
        const extra =
          tabela === "ponto_funcionarios"
            ? { usuario_id: null, ativo: true, convite_codigo: "N3W8C0DE" }
            : {};
        const novas = (Array.isArray(carga) ? carga : [carga]).map((c) => ({ id: id(), ...extra, ...c }));
        linhas.push(...novas);
        return { data: modo === "lista" ? novas : novas[0], error: null };
      }
      let r = linhas.filter((l) => filtros.every((f) => f(l)));
      if (ordem) r = [...r].sort((a, b) => (a[ordem[0]] > b[ordem[0]] ? 1 : -1) * ordem[1]);
      if (limite) r = r.slice(0, limite);
      if (opcoesSelect.head) return { data: null, count: r.length, error: null };
      if (modo === "um")
        return r[0] ? { data: r[0], error: null } : { data: null, error: { message: "not found" } };
      if (modo === "talvez") return { data: r[0] || null, error: null };
      return { data: r, error: null, count: r.length };
    }
    return q;
  }

  window.supabase = {
    createClient() {
      return {
        from: consulta,
        rpc: async (nome, args) => {
          if (nome === "bater_ponto") {
            nsr += 1;
            const m = {
              id: id(),
              conta_id: CONTA,
              funcionario_id: "p1",
              nsr,
              marcado_em: new Date().toISOString(),
              origem: "celular",
              fora_da_area: false,
              distancia_metros: 5,
              hash: "b".repeat(64),
            };
            db.ponto_marcacoes.push(m);
            return { data: m, error: null };
          }
          if (nome === "assinar_espelho") {
            const e = {
              funcionario_id: "p1",
              competencia: args.p_competencia,
              assinado_em: new Date().toISOString(),
              hash: "c".repeat(64),
            };
            db.ponto_espelhos.push(e);
            return { data: e, error: null };
          }
          if (nome === "decidir_ajuste") {
            const a = db.ponto_ajustes.find((x) => x.id === args.p_ajuste);
            a.situacao = args.p_aprovar ? "aprovado" : "recusado";
            return { data: a, error: null };
          }
          return { data: null, error: null };
        },
        auth: {
          // ?sem-sessao simula um link de senha nova que não vale mais.
          getSession: async () => ({
            data: {
              session: new URLSearchParams(location.search).has("sem-sessao")
                ? null
                : { user: { id: uid, email: db.perfis.find((p) => p.id === uid)?.email } },
            },
          }),
          onAuthStateChange() {},
          signOut: async () => ({}),
          passkey: { list: async () => ({ data: [], error: null }) },
          // "senhaantiga" faz o mesmo erro do Supabase quando a senha nova é igual à de antes.
          updateUser: async ({ password }) =>
            password === "senhaantiga"
              ? { data: {}, error: { message: "New password should be different from the old password." } }
              : { data: {}, error: null },
        },
      };
    },
  };
})();
