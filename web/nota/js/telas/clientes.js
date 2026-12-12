/**
 * Clientes: quem recebe as notas. Cadastrar uma vez e depois escolher com um toque na
 * hora de emitir. Com CNPJ, o nome vem da Receita sozinho.
 */
import { cnpjValido, cpfValido, documentoBR, soDigitos } from "../../../compartilhado/js/formatos.js";
import { html } from "../../../compartilhado/js/html.js";
import { abrirFolha, avisar, comCarregando, fecharFolha } from "../../../compartilhado/js/ui.js";
import { campo, item, lerFormulario, recarregarTela, vazio } from "../../../app/js/componentes.js";
import { db, mensagemDeErro } from "../banco.js";
import { contaId, ehGestor } from "../estado.js";
import { buscarCnpj } from "../receita.js";

/** @typedef {import("../../../tipos").NotaCliente} NotaCliente */

/**
 * Folha para cadastrar ou editar um cliente.
 * @param {NotaCliente | null} c
 */
function abrirCliente(c) {
  abrirFolha(html`<h3 class="t">${c ? "Editar cliente" : "Cliente novo"}</h3>
    <form id="form-cliente" novalidate>
      ${campo({ nome: "documento", rotulo: "CPF ou CNPJ", modo: "numeric", valor: c?.documento ? documentoBR(c.documento) : null })}
      ${campo({ nome: "nome", rotulo: "Nome", obrigatorio: true, max: 200, valor: c?.nome })}
      ${campo({ nome: "telefone", rotulo: "WhatsApp", modo: "tel", max: 30, valor: c?.telefone })}
      ${campo({ nome: "email", rotulo: "E-mail", tipo: "email", modo: "email", max: 200, valor: c?.email })}
      <button class="btn" type="submit">Salvar</button>
      <p class="erro-form" role="alert"></p>
    </form>
    ${c ? html`<button type="button" class="btn ghost" data-ir="emitir" data-fechar-folha>Emitir nota</button>` : ""}
    ${c && ehGestor() ? html`<button type="button" class="link" id="apagar-cliente">Apagar cliente</button>` : ""}`);
  const form = /** @type {HTMLFormElement} */ (document.getElementById("form-cliente"));
  const erro = /** @type {HTMLElement} */ (form.querySelector(".erro-form"));
  const nome = /** @type {HTMLInputElement} */ (form.querySelector('[name="nome"]'));

  // CNPJ: o nome vem da Receita.
  form.querySelector('[name="documento"]')?.addEventListener("change", async (e) => {
    const doc = soDigitos(/** @type {HTMLInputElement} */ (e.target).value);
    if (doc.length !== 14 || !cnpjValido(doc) || nome.value) return;
    const achou = await buscarCnpj(doc);
    if (achou && !nome.value) nome.value = achou.nome_fantasia || achou.razao_social;
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = lerFormulario(form);
    const doc = soDigitos(d.documento);
    if (doc && !(doc.length === 14 ? cnpjValido(doc) : cpfValido(doc)))
      return void (erro.textContent = "Confira o CPF ou CNPJ.");
    if (!d.nome || d.nome.length < 2) return void (erro.textContent = "Escreva o nome do cliente.");
    const dados = {
      nome: d.nome,
      documento: doc || null,
      telefone: soDigitos(d.telefone) || null,
      email: d.email.toLowerCase() || null,
    };
    try {
      await comCarregando(form.querySelector('button[type="submit"]'), async () => {
        const { error } = c
          ? await db().from("nota_clientes").update(dados).eq("id", c.id)
          : await db()
              .from("nota_clientes")
              .insert({ conta_id: contaId(), ...dados });
        if (error) throw error;
      });
      fecharFolha();
      avisar(c ? "Cliente atualizado." : "Cliente cadastrado.");
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });

  document.getElementById("apagar-cliente")?.addEventListener("click", async (e) => {
    if (!c) return;
    try {
      await comCarregando(/** @type {HTMLButtonElement} */ (e.currentTarget), async () => {
        const { error } = await db().from("nota_clientes").delete().eq("id", c.id);
        if (error) throw error;
      });
      fecharFolha();
      avisar("Cliente apagado. As notas dele continuam guardadas.");
      recarregarTela();
    } catch (x) {
      erro.textContent = mensagemDeErro(x);
    }
  });
}

/**
 * @param {import("../navegacao.js").Contexto} _ctx
 * @returns {Promise<import("../navegacao.js").Tela>}
 */
export async function montar(_ctx) {
  const { data, error } = await db()
    .from("nota_clientes")
    .select("*")
    .eq("conta_id", contaId())
    .order("nome", { ascending: true });
  if (error) throw error;
  /** @type {NotaCliente[]} */
  const clientes = data ?? [];

  const conteudo = html`<h2 class="t">Clientes</h2>
    <p class="s">Cadastre uma vez e escolha com um toque na hora de emitir.</p>
    <button type="button" class="btn" id="novo-cliente">Cadastrar cliente</button>
    <div class="sp"></div>
    ${
      clientes.length
        ? html`<div class="lista">
          ${clientes.map((c) =>
            item({
              icone: "pessoa",
              titulo: c.nome,
              detalhe: c.documento ? documentoBR(c.documento) : "sem CPF/CNPJ",
              atributos: { "data-cliente": c.id },
            }),
          )}
        </div>`
        : vazio("Nenhum cliente ainda. Eles também são guardados quando você emite uma nota.")
    }
    <h3 class="sec">Serviços e produtos</h3>
    ${item({ icone: "tag", titulo: "O que você vende", detalhe: "Nome e preço, para a nota sair mais rápido", ir: "itens" })}`;

  return {
    conteudo,
    aoMontar(raiz, sinal) {
      raiz
        .querySelector("#novo-cliente")
        ?.addEventListener("click", () => abrirCliente(null), { signal: sinal });
      raiz.addEventListener(
        "click",
        (e) => {
          const alvo = e.target instanceof Element ? e.target.closest("[data-cliente]") : null;
          if (!(alvo instanceof HTMLElement)) return;
          abrirCliente(clientes.find((c) => c.id === alvo.dataset.cliente) ?? null);
        },
        { signal: sinal },
      );
    },
  };
}
