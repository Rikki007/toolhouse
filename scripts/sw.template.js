/*
 * Service Worker ToolHouse: полный precache сборки — приложение работает офлайн.
 *
 * ЭТО ШАБЛОН. dist/sw.js генерируется скриптом scripts/generate-sw.mjs
 * после vite build; править вручную нужно только этот файл.
 */

const CACHE_NAME = '__CACHE_NAME__'
const BASE = '__BASE__'
const PRECACHE_URLS = __PRECACHE_URLS__

/* Установка: скачиваем и кладём в кэш весь билд (первый визит = ~11 МБ) */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  )
})

/* Активация: удаляем кэши предыдущих версий */
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(
      keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
    )
  })())
})

/* Игрок нажал «Обновить» в баннере — активируем новый SW сразу */
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  /* Роутинга нет: любая навигация — это корень сайта (index.html) из кэша, сеть — запасной вариант */
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match(BASE).then((cached) => unredirect(cached) || fetch(request))
    )
    return
  }

  /* Всё остальное уже в precache; сеть — на случай неполного кэша */
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(
      (cached) => unredirect(cached) || fetch(request)
    )
  )
})

/* Ответ, полученный после редиректа, браузер не принимает на навигацию из SW — пересобираем как обычный */
function unredirect(response) {
  if (!response || !response.redirected) return response
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
}
