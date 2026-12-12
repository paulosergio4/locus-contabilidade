/**
 * Conta: empresa aberta, plano e nota grátis de teste, dados usados nas notas (o gestor edita),
 * certificado digital, troca de empresa, ajuda pelo WhatsApp, tema e sair.
 */
import { CONFIG } from "../../../compartilhado/js/config.js";
import { dataBR, documentoBR } from "../../../compartilhado/js/formatos.js";
import { html } from "../../../compartilhado/js/html.js";
import {
  abrirFolha,
  aplicarTema,
  avisar,
  comCarregando,
  fecharFolha,
  temaSalvo,
} from "../../../compartilhado/js/ui.js";
import { campo, lerFormulario, linha, recarregarTela } from "../../../app/js/componentes.js";
import { db, mensagemDeErro } from "../banco.js";
import { limiteDoPlano, nomeDoPlano } from "../calculo.js";
import {
  contaId,
  contasComNota,
  ehGestor,
  estado,
  nomeDaEmpresa,
  planoEmpresa,
  trocarConta,
} from "../estado.js";
import { nomeDoRegime } from "../receita.js";
import { cnaeBR, sugerirServico } from "../servicos.js";

/** @typedef {import("../../../tipos").NotaCertificado} NotaCertificado */

const SITUACAO = {
  teste: "Teste grátis",
  ativa: "Ativa",
  atrasada: "Pagamento atrasado",
  cancelada: "Cancelada",
};

/** Dados da empresa usados nas notas. Só dono ou gerente edita. */
function abrirDados() {
  const e = estado.empresa;
  const sugestao = sugerirServico(e?.cnae);
  abrirFolha(html`<h3 class="t">Dados das notas</h3>
    <p class="s">Quase tudo veio da Receita. Confira a inscrição municipal: ela está no alvará da prefeitura.</p>
    <form id="form-dados" novalidate>
      ${campo({ nome: "inscricao_municipal", rotulo: "Inscrição municipal", max: 20, valor: e?.inscricao_municipal })}
      ${planoEmpresa() ? campo({ nome: "inscricao_estadual", rotulo: "Inscrição estadual (quem vende produto)", max: 20, valor: e?.inscricao_estadual }) : ""}
      ${campo({
        nome: "servico_codigo",
        rotulo: "Código do serviço mais comum (LC 116)",
        max: 5,
        modo: "decimal",
        valor: e?.servico_codigo ?? sugestao?.codigo,
        dica: "ex.: 06.01",
      })}
      ${sugestao ? html`<p class="s">Sugestão pela sua atividade: ${sugestao.codigo}, ${sugestao.descricao}.</p>` : ""}
      ${campo({ nome: "servico_descricao", rotulo: "Descrição que mais usa", max: 300, valor: e?.servico_descricao, dica: "ex.: Corte de cabelo" })}
      ${
        planoEmpresa()
          ? campo({
              nome: "vende_produto",
              rotulo: "A empresa vende produtos?",
              tipo: "select",
              obrigatorio: true,
              valor: e?.vende_produto ? "sim" : "nao",
              opcoes: [
                ["sim", "Sim, também emito nota de produto"],
                ["nao", "Não, só serviço"],
              ],
            })
          : ""
      }
      <button class="btn" type="submit">Salvar</button>
      <p class="erro-form" role="alert"></p>
    </form>`);
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-dados"));
  const erro = /** @type {HTMLElement} */ (form.querySelector(".erro-form"));
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const d = lerFormulario(form);
    if (d.servico_codigo && !/^\d{2}\.\d{2}$/.test(d.servico_codigo))
      return void (erro.textContent = "O código do serviço é assim: 06.01");
    /** @type {Record<string, string | boolean | null>} */
    const dados = {
      inscricao_municipal: d.inscricao_municipal || null,
      servico_codigo: d.servico_codigo || null,
      servico_descricao: d.servico_descricao || null,
    };
    if (planoEmpresa()) {
      dados.inscricao_estadual = d.inscricao_estadual || null;
      dados.vende_produto = d.vende_produto === "sim";
    }
    try {
      await comCarregando(form.querySelector('button[type="submit"]'), async () => {
        const { error } = await db().from("nota_empresas").update(dados).eq("conta_id", contaId());
        if (error) throw error;
      });
      if (estado.empresa) Object.assign(estado.empresa, dados);
      fecharFolha();
      avisar("Dados salvos.");
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });
}

