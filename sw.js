/**
 * Service Worker：讓線上版可以「建立捷徑／安裝到主畫面」並離線使用（電腦版、手機 App 不註冊）。
 * 策略：網路優先（拿到新版就更新快取），沒網路時用快取。教學語音第一次播放時才快取；Python 執行環境（Pyodide）由 CDN 提供，瀏覽器自己會快取。
 * 改版時 CACHE 版本號要和 js/version.js 一起改，舊快取會被清掉。
 */
const CACHE = 'pc-1.0.0';
const CORE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'favicon.ico',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/favicon-32.png',
  'css/app.css',
  'js/version.js',
  'js/ui.js',
  'js/platform.js',
  'js/course.js',
  'js/store.js',
  'js/pyrun.js',
  'js/editor.js',
  'js/ai.js',
  'js/chart.js',
  'js/app.js',
  'js/pages/home.js',
  'js/pages/catalog.js',
  'js/pages/classroom.js',
  'js/pages/records.js',
  'js/pages/lab.js',
  'js/pages/admin.js',
  'js/lessons.js',
  'js/guide.js',
  'js/pyworker.js',
  'assets/py/grader.py',
  'assets/course/index.json',
  'assets/course/A_basic1.json',
  'assets/course/B_basic2.json',
  'assets/course/C_advanced.json',
  'assets/course/D_patterns.json',
  'assets/course/E_finance.json',
  'assets/course/F_aieye.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('version.json')) return;
  e.respondWith(fetch(e.request).then((resp) => {
    if (resp.ok) { const copy = resp.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return resp;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
