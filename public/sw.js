/* بيتزا وكريب القليوبي — Service Worker
   الغرض: الموقع يفتح من غير نت (أوفلاين) ويتحدث لوحده على طول من غير ما المستخدم يعمل حاجة. */
const VERSION = 'v1.0.0';
const CACHE = 'qalyouby-' + VERSION;
const FONT_CACHE = 'qalyouby-fonts-v1';
const BASE = new URL(self.registration.scope).pathname; // '/elqalyouby-pizza-crepe/'
const SHELL = BASE + 'index.html';
const PRECACHE = [
  BASE,
  SHELL,
  BASE + 'manifest.webmanifest',
  BASE + 'icon-192.png',
  BASE + 'icon-512.png',
  BASE + 'icon-maskable-512.png',
  BASE + 'apple-touch-icon.png',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const NETWORK_TIMEOUT = 4000;

const OFFLINE_HTML = '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>بيتزا وكريب القليوبي</title>'
  + '<style>html,body{margin:0;height:100%;background:#090909;color:#D4AF37;'
  + 'font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;display:flex;'
  + 'align-items:center;justify-content:center;text-align:center;padding:24px}'
  + 'h1{font-size:20px;margin:0 0 8px;color:#F8F5EF}p{color:#A8A29E;font-size:14px;margin:0}</style></head>'
  + '<body><div><h1>مفيش اتصال بالنت</h1><p>افتح التطبيق تاني أول ما النت يرجع</p></div></body></html>';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(PRECACHE.map(async (url) => {
      try {
        await cache.add(new Request(url, { cache: 'reload' }));
      } catch (err) {
        /* عنصر مش موجود؟ كمّل الباقي */
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith('qalyouby-') && key !== CACHE && key !== FONT_CACHE)
        .map((key) => caches.delete(key))
    );
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.enable(); } catch (err) {}
    }
    await self.clients.claim();
    // قول للصفحات المفتوحة إن في نسخة جديدة مسكت التحكم
    try {
      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      clientList.forEach((client) => client.postMessage({ type: 'SW_UPDATED', version: VERSION }));
    } catch (err) {}
  })());
});

// الصفحة تسأل السيرفس وركر عن نسخته
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') { self.skipWaiting(); return; }
  if (data.type === 'GET_VERSION') {
    const payload = { type: 'VERSION', version: VERSION };
    if (event.ports && event.ports[0]) event.ports[0].postMessage(payload);
    else if (event.source) event.source.postMessage(payload);
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  let url;
  try { url = new URL(request.url); } catch (err) { return; }

  // ملفات الموقع نفسه
  if (url.origin === self.location.origin) {
    if (!url.pathname.startsWith(BASE)) return; // ريبوهات تانية على نفس الدومين: سيبها
    if (request.mode === 'navigate') {
      event.respondWith(handleNavigate(event));
      return;
    }
    if (url.pathname.indexOf(BASE + 'assets/') === 0) {
      event.respondWith(cacheFirst(request, CACHE));
      return;
    }
    if (url.pathname === BASE + 'sw.js') return; // الـ SW نفسه يتحدث من الشبكة
    event.respondWith(staleWhileRevalidate(request, CACHE));
    return;
  }

  // الخطوط: تتخزن أول مرة وتشتغل أوفلاين
  if (FONT_HOSTS.indexOf(url.hostname) !== -1) {
    event.respondWith(cacheFirst(request, FONT_CACHE));
  }
  // أي حاجة تانية (تحليلات، فايربيز) تعدي عادي من غير تدخل
});

async function handleNavigate(event) {
  const request = event.request;
  if (event.preloadResponse) {
    try {
      const preloaded = await event.preloadResponse;
      if (preloaded && preloaded.ok) {
        const cache = await caches.open(CACHE);
        cache.put(SHELL, preloaded.clone());
        return preloaded;
      }
    } catch (err) {}
  }
  try {
    const response = await fetchWithTimeout(request, NETWORK_TIMEOUT);
    if (response && response.ok) {
      const cache = await caches.open(CACHE);
      cache.put(SHELL, response.clone());
      return response;
    }
    throw new Error('bad status ' + (response && response.status));
  } catch (err) {
    const cache = await caches.open(CACHE);
    const cached = (await cache.match(request)) || (await cache.match(SHELL)) || (await cache.match(BASE));
    if (cached) return cached;
    return new Response(OFFLINE_HTML, {
      status: 200,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === 'opaque')) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    return cached || Response.error();
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  if (cached) {
    return cached;
  }
  const response = await network;
  return response || Response.error();
}

function fetchWithTimeout(request, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(request).then(
      (response) => { clearTimeout(timer); resolve(response); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}
