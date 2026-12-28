/**
 * Equipe (dono ou gerente): funcionários, escalas e onde fica a empresa.
 * Funcionário novo ganha um código de convite; o gestor manda pelo WhatsApp e o
 * funcionário usa o código ao criar o acesso dele. Tocando em quem já usa o app,
 * o gestor muda o cargo (funcionário, gerente ou RH).
 */
import { cpfValido, soDigitos } from "../../../compartilhado/js/formatos.js";
import { html } from "../../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando, fecharFolha } from "../../../compartilhado/js/ui.js";
import {
  campo,
  conferirObrigatorios,
  copiar,
  item,
  lerFormulario,
  recarregarTela,
  vazio,
} from "../../../app/js/componentes.js";
import { db, mensagemDeErro } from "../banco.js";
import { duracao, jornadaPrevista } from "../calculo.js";
import { estado, nomeDaEmpresa } from "../estado.js";

/**
 * @typedef {import("../../../tipos").PontoFuncionario} PontoFuncionario
 * @typedef {import("../../../tipos").PontoEscala} PontoEscala
 * @typedef {import("../../../tipos").PontoConfiguracao} PontoConfiguracao
 */

const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** Cargos no app: o que cada um pode fazer. */
const CARGOS = /** @type {Record<string, string>} */ ({
  dono: "Dono",
  gerente: "Gerente",
  rh: "RH",
  funcionario: "Funcionário",
});
const ENDERECO_APP = new URL("./", location.href).href;

/** @param {PontoEscala} e */
function resumoEscala(e) {
  const dias = e.tipo === "12x36" ? "12x36" : e.dias_semana.map((d) => DIAS[d]).join(", ");
  return `${e.entrada.slice(0, 5)} às ${e.saida.slice(0, 5)} · ${dias} · ${duracao(jornadaPrevista(e))} por dia`;
}

/** Mensagem pronta para o WhatsApp com o código do funcionário. @param {PontoFuncionario} f */
function mensagemConvite(f) {
  return (
    `Olá, ${f.nome.split(" ")[0]}! Agora o ponto da ${nomeDaEmpresa()} é pelo celular.\n` +
    `1. Abra ${ENDERECO_APP}\n2. Toque em "Criar meu acesso"\n` +
    `3. Escolha "Sou funcionário" e digite o código: ${f.convite_codigo}`
  );
}

/**
 * Liga um formulário dentro da folha de detalhes.
 * @param {string} id
 * @param {(d: Record<string, string>, form: HTMLFormElement) => Promise<void>} tarefa
 */
function ligarFormulario(id, tarefa) {
  const form = /** @type {HTMLFormElement} */ (document.getElementById(id));
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const falta = conferirObrigatorios(form);
    if (falta) return avisar(falta, "erro");
    try {
      await comCarregando(form.querySelector('button[type="submit"]'), () =>
        tarefa(lerFormulario(form), form),
      );
    } catch (x) {
      avisar(mensagemDeErro(x), "erro");
    }
  });
}

/** @param {PontoEscala[]} escalas */
function novoFuncionario(escalas) {
  abrirFolha(html`<h3 class="t">Novo funcionário</h3>
    <form id="form-func" novalidate>
      ${campo({ nome: "nome", rotulo: "Nome completo", obrigatorio: true, max: 120 })}
      ${campo({ nome: "cpf", rotulo: "CPF", obrigatorio: true, modo: "numeric" })}
      ${campo({ nome: "escala", rotulo: "Escala", tipo: "select", obrigatorio: false, opcoes: [["", "Sem escala por enquanto"], ...escalas.map((e) => /** @type {[string, string]} */ ([e.id, e.nome]))] })}
      ${campo({ nome: "admissao", rotulo: "Data de admissão", tipo: "date" })}
      <button class="btn" type="submit">Cadastrar</button>
    </form>`);
  ligarFormulario("form-func", async (d) => {
    if (!cpfValido(d.cpf)) throw new Error("Confira o CPF.");
    const { data, error } = await db()
      .from("ponto_funcionarios")
      .insert({
        conta_id: estado.conta?.conta_id,
        nome: d.nome,
        cpf: soDigitos(d.cpf),
        escala_id: d.escala || null,
        admissao: d.admissao || null,
      })
      .select("id, nome, convite_codigo, usuario_id")
      .single();
    if (error) throw error;
    mostrarConvite(/** @type {PontoFuncionario} */ (data));
    recarregarTela();
  });
}

/** @param {PontoFuncionario} f */
function mostrarConvite(f) {
  const texto = mensagemConvite(f);
  abrirFolha(html`<h3 class="t">Convite de ${f.nome}</h3>
    <p class="s">Mande esta mensagem pelo WhatsApp. O código só funciona uma vez.</p>
    <p class="codigo">${f.convite_codigo}</p>
    <a class="btn" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">Enviar pelo WhatsApp</a>
    <div class="sp"></div>
    <button type="button" class="btn ghost" id="copiar-convite">Copiar mensagem</button>`);
  document.getElementById("copiar-convite")?.addEventListener("click", async () => {
    avisar((await copiar(texto)) ? "Mensagem copiada." : "Não deu para copiar.", "ok");
  });
}

