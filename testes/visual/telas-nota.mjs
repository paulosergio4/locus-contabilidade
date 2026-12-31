// Abre o Lócus Nota com o Supabase de mentira e tira fotos das telas (celular e computador).
// Uso: node testes/visual/telas-nota.mjs [pasta-das-fotos]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");

const raiz = new URL("../../web/", import.meta.url).pathname;
const falso = await readFile(new URL("./supabase-falso-nota.js", import.meta.url), "utf8");
const tipos = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".webmanifest": "application/json",
  ".woff2": "font/woff2",
};
const servidor = createServer(async (req, res) => {
  const caminho = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (caminho.endsWith("/compartilhado/vendor/supabase.js")) {
    res.writeHead(200, { "content-type": "text/javascript" });
    return res.end(falso);
  }
  if (caminho.endsWith("/compartilhado/js/config.js")) {
    res.writeHead(200, { "content-type": "text/javascript" });
    return res.end(
      `export const CONFIG = Object.freeze({ supabaseUrl: "http://falso", supabaseChave: "falso", urlApp: "http://localhost/app/", whatsapp: "5537000000000" });\nexport function supabaseConfigurado() { return true; }`,
    );
  }
  try {
    const arquivo = join(raiz, caminho.endsWith("/") ? caminho + "index.html" : caminho);
    const corpo = await readFile(arquivo);
    res.writeHead(200, { "content-type": tipos[extname(arquivo)] ?? "application/octet-stream" });
    res.end(corpo);
  } catch {
    res.writeHead(404);
    res.end("não achei");
  }
});
await new Promise((ok) => servidor.listen(8767, () => ok(undefined)));

const saida = process.argv[2] ?? "/tmp/telas-nota";
const navegador = await chromium.launch();
const erros = [];
const cenarios = [
  ["mei", ["inicio", "emitir", "notas", "clientes", "itens", "guias", "conta", "emitir/n3"]],
  ["empresa", ["inicio", "emitir", "itens", "conta"]],
];
// Resposta da Receita (BrasilAPI) usada no cadastro pelo CNPJ.
const receita = JSON.stringify({
  razao_social: "MARIA DA SILVA 52998224725",
  nome_fantasia: "SALAO DA MARI",
  opcao_pelo_mei: true,
  cnae_fiscal: 9602501,
  cnae_fiscal_descricao: "Cabeleireiros, manicure e pedicure",
  descricao_tipo_de_logradouro: "RUA",
  logradouro: "PADRE JOAO",
  numero: "120",
  bairro: "CENTRO",
  municipio: "POMPEU",
  codigo_municipio_ibge: 3152006,
  uf: "MG",
  cep: "35640000",
  descricao_situacao_cadastral: "ATIVA",
});
/** @param {import("playwright").Page} pagina @param {string} nome */
const foto = (pagina, nome) => pagina.screenshot({ path: `${saida}/${nome}.png`, fullPage: true });

