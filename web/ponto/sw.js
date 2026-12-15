/**
 * Service worker do Lócus Ponto (o que permite instalar no celular).
 * Guarda os arquivos do app para abrir rápido. As batidas NUNCA ficam aqui:
 * vão sempre direto para o servidor, que dá a hora oficial.
 * Ao mudar qualquer arquivo do app, aumente a VERSAO para os aparelhos atualizarem.
 */
const VERSAO = "locus-ponto-v17";
const ARQUIVOS = [
  "./",
  "./index.html",
  "./nova-senha.html",
  "./css/ponto.css",
  "./css/nova-senha.css",
  "./manifest.webmanifest",
  "./icones/icone-192.png",
  "./js/main.js",
  "./js/nova-senha.js",
  "./js/banco.js",
  "./js/estado.js",
  "./js/calculo.js",
  "./js/navegacao.js",
  "./js/rotas.js",
  "./js/instalar.js",
  "./js/digital.js",
  "./js/trava.js",
  "./js/telas/entrada.js",
  "./js/telas/bater.js",
  "./js/telas/hoje.js",
  "./js/telas/equipe.js",
  "./js/telas/ajustes.js",
  "./js/telas/conta.js",
  "./js/telas/espelho.js",
  "./js/telas/mais.js",
  "../app/css/app.css",
  "../app/js/componentes.js",
  "../compartilhado/vendor/supabase.js",
  "../compartilhado/js/config.js",
  "../compartilhado/js/html.js",
  "../compartilhado/js/formatos.js",
  "../compartilhado/js/icones.js",
  "../compartilhado/js/ui.js",
  "../compartilhado/css/fontes.css",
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
          nomes.filter((n) => n.startsWith("locus-ponto-") && n !== VERSAO).map((n) => caches.delete(n)),
        ),
      ),
  );
  self.clients.claim();
});

// Rede primeiro (versão nova), cópia guardada se estiver sem internet. Supabase passa direto.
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
