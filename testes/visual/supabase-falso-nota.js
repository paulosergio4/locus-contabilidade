// Supabase de mentira para o Lócus Nota: tabelas do esquema "ecossistema" em memória.
// Usado por testes/visual/telas-nota.mjs e pela demonstração (ferramentas/demo-nota.mjs).
// ?papel=mei, ?papel=empresa ou ?papel=novo (novo = acabou de criar o acesso e ainda não tem empresa).
// ?procuracao=nao_feita|informada|confirmada|recusada: situação da autorização para a Lócus emitir.
// ?saldo=0 (ou outro número): força o saldo de notas; ?aguardando=1: um pacote esperando pagamento.
// Sem parâmetro na URL, os dois valores também podem vir do localStorage (chaves "demo-papel" e
// "demo-procuracao"), que a barra da demonstração preenche.
(function () {
  const parametros = new URLSearchParams(location.search);
  /** @param {string} nome */
  const guardado = (nome) => {
    try {
      return localStorage.getItem(`demo-${nome}`);
    } catch {
      return null;
    }
  };
  const papel = parametros.get("papel") || guardado("papel") || "mei";
  const procuracao = parametros.get("procuracao") || guardado("procuracao") || "confirmada";
  const DONO = "d0000000-0000-0000-0000-000000000001";
  const CONTA = "c0000000-0000-0000-0000-000000000001";
  const id = () => crypto.randomUUID();
  const empresaMei = {
    razao_social: "Maria da Silva 52998224725",
    nome_fantasia: "Salão da Mari",
    documento: "11222333000181",
  };
  const empresaLoja = {
    razao_social: "Loja Bela Vista Ltda",
    nome_fantasia: "Loja Bela Vista",
    documento: "11222333000181",
  };
  const ehEmpresa = papel === "empresa";
  const agora = Date.now();
  const antes = (horas) => new Date(agora - horas * 3600 * 1000).toISOString();

  const db = {
    perfis: [
      {
        id: DONO,
        nome: "Mariana Silva",
        email: "mari@salao.test",
        telefone: null,
        trocar_senha: false,
        cpf: "52998224725",
      },
    ],
    conta_membros:
      papel === "novo"
        ? []
        : [
            {
              conta_id: CONTA,
              usuario_id: DONO,
              papel: "dono",
              contas: ehEmpresa ? empresaLoja : empresaMei,
            },
          ],
    assinaturas:
      papel === "novo"
        ? []
        : [
            {
              conta_id: CONTA,
              produto: "nota",
              plano: ehEmpresa ? "empresa" : "mei",
              situacao: "teste",
              teste_ate: "2027-01-11",
            },
          ],
    nota_empresas: [
      {
        conta_id: CONTA,
        regime: ehEmpresa ? "simples" : "mei",
        cnae: "9602501",
        atividade: "Cabeleireiros, manicure e pedicure",
        inscricao_municipal: null,
        inscricao_estadual: null,
        municipio: "Pompéu",
        municipio_ibge: "3152006",
        uf: "MG",
        servico_codigo: "06.01",
        servico_descricao: "Corte de cabelo",
        vende_produto: ehEmpresa,
      },
    ],
    nota_clientes: [
      {
        id: "cl1",
        conta_id: CONTA,
        nome: "Joana Ribeiro",
        documento: "52998224725",
        telefone: "37999990000",
        email: null,
      },
      {
        id: "cl2",
        conta_id: CONTA,
        nome: "Padaria Pão de Minas",
        documento: "11444777000161",
        telefone: null,
        email: "padaria@exemplo.test",
      },
    ],
    nota_itens: [
      {
        id: "it1",
        conta_id: CONTA,
        tipo: "servico",
        descricao: "Corte de cabelo",
        valor_centavos: 5000,
        servico_codigo: "06.01",
        ncm: null,
        unidade: "UN",
        ativo: true,
      },
      {
        id: "it2",
        conta_id: CONTA,
        tipo: "servico",
        descricao: "Escova",
        valor_centavos: 4000,
        servico_codigo: "06.01",
        ncm: null,
        unidade: "UN",
        ativo: true,
      },
      {
        id: "it3",
        conta_id: CONTA,
        tipo: "produto",
        descricao: "Shampoo 300 ml",
        valor_centavos: 2990,
        servico_codigo: null,
        ncm: "33051000",
        unidade: "UN",
        ativo: true,
      },
    ],
    nota_certificados: [],
    nota_procuracoes: [{ conta_id: CONTA, situacao: procuracao }],
    nota_emitidas: [],
    nota_pacotes: [
      ...(parametros.get("aguardando")
        ? [
            {
              id: "pc3",
              conta_id: CONTA,
              origem: "compra",
              notas: 10,
              valor_centavos: 2990,
              situacao: "aguardando",
              link_pagamento: "https://sandbox.asaas.com/i/exemplo",
              criado_em: antes(1),
              pago_em: null,
            },
          ]
        : []),
      {
        id: "pc2",
        conta_id: CONTA,
        origem: "compra",
        notas: 10,
        valor_centavos: 2990,
        situacao: "pago",
        link_pagamento: null,
        criado_em: antes(24 * 10),
        pago_em: antes(24 * 10),
      },
      {
        id: "pc1",
        conta_id: CONTA,
        origem: "teste",
        notas: 1,
        valor_centavos: 0,
        situacao: "pago",
        link_pagamento: null,
        criado_em: antes(24 * 30),
        pago_em: antes(24 * 30),
      },
    ],
    nota_guias: [
      {
        id: "g1",
        conta_id: CONTA,
        tipo: ehEmpresa ? "das_simples" : "das_mei",
        competencia: "2026-11-01",
        valor_centavos: 8105,
        vencimento: "2026-12-20",
        codigo_barras: "85810000000 8 81050328262 6 01202612203 3 13456789012 4",
        pix_copia_cola: "00020101021226...",
        link_pdf: null,
        situacao: "aberta",
      },
      {
        id: "g2",
        conta_id: CONTA,
        tipo: ehEmpresa ? "das_simples" : "das_mei",
        competencia: "2026-10-01",
        valor_centavos: 8105,
        vencimento: "2026-11-20",
        codigo_barras: null,
        pix_copia_cola: null,
        link_pdf: null,
        situacao: "paga",
      },
    ],
  };
  const nota = (n, extra) => ({
    id: `n${n}`,
    conta_id: CONTA,
    tipo: "servico",
    cliente_id: "cl1",
    tomador: { nome: "Joana Ribeiro", documento: "52998224725", telefone: "37999990000" },
    itens: [
      { descricao: "Corte de cabelo", quantidade: 1, valor_unitario_centavos: 5000, servico_codigo: "06.01" },
    ],
    descricao: null,
    valor_centavos: 5000,
    competencia: "2026-12-01",
    situacao: "autorizada",
    extra: false,
    refeita_de: null,
    numero: String(n),
    // Como o emissor grava: chave da NFS-e e caminhos no bucket privado "notas".
    chave: "3152006211222333000181000000000000" + String(n).padStart(16, "0"),
    link_pdf: `${CONTA}/n${n}.pdf`,
    link_xml: `${CONTA}/n${n}.xml`,
    motivo_recusa: null,
    motivo_cancelamento: null,
    pedida_em: antes(n * 20),
    autorizada_em: antes(n * 20),
    ...extra,
  });
  db.nota_emitidas.push(
    nota(1, {
      tomador: { nome: "Padaria Pão de Minas", documento: "11444777000161" },
      cliente_id: "cl2",
      valor_centavos: 25000,
      itens: [{ descricao: "Penteado para evento", quantidade: 1, valor_unitario_centavos: 25000 }],
    }),
    nota(2, {
      situacao: "recusada",
      numero: null,
      link_pdf: null,
      motivo_recusa: "E0312 - Inscrição municipal do prestador não confere com o cadastro",
    }),
    nota(3),
    nota(4, {
      valor_centavos: 4000,
      itens: [{ descricao: "Escova", quantidade: 1, valor_unitario_centavos: 4000 }],
    }),
  );
  for (let i = 5; i < 40; i++)
    db.nota_emitidas.push(
      nota(i, {
        pedida_em: antes(24 * 12 + i * 24),
        autorizada_em: antes(24 * 12 + i * 24),
        valor_centavos: 150000,
      }),
    );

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
      neq(c, v) {
        filtros.push((l) => String(l[c]) !== String(v));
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
      update(v) {
        acao = "update";
        carga = v;
        return q;
      },
      delete() {
        acao = "delete";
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
          tabela === "nota_emitidas"
            ? { situacao: "na_fila", pedida_em: new Date().toISOString(), numero: null, valor_centavos: 0 }
            : {};
        const novas = (Array.isArray(carga) ? carga : [carga]).map((c) => ({ id: id(), ...extra, ...c }));
        if (tabela === "nota_emitidas")
          novas.forEach(
            (n) =>
              (n.valor_centavos = n.itens.reduce((s, i) => s + i.quantidade * i.valor_unitario_centavos, 0)),
          );
        linhas.push(...novas);
        return { data: modo === "lista" ? novas : novas[0], error: null };
      }
      let r = linhas.filter((l) => filtros.every((f) => f(l)));
      if (acao === "update") {
        r.forEach((l) => Object.assign(l, carga));
        return { data: r, error: null };
      }
      if (acao === "delete") {
        db[tabela] = linhas.filter((l) => !r.includes(l));
        return { data: r, error: null };
      }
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
          if (nome === "nota_procuradora")
            return {
              data: [{ titular: "LOCUS TECNOLOGIA LTDA (exemplo)", documento: "11444777000161" }],
              error: null,
            };
          if (nome === "nota_saldo") {
            if (parametros.get("saldo") !== null)
              return { data: Number(parametros.get("saldo")), error: null };
            const pagos = db.nota_pacotes
              .filter((p) => p.conta_id === args.p_conta && p.situacao === "pago")
              .reduce((soma, p) => soma + p.notas, 0);
            const usadas = db.nota_emitidas.filter(
              (n) => n.conta_id === args.p_conta && n.situacao !== "recusada",
            ).length;
            return { data: pagos - usadas, error: null };
          }
          if (nome === "nota_informar_procuracao") {
            const p = db.nota_procuracoes.find((l) => l.conta_id === args.p_conta);
            if (p && p.situacao !== "confirmada") p.situacao = "informada";
            return { data: p ? p.situacao : "informada", error: null };
          }
          return { data: null, error: null };
        },
        storage: {
          from: () => ({
            // Na demonstração, o PDF de exemplo fica ao lado da página (exemplo-nota.pdf).
            createSignedUrl: async (caminho) => ({
              data: { signedUrl: caminho.endsWith(".xml") ? "exemplo-nota.xml" : "exemplo-nota.pdf" },
              error: null,
            }),
          }),
        },
        auth: {
          getSession: async () => ({ data: { session: { user: { id: DONO } } } }),
          onAuthStateChange() {},
          signOut: async () => ({}),
        },
      };
    },
  };
})();
