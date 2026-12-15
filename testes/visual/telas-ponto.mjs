// Abre o Lócus Ponto com o Supabase de mentira e tira fotos das telas (celular e computador).
// Uso: node testes/visual/telas-ponto.mjs [pasta-das-fotos]
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");

const raiz = new URL("../../web/", import.meta.url).pathname;
const falso = await readFile(new URL("./supabase-falso-ponto.js", import.meta.url), "utf8");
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
await new Promise((ok) => servidor.listen(8766, () => ok(undefined)));

const saida = process.argv[2] ?? "/tmp/telas-ponto";
const navegador = await chromium.launch();
const erros = [];
const cenarios = [
  ["dono", ["hoje", "equipe", "espelho", "espelho/x/p1", "ajustes", "conta"]],
  ["funcionario", ["bater", "espelho", "ajustes", "conta"]],
  ["dono-bate", ["bater", "hoje", "mais", "ajustes"]],
];
for (const [papel, telas] of cenarios) {
  for (const [nome, viewport] of [
    ["celular", { width: 390, height: 844 }],
    ["computador", { width: 1366, height: 860 }],
  ]) {
    const pagina = await navegador.newPage({ viewport });
    await pagina.context().grantPermissions([]);
    // O Ponto pede a digital ou a senha ao abrir (trava.js); para fotografar as telas, finge que acabou de entrar.
    await pagina.addInitScript(() => sessionStorage.setItem("locus-ponto.liberado", String(Date.now())));
    pagina.on("pageerror", (e) => erros.push(`${papel}/${nome}: ${e.message}`));
    pagina.on("console", (m) => m.type() === "error" && erros.push(`${papel}/${nome} console: ${m.text()}`));
    // Sem tela no endereço: quem bate ponto abre em "Bater ponto"; o dono, que não bate, no "Hoje".
    await pagina.goto(`http://localhost:8766/ponto/?papel=${papel}`);
    await pagina.waitForTimeout(700);
    const abriu = new URL(pagina.url()).hash;
    const esperada = papel === "dono" ? "#/hoje" : "#/bater";
    if (abriu !== esperada) erros.push(`${papel}/${nome}: abriu em ${abriu}, esperava ${esperada}`);
    for (const tela of telas) {
      await pagina.goto(`http://localhost:8766/ponto/?papel=${papel}#/${tela}`);
      await pagina.waitForTimeout(700);
      const texto = await pagina.locator("#view").innerText();
      if (/Não deu para abrir/.test(texto)) erros.push(`${papel}/${tela}: ${texto.slice(0, 200)}`);
      await pagina.screenshot({
        path: `${saida}/${papel}-${nome}-${tela.replaceAll("/", "_")}.png`,
        fullPage: nome === "celular",
      });
    }
    // Funcionário bate o ponto e vê o comprovante.
    if (papel === "funcionario" && nome === "celular") {
      await pagina.goto(`http://localhost:8766/ponto/?papel=${papel}#/bater`);
      await pagina.waitForTimeout(500);
      await pagina.click("#bater");
      await pagina.waitForTimeout(9500);
      const folha = await pagina.locator("#sheet").innerText();
      if (!/Comprovante de ponto/.test(folha)) erros.push("bater: comprovante não apareceu");
      await pagina.screenshot({ path: `${saida}/funcionario-celular-comprovante.png` });
    }
    // Espelho: dia com batida sem par → tocar no dia → "Uma batida está errada" → escolher → pedir.
    if (papel === "funcionario" && nome === "celular") {
      await pagina.goto(`http://localhost:8766/ponto/?papel=${papel}#/espelho`);
      await pagina.reload(); // fecha o comprovante que ficou aberto
      await pagina.waitForTimeout(800);
      if (!(await pagina.locator(".item.dia.sem-par").count()))
        erros.push("espelho: dia sem par não apareceu");
      await pagina.screenshot({ path: `${saida}/funcionario-espelho-sem-par.png`, fullPage: true });
      await pagina.click(".item.dia.sem-par");
      await pagina.waitForTimeout(300);
      await pagina.click("#dia-errada");
      await pagina.waitForTimeout(500);
      const lista = await pagina.locator("#sheet [data-batida]").count();
      if (lista !== 5) erros.push(`batida errada: esperava 5 batidas no dia, veio ${lista}`);
      await pagina.screenshot({ path: `${saida}/funcionario-batida-errada.png` });
      await pagina.locator("#sheet [data-batida]").nth(1).click();
      await pagina.waitForTimeout(300);
      await pagina.fill('#form-errada [name="motivo"]', "Bati duas vezes sem querer");
      await pagina.click('#form-errada button[type="submit"]');
      await pagina.waitForTimeout(500);
      if (!/Pedido enviado/.test(await pagina.locator("#toast").innerText()))
        erros.push("batida errada: pedido não foi enviado");
    }
    // Telas de entrada (quem ainda não tem empresa e quem ainda não entrou).
    if (papel === "dono" && nome === "celular") {
      for (const funcao of ["mostrarBoasVindas", "mostrarEntrada"]) {
        await pagina.evaluate(async (f) => {
          const m = await import("/ponto/js/telas/entrada.js");
          m[f](async () => {});
        }, funcao);
        await pagina.waitForTimeout(300);
        await pagina.screenshot({ path: `${saida}/entrada-${funcao}.png` });
      }
    }
    await pagina.close();
  }
}