/** O certificado A1 é enviado com ajuda da Lócus: o arquivo e a senha vão direto para o emissor. */
function abrirCertificado() {
  abrirFolha(html`<h3 class="t">Certificado digital</h3>
    <p class="s">
      Para o app emitir as notas pela empresa, a Receita e a Sefaz pedem o certificado digital A1 da empresa (arquivo
      .pfx). Vale para a nota de serviço e para a de produto, inclusive no MEI.
    </p>
    <p class="s">
      Por segurança, o arquivo e a senha vão direto para o emissor de notas e nunca ficam no celular. Fale com a Lócus
      pelo WhatsApp que fazemos o envio com você.
    </p>
    <a class="btn" href="https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent("Quero enviar o certificado digital para o Lócus Nota.")}" rel="noopener">Enviar com a Lócus</a>`);
}

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const { data } = await db().from("nota_certificados").select("*").eq("conta_id", contaId()).maybeSingle();
  /** @type {NotaCertificado | null} */
  const certificado = data;
  const a = estado.assinatura;
  const e = estado.empresa;
  const contas = contasComNota();

  const conteudo = html`<h2 class="t">Conta</h2>
    ${linha("Nome", estado.perfil?.nome)} ${linha("E-mail", estado.perfil?.email)}

    <h3 class="sec">Empresa</h3>
    ${linha("Empresa", nomeDaEmpresa())}
    ${linha("CNPJ", documentoBR(estado.conta?.contas.documento ?? ""))}
    ${linha("Regime", e ? nomeDoRegime(e.regime) : "")}
    ${linha("Atividade", e?.atividade || cnaeBR(e?.cnae))}
    ${linha("Cidade", e?.municipio ? `${e.municipio}${e.uf ? ` / ${e.uf}` : ""}` : "")}
    ${linha("Inscrição municipal", e?.inscricao_municipal)}
    ${linha("Código do serviço", e?.servico_codigo)}
    ${ehGestor() ? html`<button type="button" class="btn ghost" id="editar-dados">Editar dados das notas</button>` : ""}

    <h3 class="sec">Plano</h3>
    ${linha("Plano", `${nomeDoPlano(a?.plano)} · até ${limiteDoPlano(a?.plano)} notas por mês`)}
    ${linha("Situação", a ? SITUACAO[a.situacao] : "")}
    ${a?.situacao === "teste" ? linha("Teste grátis", "a primeira nota") : ""}
    ${linha("Certificado digital", certificado ? `${certificado.titular}, vale até ${dataBR(certificado.valido_ate)}` : "não enviado")}
    ${ehGestor() ? html`<button type="button" class="btn ghost" id="certificado">${certificado ? "Trocar certificado" : "Enviar certificado"}</button>` : ""}

    <h3 class="sec">Aparelho</h3>
    ${
      contas.length > 1
        ? campo({
            nome: "conta",
            rotulo: "Trocar de empresa",
            tipo: "select",
            obrigatorio: true,
            valor: estado.conta?.conta_id,
            opcoes: contas.map(
              (c) =>
                /** @type {[string, string]} */ ([
                  c.conta_id,
                  c.contas.nome_fantasia || c.contas.razao_social,
                ]),
            ),
          })
        : ""
    }
    ${campo({
      nome: "tema",
      rotulo: "Aparência",
      tipo: "select",
      obrigatorio: true,
      valor: temaSalvo(),
      opcoes: [
        ["light", "Claro"],
        ["dark", "Escuro"],
        ["auto", "Igual ao celular"],
      ],
    })}
    <a class="btn ghost" href="https://wa.me/${CONFIG.whatsapp}" rel="noopener">Falar com a Lócus no WhatsApp</a>
    <button type="button" class="link" id="sair">Sair deste aparelho</button>
    <p class="s centro">Lócus Nota · notas e guias da sua empresa</p>`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz.querySelector("#sair")?.addEventListener("click", () => db().auth.signOut(), { signal: sinal });
      raiz.querySelector("#editar-dados")?.addEventListener("click", abrirDados, { signal: sinal });
      raiz.querySelector("#certificado")?.addEventListener("click", abrirCertificado, { signal: sinal });
      raiz
        .querySelector('select[name="tema"]')
        ?.addEventListener(
          "change",
          (ev) =>
            aplicarTema(
              /** @type {"light" | "dark" | "auto"} */ (/** @type {HTMLSelectElement} */ (ev.target).value),
            ),
          { signal: sinal },
        );
      raiz.querySelector('select[name="conta"]')?.addEventListener(
        "change",
        async (ev) => {
          await trocarConta(/** @type {HTMLSelectElement} */ (ev.target).value);
          recarregarTela();
        },
        { signal: sinal },
      );
    },
  };
}
