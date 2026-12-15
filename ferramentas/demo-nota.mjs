// Monta uma demonstração do Lócus Nota que roda sem banco: o app de verdade (web/nota) com o
// Supabase de mentira dos testes visuais (testes/visual/supabase-falso-nota.js) e uma barra
// no topo para trocar o cenário (situação da autorização da Lócus e plano).
// Serve para mostrar e testar as telas sem login e sem mexer em dados reais.
//
// Uso: node ferramentas/demo-nota.mjs <pasta-de-saida> [pdf-de-exemplo]
// A pasta sai pronta para publicar como página estática (index.html na raiz).
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const raiz = new URL("../web/", import.meta.url).pathname;
const saida = process.argv[2];
const pdfExemplo = process.argv[3];
if (!saida) throw new Error("Uso: node ferramentas/demo-nota.mjs <pasta-de-saida> [pdf-de-exemplo]");

await rm(saida, { recursive: true, force: true });
await mkdir(saida, { recursive: true });

// O app e o que ele usa de compartilhado, como estão no site.
for (const pasta of ["nota", "compartilhado", "app/js", "app/css"]) {
  await cp(join(raiz, pasta), join(saida, pasta), { recursive: true });
}
await rm(join(saida, "nota/sw.js"), { force: true });

// Supabase de mentira no lugar do de verdade, e configuração de demonstração.
await cp(
  new URL("../testes/visual/supabase-falso-nota.js", import.meta.url),
  join(saida, "compartilhado/vendor/supabase.js"),
);
await writeFile(
  join(saida, "compartilhado/js/config.js"),
  `// Demonstração: nada aqui fala com o Supabase de verdade.
export const CONFIG = Object.freeze({ supabaseUrl: "http://demo", supabaseChave: "demo", urlApp: "", whatsapp: "5537000000000" });
export function supabaseConfigurado() { return true; }
`,
);
if (pdfExemplo) await cp(pdfExemplo, join(saida, "exemplo-nota.pdf"));
await writeFile(
  join(saida, "exemplo-nota.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Exemplo da demonstração do Lócus Nota: o XML de verdade vem da Sefin Nacional. -->\n<NFSe/>\n`,
);

// Página: a do app, com os caminhos a partir da raiz e a barra de cenários no topo.
let pagina = await readFile(join(raiz, "nota/index.html"), "utf8");
const corpo = pagina.slice(pagina.indexOf("<body>") + 6, pagina.indexOf("</body>"));
const barra = `
    <!-- Barra da demonstração: troca o cenário e recarrega -->
    <div class="demo" role="region" aria-label="Demonstração com dados de exemplo">
      <select id="demo-procuracao" aria-label="Situação da autorização da Lócus">
        <option value="nao_feita">Demo: falta autorizar</option>
        <option value="informada">Demo: autorização enviada</option>
        <option value="confirmada">Demo: autorizada</option>
        <option value="recusada">Demo: Receita não achou</option>
      </select>
      <select id="demo-papel" aria-label="Plano">
        <option value="mei">Plano MEI</option>
        <option value="empresa">Plano Empresa</option>
      </select>
    </div>`;
pagina = `<meta charset="utf-8">
<title>Lócus Nota demo</title>
<meta name="claude:search" content="Demonstração do Lócus Nota, app de notas fiscais de serviço para MEI e pequenas empresas. Mostra as telas de início, emitir nota, notas, clientes, guias e conta com dados de exemplo, incluindo a autorização para a Lócus emitir pela empresa. Uma barra no topo troca o cenário.">
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="compartilhado/css/fontes.css" />
<link rel="stylesheet" href="app/css/app.css" />
<link rel="stylesheet" href="nota/css/nota.css" />
<style>
  .demo{position:sticky;top:0;z-index:50;display:flex;flex-wrap:nowrap;gap:6px 14px;align-items:center;
    padding:8px max(16px,env(safe-area-inset-right,0px)) 8px max(16px,env(safe-area-inset-left,0px));
    background:#4f5b46;color:#f1ece4;font:600 13px/1.3 Mulish,system-ui,sans-serif}
  .demo select{flex:1 1 0;width:auto!important;min-width:0;margin:0!important;font:inherit;font-size:16px;padding:4px 8px;border-radius:8px;border:0;background:#f1ece4;color:#2b2826;min-height:36px}
  #demo-procuracao{flex-grow:2}
</style>
<script src="compartilhado/vendor/supabase.js" defer></script>
<script src="nota/js/main.js" type="module"></script>
${barra}
${corpo}
<script>
{
  const ler = (k, padrao) => { try { return localStorage.getItem("demo-" + k) || padrao; } catch (_) { return padrao; } };
  for (const [k, padrao] of [["procuracao", "nao_feita"], ["papel", "mei"]]) {
    const campo = document.getElementById("demo-" + k);
    campo.value = ler(k, padrao);
    campo.addEventListener("change", () => {
      try { localStorage.setItem("demo-" + k, campo.value); } catch (_) {}
      location.hash = "#/inicio";
      location.reload();
    });
  }
  // A demonstração começa em "Falta autorizar", para mostrar o passo a passo.
  try { if (!localStorage.getItem("demo-procuracao")) localStorage.setItem("demo-procuracao", "nao_feita"); } catch (_) {}
}
</script>
`;
// O app pede o manifest e ícones relativos a nota/.
pagina = pagina.replaceAll('href="icones/', 'href="nota/icones/');
await writeFile(join(saida, "index.html"), pagina);
console.log(`Demonstração pronta em ${saida}`);