for (const [papel, telas] of cenarios) {
  for (const [nome, viewport] of [
    ["celular", { width: 390, height: 844 }],
    ["computador", { width: 1366, height: 860 }],
  ]) {
    const pagina = await navegador.newPage({ viewport });
    pagina.on("pageerror", (e) => erros.push(`${papel}/${nome}: ${e.message}`));
    pagina.on("console", (m) => m.type() === "error" && erros.push(`${papel}/${nome} console: ${m.text()}`));
    for (const tela of telas) {
      await pagina.goto(`http://localhost:8767/nota/?papel=${papel}#/${tela}`);
      await pagina.waitForTimeout(600);
      const texto = await pagina.locator("#view").innerText();
      if (/Não deu para abrir/.test(texto)) erros.push(`${papel}/${tela}: ${texto.slice(0, 200)}`);
      await pagina.screenshot({
        path: `${saida}/${papel}-${nome}-${tela.replaceAll("/", "_")}.png`,
        fullPage: nome === "celular",
      });
    }
    if (papel === "mei" && nome === "celular") {
      // Passo a passo completo: cliente da lista → serviço cadastrado → valor → conferir → emitir.
      await pagina.goto(`http://localhost:8767/nota/?papel=mei#/emitir`);
      await pagina.waitForTimeout(500);
      await pagina.click('[data-acao="cliente"][data-valor="cl1"]');
      await pagina.click('[data-acao="item"][data-valor="it1"]');
      await foto(pagina, "passo-valor");
      await pagina.click('#form-valor button[type="submit"]');
      await foto(pagina, "passo-conferir");
      await pagina.click("#emitir");
      await pagina.waitForTimeout(300);
      if (!/nota enviada/i.test(await pagina.locator("#view").innerText()))
        erros.push("emitir: não chegou em 'nota enviada'");
      await foto(pagina, "passo-pronta");
      // Cliente novo digitado.
      await pagina.click('[data-acao="outra"]');
      await pagina.click('[data-acao="cliente-novo"]');
      await foto(pagina, "passo-cliente-novo");
      // Espera o aviso "Nota enviada." sumir, para não sair nas próximas fotos.
      await pagina.waitForTimeout(2800);
      // Nota recusada: explicação simples.
      await pagina.goto(`http://localhost:8767/nota/?papel=mei#/notas/n2`);
      await pagina.waitForTimeout(600);
      const folha = await pagina.locator("#sheet").innerText();
      if (!/inscrição municipal/i.test(folha)) erros.push("recusada: explicação não apareceu");
      await pagina.screenshot({ path: `${saida}/nota-recusada.png` });
      // Nota emitida: botões de PDF e XML (link assinado) e WhatsApp.
      await pagina.goto(`http://localhost:8767/nota/?papel=mei#/notas/n1`);
      await pagina.waitForTimeout(600);
      if (!/Baixar PDF/.test(await pagina.locator("#sheet").innerText()))
        erros.push("emitida: botão de PDF não apareceu");
      await pagina.screenshot({ path: `${saida}/nota-emitida.png` });
      // Empresa que ainda não autorizou a Lócus: aviso no Início, bloqueio gentil no Emitir e passo a passo.
      await pagina.goto(`http://localhost:8767/nota/?papel=mei&procuracao=nao_feita#/inicio`);
      await pagina.waitForTimeout(600);
      if (!/Falta um passo para emitir/.test(await pagina.locator("#view").innerText()))
        erros.push("procuração: aviso do Início não apareceu");
      await foto(pagina, "autorizar-inicio");
      await pagina.goto(`http://localhost:8767/nota/?papel=mei&procuracao=nao_feita#/emitir`);
      await pagina.waitForTimeout(600);
      if (!/Antes da primeira nota/.test(await pagina.locator("#view").innerText()))
        erros.push("procuração: Emitir não pediu a autorização");
      await pagina.click("#autorizar");
      await pagina.waitForTimeout(400);
      if (!/11\.444\.777\/0001-61/.test(await pagina.locator("#sheet").innerText()))
        erros.push("procuração: CNPJ da Lócus não apareceu no passo a passo");
      await pagina.screenshot({ path: `${saida}/autorizar-passos.png`, fullPage: true });
      await pagina.click("#ja-autorizei");
      await pagina.waitForTimeout(600);
      await foto(pagina, "autorizar-depois");
      await pagina.goto(`http://localhost:8767/nota/?papel=mei&procuracao=informada#/conta`);
      await pagina.waitForTimeout(600);
      await foto(pagina, "autorizar-conta");
      // Pré-lançamento: aviso no Início e, no fim do passo a passo, nada é enviado.
      await pagina.goto(`http://localhost:8767/nota/?papel=mei&emissao=fechada#/inicio`);
      await pagina.waitForTimeout(600);
      if (!/pré-lançamento/.test(await pagina.locator("#view").innerText()))
        erros.push("pré-lançamento: aviso do Início não apareceu");
      await foto(pagina, "pre-lancamento-inicio");
      await pagina.goto(`http://localhost:8767/nota/?papel=mei&emissao=fechada#/emitir/n1`);
      await pagina.waitForTimeout(600);
      const conferir = await pagina.locator("#view").innerText();
      if (!/Assim fica a sua nota/.test(conferir))
        erros.push("pré-lançamento: aviso da conferência não apareceu");
      if (await pagina.locator("#emitir").count()) erros.push("pré-lançamento: botão Emitir nota apareceu");
      await foto(pagina, "pre-lancamento-conferir");
      // Pacotes: saldo no Início, folha de compra e conferência sem saldo.
      await pagina.goto(`http://localhost:8767/nota/?papel=mei&saldo=0#/inicio`);
      await pagina.waitForTimeout(600);
      if (!/Suas notas acabaram/.test(await pagina.locator("#view").innerText()))
        erros.push("pacotes: aviso de saldo zerado não apareceu");
      await pagina.click('.aviso[data-acao="pacotes"]');
      await pagina.waitForTimeout(400);
      const folhaPacotes = await pagina.locator("#sheet").innerText();
      if (!/10 notas/.test(folhaPacotes) || !/R\$ 79,90/.test(folhaPacotes))
        erros.push("pacotes: folha sem os pacotes");
      await pagina.screenshot({ path: `${saida}/pacotes.png` });
      await pagina.goto(`http://localhost:8767/nota/?papel=mei&saldo=0#/emitir/n1`);
      await pagina.waitForTimeout(600);
      if (await pagina.locator("#emitir").count()) erros.push("pacotes: Emitir nota apareceu sem saldo");
      await foto(pagina, "pacotes-sem-saldo");
    }
    await pagina.close();
  }
}

