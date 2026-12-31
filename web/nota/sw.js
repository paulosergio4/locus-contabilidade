/**
 * Service worker do Lócus Nota (o que permite instalar no celular).
 * Guarda os arquivos do app para abrir rápido. As notas NUNCA ficam aqui:
 * vão sempre direto para o servidor.
 * Ao mudar qualquer arquivo do app, aumente a VERSAO para os aparelhos atualizarem.
 */
const VERSAO = "locus-nota-v7";
const ARQUIVOS = [
  "./",
  "./index.html",
  "./css/nota.css",
  "./manifest.webmanifest",
  "./icones/icone-180.png",
  "./icones/icone-192.png",
  "./icones/icone-512.png",
  "./icones/icone-mascara-512.png",
  "./js/main.js",
  "./js/banco.js",
  "./js/estado.js",
  "./js/calculo.js",
  "./js/receita.js",
  "./js/servicos.js",
  "./js/erros-fiscais.js",
  "./js/procuracao.js",
  "./js/arquivos.js",
  "./js/pacotes.js",
  "./js/planilha.js",
  "./js/importar-planilha.js",
  "./js/navegacao.js",
  "./js/telas/entrada.js",
  "./js/telas/inicio.js",
  "./js/telas/emitir.js",
  "./js/telas/notas.js",
  "./js/telas/clientes.js",
  "./js/telas/itens.js",
  "./js/telas/guias.js",
  "./js/telas/conta.js",
  "../app/css/app.css",
  "../app/js/componentes.js",
  "../compartilhado/vendor/supabase.js",
  "../compartilhado/js/config.js",
  "../compartilhado/js/html.js",
  "../compartilhado/js/formatos.js",
  "../compartilhado/js/icones.js",
  "../compartilhado/js/ui.js",
  "../compartilhado/css/fontes.css",
  "../compartilhado/fontes/mulish-latin-300-normal.woff2",
  "../compartilhado/fontes/mulish-latin-400-normal.woff2",
  "../compartilhado/fontes/mulish-latin-600-normal.woff2",
  "../compartilhado/fontes/mulish-latin-700-normal.woff2",
  "../compartilhado/fontes/mulish-latin-800-normal.woff2",
];

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(VERSAO).then((cache) => cache.addAll(ARQUIVOS)));
  self.skipWaiting();
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes.filter((n) => n.startsWith("locus-nota-") && n !== VERSAO).map((n) => caches.delete(n)),
        ),
      ),
  );
  self.clients.claim();
});

// Rede primeiro (versão nova), cópia guardada se estiver sem internet. Supabase e Receita passam direto.
self.addEventListener("fetch", (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== "GET" || url.origin !== self.location.origin) return;
  evento.respondWith(
    fetch(evento.request)
      .then((resposta) => {
        if (resposta.ok) {
          const copia = resposta.clone();
          caches.open(VERSAO).then((cache) => cache.put(evento.request, copia));
        }
        return resposta;
      })
      .catch(() => caches.match(evento.request).then((r) => r ?? caches.match("./index.html"))),
  );
});
