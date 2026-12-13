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
];
for (const [papel, telas] of cenarios) {
  for (const [nome, viewport] of [
    ["celular", { width: 390, height: 844 }],
    ["computador", { width: 1366, height: 860 }],
  ]) {
    const pagina = await navegador.newPage({ viewport });
    await pagina.context().grantPermissions([]);
    pagina.on("pageerror", (e) => erros.push(`${papel}/${nome}: ${e.message}`));
    pagina.on("console", (m) => m.type() === "error" && erros.push(`${papel}/${nome} console: ${m.text()}`));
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
await navegador.close();
servidor.close();
console.log(erros.length ? `Problemas:\n${erros.join("\n")}` : "Todas as telas do Ponto abriram sem erro.");