// Subir a tabela de produtos (Excel) na empresa que vende produto.
{
  const p = await navegador.newPage({ viewport: { width: 390, height: 844 } });
  p.on("pageerror", (e) => erros.push(`planilha: ${e.message}`));
  await p.goto("http://localhost:8767/nota/?papel=empresa#/itens");
  await p.waitForTimeout(600);
  await p.click("[data-importar]");
  await p.setInputFiles("#c-planilha", new URL("../unidade/dados/produtos.xlsx", import.meta.url).pathname);
  await p.waitForTimeout(400);
  const texto = await p.locator("#sheet").innerText();
  if (!/3 itens prontos/.test(texto) || !/Linha 6: falta o NCM/.test(texto))
    erros.push(`planilha: prévia errada: ${texto.slice(0, 200)}`);
  await p.screenshot({ path: `${saida}/planilha-previa.png` });
  await p.click("#confirmar-planilha");
  await p.waitForTimeout(600);
  if (!/Caneca & café/.test(await p.locator("#view").innerText()))
    erros.push("planilha: produtos não apareceram na lista");
  await p.screenshot({ path: `${saida}/planilha-cadastrados.png`, fullPage: true });
  await p.close();
}

// Cadastro de quem acabou de criar o acesso: CNPJ → dados da Receita.
const novo = await navegador.newPage({ viewport: { width: 390, height: 844 } });
novo.on("pageerror", (e) => erros.push(`novo: ${e.message}`));
await novo.route("https://brasilapi.com.br/**", (r) =>
  r.fulfill({ status: 200, contentType: "application/json", body: receita }),
);
await novo.goto("http://localhost:8767/nota/?papel=novo");
await novo.waitForTimeout(600);
await foto(novo, "entrada-boas-vindas");
await novo.click("#cadastrar");
await novo.fill('[name="cnpj"]', "11.222.333/0001-81");
await foto(novo, "entrada-cnpj");
await novo.click('#form-cnpj button[type="submit"]');
await novo.waitForTimeout(400);
if (!/Achamos a sua empresa/.test(await novo.locator("#login").innerText()))
  erros.push("cadastro: dados da Receita não apareceram");
await foto(novo, "entrada-achamos");
await novo.evaluate(async () => {
  const m = await import("/nota/js/telas/entrada.js");
  m.mostrarEntrada(async () => {});
});
await foto(novo, "entrada-login");

await navegador.close();
servidor.close();
console.log(erros.length ? `Problemas:\n${erros.join("\n")}` : "Todas as telas do Nota abriram sem erro.");