/**
 * Cargo de quem já usa o app: funcionário, gerente ou RH. O dono e o próprio gestor não mudam.
 * @param {PontoFuncionario} f
 * @param {string} cargo
 */
function editarCargo(f, cargo) {
  const ehDono = cargo === "dono";
  const ehEu = f.usuario_id === estado.perfil?.id;
  abrirFolha(html`<h3 class="t">${f.nome}</h3>
    <p class="s">Cargo atual: ${CARGOS[cargo] ?? "Funcionário"}</p>
    ${
      ehDono || ehEu
        ? html`<p class="s">${ehDono ? "O cargo do dono não muda." : "Você não pode mudar o próprio cargo."}</p>`
        : html`<form id="form-cargo" novalidate>
            ${campo({
              nome: "papel",
              rotulo: "Cargo no app",
              tipo: "select",
              obrigatorio: true,
              valor: cargo,
              opcoes: [
                ["funcionario", "Funcionário"],
                ["gerente", "Gerente"],
                ["rh", "RH"],
              ],
            })}
            <p class="s">Funcionário bate o ponto e vê o próprio espelho. Gerente e RH cuidam da equipe, dos ajustes e dos espelhos de todos.</p>
            <button class="btn" type="submit">Salvar cargo</button>
          </form>`
    }`);
  if (ehDono || ehEu) return;
  ligarFormulario("form-cargo", async (d) => {
    const { error } = await db().rpc("mudar_cargo", { p_funcionario: f.id, p_papel: d.papel });
    if (error) throw error;
    fecharFolha();
    avisar(`${f.nome.split(" ")[0]} agora é ${CARGOS[d.papel] ?? d.papel}.`);
    recarregarTela();
  });
}

function novaEscala() {
  abrirFolha(html`<h3 class="t">Nova escala</h3>
    <form id="form-escala" novalidate>
      ${campo({ nome: "nome", rotulo: "Nome", obrigatorio: true, dica: "ex.: Comercial, Caixa da tarde", max: 80 })}
      ${campo({
        nome: "tipo",
        rotulo: "Tipo",
        tipo: "select",
        obrigatorio: true,
        opcoes: [
          ["semanal", "Dias fixos da semana"],
          ["12x36", "12x36 (um dia sim, um dia não)"],
        ],
      })}
      ${campo({ nome: "entrada", rotulo: "Entrada", tipo: "time", obrigatorio: true, valor: "08:00" })}
      ${campo({ nome: "saida", rotulo: "Saída", tipo: "time", obrigatorio: true, valor: "17:00" })}
      ${campo({ nome: "intervalo", rotulo: "Intervalo (minutos)", tipo: "number", obrigatorio: true, valor: "60", modo: "numeric" })}
      <fieldset class="dias">
        <legend>Dias de trabalho (escala semanal)</legend>
        ${DIAS.map((d, i) => html`<label><input type="checkbox" name="dia" value="${i}" ${i >= 1 && i <= 5 ? html`checked` : ""} />${d}</label>`)}
      </fieldset>
      ${campo({ nome: "inicio", rotulo: "Um dia em que trabalhou (escala 12x36)", tipo: "date" })}
      <button class="btn" type="submit">Salvar escala</button>
    </form>`);
  ligarFormulario("form-escala", async (d, form) => {
    const dias = Array.from(form.querySelectorAll('input[name="dia"]:checked')).map((c) =>
      Number(/** @type {HTMLInputElement} */ (c).value),
    );
    if (d.tipo === "12x36" && !d.inicio)
      throw new Error("Na 12x36, informe um dia em que a pessoa trabalhou.");
    if (d.tipo === "semanal" && !dias.length) throw new Error("Marque pelo menos um dia de trabalho.");
    const { error } = await db()
      .from("ponto_escalas")
      .insert({
        conta_id: estado.conta?.conta_id,
        nome: d.nome,
        tipo: d.tipo,
        entrada: d.entrada,
        saida: d.saida,
        intervalo_minutos: Number(d.intervalo) || 0,
        dias_semana: dias,
        inicio_ciclo: d.inicio || null,
      });
    if (error) throw error;
    fecharFolha();
    avisar("Escala salva.");
    recarregarTela();
  });
}

