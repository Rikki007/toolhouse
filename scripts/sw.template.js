/*
 * Service Worker ToolHouse: полный precache сборки — приложение работает офлайн.
 *
 * ЭТО ШАБЛОН. dist/sw.js генерируется скриптом scripts/generate-sw.mjs
 * после vite build; править вручную нужно только этот файл.
 */

const CACHE_NAME = '__CACHE_NAME__'
const BASE = '__BASE__'
const PRECACHE_URLS = __PRECACHE_URLS__

/*
 * Установка: скачиваем и кладём в кэш весь билд (первый визит = ~11 МБ).
 * Сразу активируем новую версию: иначе Telegram WebView может остаться
 * на старом закэшированном бандле и не увидеть обновление.
 */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  )
})

/* Активация: удаляем кэши предыдущих версий и берём открытые вкладки под контроль */
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(
      keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
    )
    await self.clients.claim()
  })())
})

/* Игрок нажал «Обновить» в баннере — активируем новый SW сразу */
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

/* Сколько ждём свежий index.html из сети, прежде чем отдать кэш */
const NAVIGATION_TIMEOUT_MS = 4000

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs)
    fetch(request).then(
      (response) => {
        clearTimeout(timer)
        resolve(response)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return

  /*
   * Роутинга нет: любая навигация — это корень сайта (index.html).
   * Сначала пробуем сеть (свежая сборка сразу после деплоя), кэш — запасной
   * вариант офлайн. Иначе Telegram WebView мог неделями крутить старый бандл.
   */
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS)
        if (fresh && fresh.ok) {
          const cache = await caches.open(CACHE_NAME)
          cache.put(BASE, unredirect(fresh.clone()))
          return unredirect(fresh)
        }
      } catch {
        /* нет сети или таймаут — ниже отдадим кэш */
      }
      const cached = await caches.match(BASE)
      return unredirect(cached) || fetch(request)
    })())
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
