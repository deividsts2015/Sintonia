self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  // Áudio do aparelho é servido pelo APK via shouldInterceptRequest.
  // Se o service worker fizer fetch() aqui, a requisição desvia dessa
  // interceptação (vai para a rede/CORS) e a faixa não toca no WebView.
  // Requisições de mídia/Range também ficam fora do SW pelo mesmo motivo.
  if (
    url.pathname.startsWith("/__device_audio/") ||
    url.hostname === "sintonia.local" ||
    event.request.destination === "audio" ||
    event.request.destination === "video" ||
    event.request.headers.has("range")
  ) {
    return;
  }
  event.respondWith(fetch(event.request));
});
