// sw.js — DropFlow PWA
const CACHE_NAME = 'dropflow-v2';
const STATIC_ASSETS = [
    '/',
    '/index.html',
    '/login.html',
    '/payment.html',
    '/admin.html',
    '/css/style.css',
    '/css/admin.css',
    '/js/app.js',
    '/js/data.js',
    '/js/auth.js',
    '/js/admin.js',
    '/images/logo.png',
    '/images/logo1.png',
    '/images/cart.png',
    '/images/coment.png',
    '/images/menu.png',
    '/images/eye.png',
    '/images/delete.png',
    '/images/link.png',
    '/images/redact.png',
    '/images/map.png',
    '/images/pay.png',
    '/images/orig.png',
    '/images/settings.png',
    '/images/reset.png',
    '/images/placeholder.png'
];

// Установка: кэшируем статику
self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            console.log('📦 Кэшируем статику');
            return cache.addAll(STATIC_ASSETS);
        }).then(() => self.skipWaiting())
    );
});

// Активация: чистим старые кэши
self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (key !== CACHE_NAME) {
                        console.log('🗑️ Удаляем старый кэш:', key);
                        return caches.delete(key);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

// Перехват запросов
self.addEventListener('fetch', (e) => {
    const url = new URL(e.request.url);

    // Пропускаем запросы к ЮKassa, Яндекс.Картам и внешним API
    if (url.origin !== location.origin && !url.pathname.startsWith('/api/')) {
        return; 
    }

    // Для API: Network First (сеть важнее)
    if (url.pathname.startsWith('/api/')) {
        e.respondWith(
            fetch(e.request).then((response) => {
                // Кэшируем успешные GET-запросы к API
                if (e.request.method === 'GET' && response.ok) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
                }
                return response;
            }).catch(() => {
                // Если сети нет — отдаем из кэша (только для GET)
                if (e.request.method === 'GET') {
                    return caches.match(e.request);
                }
            })
        );
        return;
    }

    // Для статики: Cache First (кэш важнее)
    e.respondWith(
        caches.match(e.request).then((cached) => {
            return cached || fetch(e.request).then((response) => {
                // Кэшируем новые картинки или скрипты на лету
                if (response.ok) {
                    const clone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
                }
                return response;
            });
        }).catch(() => {
            // Если ничего нет — отдаем index.html (для SPA-роутинга)
            if (e.request.mode === 'navigate') {
                return caches.match('/index.html');
            }
        })
    );
});