/** @param {PontoConfiguracao | null} conf */
function editarLocal(conf) {
  abrirFolha(html`<h3 class="t">Onde fica a empresa</h3>
    <p class="s">Fique dentro da empresa e toque no botão. Batidas longe daqui aparecem como "fora da área"; elas não são bloqueadas.</p>
    <form id="form-local" novalidate>
      ${campo({ nome: "raio", rotulo: "Distância aceita (metros)", tipo: "number", obrigatorio: true, valor: String(conf?.raio_metros ?? 200), modo: "numeric" })}
      <button class="btn" type="submit">Usar minha localização atual</button>
    </form>`);
  ligarFormulario("form-local", async (d) => {
    const posicao = await new Promise((resolver, rejeitar) =>
      navigator.geolocation.getCurrentPosition(
        resolver,
        () => rejeitar(new Error("Não deu para pegar a localização. Ative o GPS.")),
        {
          enableHighAccuracy: true,
          timeout: 10000,
        },
      ),
    );
    const { error } = await db()
      .from("ponto_configuracoes")
      .upsert({
        conta_id: estado.conta?.conta_id,
        latitude: posicao.coords.latitude,
        longitude: posicao.coords.longitude,
        raio_metros: Math.min(5000, Math.max(20, Number(d.raio) || 200)),
        atualizado_em: new Date().toISOString(),
      });
    if (error) throw error;
    fecharFolha();
    avisar("Local da empresa salvo.");
    recarregarTela();
  });
}

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const conta = estado.conta?.conta_id ?? "";
  const [funcs, escalas, conf, membros] = await Promise.all([
    db().from("ponto_funcionarios").select("*").eq("conta_id", conta).order("nome"),
    db().from("ponto_escalas").select("*").eq("conta_id", conta).order("nome"),
    db().from("ponto_configuracoes").select("*").eq("conta_id", conta).maybeSingle(),
    db().from("conta_membros").select("usuario_id, papel").eq("conta_id", conta),
  ]);
  for (const r of [funcs, escalas, conf, membros]) if (r.error) throw r.error;
  /** @type {Map<string, string>} */
  const cargos = new Map((membros.data ?? []).map((m) => [m.usuario_id, m.papel]));
  /** @type {PontoFuncionario[]} */
  const funcionarios = funcs.data ?? [];
  /** @type {PontoEscala[]} */
  const listaEscalas = escalas.data ?? [];
  /** @type {PontoConfiguracao | null} */
  const config = conf.data;

  const conteudo = html`<h2 class="t">Equipe</h2>
    <p class="s">${nomeDaEmpresa()}</p>

    <h3 class="sec">Funcionários</h3>
    ${
      funcionarios.length
        ? html`<div class="lista">
          ${funcionarios.map((f) =>
            item({
              icone: "pessoa",
              titulo: f.nome,
              detalhe: [
                f.usuario_id ? (CARGOS[cargos.get(f.usuario_id) ?? ""] ?? "Funcionário") : "",
                listaEscalas.find((e) => e.id === f.escala_id)?.nome ?? "sem escala",
                f.ativo ? "" : "desligado",
                f.usuario_id ? "usa o app" : `código ${f.convite_codigo}`,
              ]
                .filter(Boolean)
                .join(" · "),
              atributos: { "data-func": f.id },
            }),
          )}
        </div>`
        : vazio("Ninguém cadastrado ainda.")
    }
    <button type="button" class="btn" id="novo-func">Cadastrar funcionário</button>

    <h3 class="sec">Escalas</h3>
    ${
      listaEscalas.length
        ? html`<div class="lista">${listaEscalas.map((e) => item({ icone: "cal", titulo: e.nome, detalhe: resumoEscala(e) }))}</div>`
        : vazio("Crie a primeira escala (ex.: 8h às 17h, segunda a sexta).")
    }
    <button type="button" class="btn ghost" id="nova-escala">Nova escala</button>

    <h3 class="sec">Local da empresa</h3>
    ${item({
      icone: "pino",
      titulo: config?.latitude ? "Local definido" : "Local ainda não definido",
      detalhe: config?.latitude
        ? `Aceita batidas a até ${config.raio_metros} m`
        : "Sem local, o app não marca batidas fora da área",
      atributos: { "data-local": "1" },
    })}`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz
        .querySelector("#novo-func")
        ?.addEventListener("click", () => novoFuncionario(listaEscalas), { signal: sinal });
      raiz.querySelector("#nova-escala")?.addEventListener("click", novaEscala, { signal: sinal });
      raiz.addEventListener(
        "click",
        (e) => {
          const alvo = e.target instanceof Element ? e.target.closest("[data-func], [data-local]") : null;
          if (!(alvo instanceof HTMLElement)) return;
          if (alvo.dataset.local) return editarLocal(config);
          const f = funcionarios.find((x) => x.id === alvo.dataset.func);
          if (!f) return;
          if (f.usuario_id) editarCargo(f, cargos.get(f.usuario_id) ?? "funcionario");
          else mostrarConvite(f);
        },
        { signal: sinal },
      );
    },
  };
}