// Entrar no celular (navegador de celular): "Instalar no celular" aparece; no computador, não.
{
  const contexto = await navegador.newContext({
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Mobile Safari/537.36",
  });
  const pagina = await contexto.newPage();
  pagina.on("pageerror", (e) => erros.push(`entrada no celular: ${e.message}`));
  await pagina.goto("http://localhost:8766/ponto/?papel=dono");
  await pagina.waitForTimeout(700);
  await pagina.evaluate(async () => {
    const m = await import("/ponto/js/telas/entrada.js");
    m.mostrarEntrada(async () => {});
  });
  await pagina.waitForTimeout(300);
  if (!(await pagina.locator("[data-instalar]").count()))
    erros.push("entrada no celular: sem Instalar no celular");
  await pagina.screenshot({ path: `${saida}/entrada-celular.png` });
  await contexto.close();
}

// Trava: abrindo o Ponto sem acabar de entrar, aparece a entrada e as abas ficam escondidas.
{
  const pagina = await navegador.newPage({ viewport: { width: 390, height: 844 } });
  pagina.on("pageerror", (e) => erros.push(`trava: ${e.message}`));
  await pagina.goto("http://localhost:8766/ponto/?papel=funcionario");
  await pagina.waitForTimeout(700);
  if (
    !(await pagina
      .locator("#form-entrar")
      .isVisible()
      .catch(() => false))
  )
    erros.push("trava: abriu sem pedir a digital ou a senha");
  if (
    await pagina
      .locator("#app")
      .isVisible()
      .catch(() => false)
  )
    erros.push("trava: as abas ficaram à mostra");
  await pagina.screenshot({ path: `${saida}/trava-entrada.png` });
  // Enter no campo de senha envia o formulário (vazio, o próprio app avisa o que falta).
  await pagina.press("#c-senha", "Enter");
  await pagina.waitForTimeout(200);
  if (!/Preencha/.test(await pagina.locator("#form-entrar .erro-form").innerText()))
    erros.push("entrada: Enter não enviou o formulário");
  // No computador o Ponto não oferece a digital (nem botão, nem pergunta).
  if (
    await pagina
      .locator("#entrar-digital")
      .isVisible()
      .catch(() => false)
  )
    erros.push("entrada: digital apareceu no computador");
  await pagina.close();
}

// Senha nova: o link de "Esqueci minha senha" que cai no Ponto vai para a página própria,
// e o formulário não pode ser coberto pelo resto do app.
{
  const pagina = await navegador.newPage({ viewport: { width: 390, height: 844 } });
  pagina.on("pageerror", (e) => erros.push(`nova-senha: ${e.message}`));
  pagina.on("console", (m) => m.type() === "error" && erros.push(`nova-senha console: ${m.text()}`));
  const base = "http://localhost:8766/ponto";
  const texto = () => pagina.locator("#login-conteudo").innerText();

  await pagina.goto(`${base}/?papel=dono#access_token=falso&type=recovery`);
  await pagina.waitForURL(/nova-senha\.html/, { timeout: 5000 }).catch(() => {});
  await pagina.waitForTimeout(1200);
  if (
    !(await pagina
      .locator("#form-nova-senha")
      .isVisible()
      .catch(() => false))
  )
    erros.push(`nova-senha: o formulário não ficou na tela (${pagina.url()})`);
  await pagina.screenshot({ path: `${saida}/nova-senha-formulario.png` });

  await pagina.fill("#c-senha", "curta");
  await pagina.fill("#c-senha2", "curta");
  await pagina.click('#form-nova-senha button[type="submit"]');
  if (!/pelo menos 8/.test(await texto())) erros.push("nova-senha: não avisou a senha curta");

  await pagina.fill("#c-senha", "senhaantiga");
  await pagina.fill("#c-senha2", "senhaantiga");
  await pagina.click('#form-nova-senha button[type="submit"]');
  await pagina.waitForTimeout(300);
  if (!/diferente da antiga/.test(await texto())) erros.push("nova-senha: não traduziu o erro do servidor");
  await pagina.screenshot({ path: `${saida}/nova-senha-erro.png` });

  await pagina.fill("#c-senha", "senhanova123");
  await pagina.fill("#c-senha2", "senhanova123");
  await pagina.click('#form-nova-senha button[type="submit"]');
  await pagina.waitForTimeout(300);
  if (!/Senha nova salva/.test(await texto())) erros.push("nova-senha: não mostrou que salvou");
  await pagina.screenshot({ path: `${saida}/nova-senha-pronto.png` });
  await pagina
    .waitForURL(/\/ponto\/$/, { timeout: 5000 })
    .catch(() => erros.push("nova-senha: não voltou ao Ponto"));

  for (const [nome, endereco] of [
    ["vencido", `${base}/nova-senha.html#error=access_denied&error_code=otp_expired`],
    ["sem-sessao", `${base}/nova-senha.html?sem-sessao`],
  ]) {
    await pagina.goto(endereco);
    await pagina.waitForTimeout(500);
    if (!/não vale mais/.test(await texto())) erros.push(`nova-senha ${nome}: não avisou o link vencido`);
    await pagina.screenshot({ path: `${saida}/nova-senha-${nome}.png` });
  }
  await pagina.close();
}

await navegador.close();
servidor.close();
console.log(erros.length ? `Problemas:\n${erros.join("\n")}` : "Todas as telas do Ponto abriram sem erro.");
