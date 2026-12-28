"use strict";

/* 8단계: 오프라인에서도 열리도록 앱 껍데기(App Shell)를 캐시해 둔다 */
const CACHE_NAME = "danjeon-timer-v16";
const APP_SHELL = [
  "./",
  "index.html",
  "style.css",
  "practice-log.js",
  "app.js",
  "supabase-client.js",
  "practice-sync.js",
  "dashboard-stats.js",
  "dashboard.js",
  "journal.js",
  "manifest.json",
  "assets/heroine.webp",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
];

/* 비밀번호 재설정 링크의 토큰이 캐시에 남지 않도록, 이 경로는 캐시를 쓰지 않고 항상 네트워크로만 처리한다 */
const NETWORK_ONLY_PATHS = ["auth-callback.html"];

/* 앱 파일이 아닌 외부 주소 중 캐시해도 되는 곳(Supabase JS 라이브러리).
 * 그 밖의 외부 요청(Supabase의 일지 조회 등)은 서비스 워커가 손대지 않아 항상 최신 데이터를 받는다. */
const CACHEABLE_EXTERNAL_ORIGINS = ["https://cdn.jsdelivr.net"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

/* 캐시를 먼저 보여주고, 네트워크가 되면 최신 파일로 캐시를 갱신한다(stale-while-revalidate).
 * 오프라인이면 캐시된 파일로 대체한다. */
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const { origin } = new URL(event.request.url);
  if (origin !== self.location.origin && !CACHEABLE_EXTERNAL_ORIGINS.includes(origin)) return;

  if (NETWORK_ONLY_PATHS.some((path) => event.request.url.includes(path))) {
    event.respondWith(fetch(event.request));
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
