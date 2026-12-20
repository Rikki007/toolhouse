/*
 * Генерирует dist/sw.js: собирает полный список файлов сборки в precache.
 * Запускается после vite build (см. scripts.build в package.json).
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const DIST = 'dist'
const TEMPLATE = 'scripts/sw.template.js'

/** base из vite.config.ts, чтобы precache-пути не разъехались с реальной сборкой */
function readBase() {
  // Должно совпадать с base в vite.config.ts
  if (process.env.CF_PAGES || process.env.WORKERS_CI) return '/'
  return '/toolhouse/'
}

function collectFiles(dir, result = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collectFiles(full, result)
    else result.push(full)
  }
  return result
}

const base = readBase().replace(/\/?$/, '/')

// sw.js в precache не кладём: закэшированный старый SW никогда не обновится
const files = collectFiles(DIST)
  .filter((file) => path.basename(file) !== 'sw.js')
  .sort()

const urls = files.map((file) => {
  const rel = path.relative(DIST, file).split(path.sep).join('/')
  // index.html кэшируем как корень сайта: Cloudflare Workers отвечает на /index.html
  // редиректом 307 -> /, а ответ после редиректа браузер не отдаёт на навигацию из SW
  return rel === 'index.html' ? base : base + rel
})

const template = fs.readFileSync(TEMPLATE, 'utf8')

// Имя кэша зависит от содержимого сборки и шаблона SW: при реальных изменениях меняется,
// при повторной сборке без правок остаётся прежним и не заставляет качать 11 МБ заново
const signature = files
  .map((file) => `${path.relative(DIST, file)}:${fs.statSync(file).size}`)
  .concat(`template:${createHash('sha1').update(template).digest('hex')}`)
  .join('|')
const cacheName = `toolhouse-${createHash('sha1').update(signature).digest('hex').slice(0, 12)}`
const sw = template
  .replace('__CACHE_NAME__', cacheName)
  .replace('__BASE__', base)
  .replace('__PRECACHE_URLS__', JSON.stringify(urls, null, 2))

fs.writeFileSync(path.join(DIST, 'sw.js'), sw)
console.log(`sw.js сгенерирован: ${urls.length} файлов в precache, кэш ${cacheName}`)
