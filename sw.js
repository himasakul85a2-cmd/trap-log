
const CACHE_NAME = "trap-log-v4";

const FILES = [
    "./",
    "./index.html",
    "./style.css",
    "./app.js",
    "./manifest.webmanifest",
    "./icon-192.png",
    "./icon-512.png"
];

// ========================================
// オフライン用ファイル保存
// ========================================

self.addEventListener("install", event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(FILES))
            .then(() => self.skipWaiting())
    );
});

// ========================================
// 古いキャッシュ削除
// ========================================

self.addEventListener("activate", event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys
                    .filter(key =>
                        key.startsWith("trap-log-") &&
                        key !== CACHE_NAME
                    )
                    .map(key => caches.delete(key))
            )
        ).then(() => self.clients.claim())
    );
});

// ========================================
// オフライン読み込み
// ========================================

self.addEventListener("fetch", event => {
    if (event.request.method !== "GET") {
        return;
    }

    if (
        new URL(event.request.url).origin !==
        self.location.origin
    ) {
        return;
    }

    event.respondWith(
        fetch(event.request).catch(async () => {
            const cached = await caches.match(
                event.request
            );

            if (cached) {
                return cached;
            }

            if (event.request.mode === "navigate") {
                const page = await caches.match(
                    "./index.html"
                );

                if (page) {
                    return page;
                }
            }

            return Response.error();
        })
    );
});
