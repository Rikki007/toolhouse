/**
 * Облачная синхронизация сейва через Supabase (Anonymous Auth + таблица saves).
 *
 * Модель: localStorage — основной сейв (офлайн-first), облако — фоновая копия.
 * Конфликт решается по времени последнего сохранения (savedAt): побеждает более
 * свежая версия. При совпадении времени побеждает облако (другое устройство).
 *
 * Триггеры выгрузки: запуск (после входа в игру), событие online, каждые 5 минут,
 * крупные события (покупка, квест, найм в смену), скрытие вкладки/закрытие страницы.
 * Триггеры загрузки: запуск игры и возвращение вкладки на экран.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { AppState } from '../state/state.ts'
import { getTelegramInitData, getTelegramStartParam, isTelegramWebApp } from './telegramWebApp.ts'

/** Ключ localStorage с включённостью облачной синхронизации */
const ENABLED_KEY = 'toolhouse_cloud_sync_enabled'

/** Минимальный интервал между авто-выгрузками (событийные синки троттлятся) */
const AUTO_PUSH_INTERVAL_MS = 60_000
/** Периодическая выгрузка каждые 5 минут */
const PERIODIC_PUSH_MS = 300_000
/** Интервал повторных попыток при ошибке сети */
const RETRY_PUSH_MS = 120_000
/** Дедупликация загрузки при возврате на экран */
const PULL_DEDUPE_MS = 30_000

export type CloudSyncStatus = 'off' | 'disabled' | 'waiting' | 'syncing' | 'synced' | 'error'

export interface CloudSyncInfo {
  status: CloudSyncStatus
  /** Время последнего успешного сохранения в облако (0 — ещё не было) */
  lastPushAt: number
  /** Время последней успешной загрузки из облака (0 — ещё не было) */
  lastPullAt: number
}

interface SavesRow {
  data: Partial<AppState>
  saved_at: number
  rev: number
}

/** applyRemoteState принимает Partial<AppState>, хук тоже */
type RemoteLoadedHandler = (state: Partial<AppState>) => void

/** Конфликт сейвов при переключении на привязанный к Telegram профиль */
export interface TelegramConflict {
  /** Сейв из браузера (облачная строка привязанного профиля) */
  browserSave: { data: Partial<AppState>; savedAt: number; rev: number }
  /** Локальный сейв, который был в Telegram WebView до переключения */
  telegramSave: AppState
}

/** Ответ Edge Function telegram-auth */
interface TelegramAuthResponse {
  linked?: boolean
  user_id?: string
  token_hash?: string
  verification_type?: string
  token?: string
  error?: string
  /** Временная диагностика ошибки проверки initData */
  debug?: Record<string, unknown>
}

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** Клиент создаётся один раз; null — ключи не заданы или инициализация упала */
let client: SupabaseClient | null = null
let initFailed = false
let userId: string | null = null

/**_rev из последней успешной выгрузки — защита от гонки параллельных upsert */
let lastRev = -1
let pushTimerId: number | null = null
let periodicTimerId: number | null = null
let retryTimerId: number | null = null
let lastPushAt = 0
let lastPullAt = 0
let lastAutoPushAt = 0
let lastPullCheckAt = 0
let status: CloudSyncStatus = 'off'
let syncEnabled = true
let started = false

/** Защита от гонки параллельных выгрузок: пока один upsert в полёте, следующий ждёт */
let pushInFlight = false
/** Отложенная выгрузка, запрошенная во время текущей (например, покупка во время синка) */
let pendingPush: { reason?: string; keepalive?: boolean } | null = null
/** Добавить keepalive следующему запросу к таблице saves (переживает закрытие WebView) */
let keepaliveNextSave = false

/** Максимальный размер тела для keepalive-запроса (лимит браузеров — 64 КБ) */
const KEEPALIVE_MAX_BODY = 60_000

/** Данные для выгрузки/загрузки: подключает main.ts при старте игры */
let getSnapshot: (() => AppState) | null = null
let onRemoteLoaded: RemoteLoadedHandler | null = null
/** Отметить локальный сейв свежим (lastSaveTime = сейчас) перед выгрузкой */
let touchSave: (() => void) | null = null

/** Конфликт браузерного и Telegram-сейвов, ждущий выбора игрока */
let pendingTelegramConflict: TelegramConflict | null = null
/** Диагностика последней попытки входа через Telegram (для экрана настроек) */
let telegramAuthDebug = ''

/** Уведомляет UI о смене статуса */
const listeners = new Set<(info: CloudSyncInfo) => void>()

function setStatus(next: CloudSyncStatus): void {
  if (status === next) return
  status = next
  notify()
}

function notify(): void {
  const info = getCloudSyncInfo()
  for (const listener of listeners) listener(info)
}

/** Инициализация: клиент + анонимный вход. Вызывается один раз из main.ts. */
export async function initCloudSync(): Promise<void> {
  if (started) return
  started = true

  if (!url || !anonKey) {
    initFailed = true
    return
  }

  try {
    client = createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      global: {
        fetch: (input, init) => {
          const requestUrl =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
          if (keepaliveNextSave && requestUrl.includes('/rest/v1/saves')) {
            keepaliveNextSave = false
            const body = init?.body
            const tooLarge = typeof body === 'string' && body.length > KEEPALIVE_MAX_BODY
            if (!tooLarge) return fetch(input, { ...init, keepalive: true })
          }
          return fetch(input, init)
        },
      },
    })

    syncEnabled = readEnabled()
    setStatus(syncEnabled ? 'waiting' : 'disabled')

    // Сначала пробуем взять уже сохранённую в localStorage сессию:
    // signInAnonymously() каждый вызов создаёт НОВОГО пользователя,
    // поэтому без этой проверки на каждый вход появлялась новая строка в saves
    const { data: sessionData } = await client.auth.getSession()
    let user = sessionData.session?.user ?? null

    // Telegram Mini App: получаем сессию профиля, привязанного к Telegram ID
    // (общий прогресс с браузером). initData проверяется по подписи на сервере.
    if (syncEnabled && isTelegramWebApp()) {
      const initData = getTelegramInitData()
      const startParam = getTelegramStartParam()
      telegramAuthDebug =
        `tg: initData=${initData.length} start=${startParam ? startParam.slice(0, 8) + '…' : 'нет'}`
      if (initData) {
        const auth = await requestTelegramAuth(initData, startParam)
        if (auth?.error) {
          telegramAuthDebug += ` err=${auth.error} ${JSON.stringify(auth.debug ?? {})}`
        } else {
          telegramAuthDebug += ` auth=${auth ? JSON.stringify(auth) : 'null'}`
        }
        if (auth?.linked && auth.user_id && auth.token_hash && auth.verification_type) {
          const previousUserId = user?.id ?? null
          if (previousUserId !== auth.user_id) {
            const previousSave = getSnapshot?.() ?? null
            const { error: verifyError } = await client.auth.verifyOtp({
              token_hash: auth.token_hash,
              type: auth.verification_type,
            })
            if (verifyError) {
              telegramAuthDebug += ` verifyErr=${verifyError.message}`
              console.error('Не удалось войти в привязанный профиль Telegram', verifyError)
            } else {
              const { data: newSession } = await client.auth.getSession()
              user = newSession.session?.user ?? null
              telegramAuthDebug += ` session=${user?.id ?? 'null'}`
              // Сбрасываем метаданные синка: дальше работаем с другим профилем
              lastRev = -1
              lastAutoPushAt = 0
              lastPullCheckAt = 0
              lastPullAt = 0
              lastPushAt = 0
              if (user?.id === auth.user_id) {
                await prepareLinkedProfile(auth.user_id, previousSave)
              }
            }
          } else {
            telegramAuthDebug += ' same-user'
          }
        } else if (auth && !auth.linked && auth.error) {
          console.warn('Привязка Telegram не выполнена:', auth.error)
        }
      }
    }

    if (!user) {
      const { data, error } = await client.auth.signInAnonymously()
      if (error) throw error
      user = data.user ?? null
    }

    userId = user?.id ?? null
    if (!userId) throw new Error('Не удалось получить пользователя (signInAnonymously)')
  } catch (error) {
    // Без сети или с ошибками проекта игра продолжает работать на localStorage
    console.error('Не удалось инициализировать облачную синхронизацию', error)
    initFailed = true
    client = null
    userId = null
    setStatus('off')
  }
}

/** Вызов Edge Function telegram-auth */
async function requestTelegramAuth(initData: string, startParam = ''): Promise<TelegramAuthResponse | null> {
  if (!url || !anonKey) return null
  try {
    const response = await fetch(`${url}/functions/v1/telegram-auth`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${anonKey}`,
      },
      body: JSON.stringify({ action: 'telegram-auth', initData, startParam }),
    })
    const data = (await response.json().catch(() => null)) as TelegramAuthResponse | null
    if (!response.ok) {
      console.error('Ошибка авторизации Telegram:', response.status, data?.error ?? data)
      return data ?? { error: 'request_failed' }
    }
    return data
  } catch (error) {
    console.error('Не удалось выполнить авторизацию Telegram', error)
    return null
  }
}

/** Есть ли в сейве реальный прогресс (а не только что созданный пустой профиль) */
function hasProgress(state: Partial<AppState>): boolean {
  const money = typeof state.money === 'number' ? state.money : 0
  const xp = typeof state.xpMoney === 'number' ? state.xpMoney : 0
  const clicks = typeof state.clicks === 'number' ? state.clicks : 0
  return money > 0 || xp > 0 || clicks > 0
}

/** Похоже ли, что это один и тот же сейв (одинаковый прогресс) */
function savesLookSame(a: Partial<AppState>, b: Partial<AppState>): boolean {
  return (
    (a.money ?? 0) === (b.money ?? 0) &&
    (a.xpMoney ?? 0) === (b.xpMoney ?? 0) &&
    (a.clicks ?? 0) === (b.clicks ?? 0)
  )
}

/**
 * После переключения на привязанный профиль сравниваем локальный сейв
 * (бывший Telegram-профиль) с облачным сейвом браузера:
 * - в браузере есть прогресс, локально пусто — сразу берём браузерный сейв;
 * - локально есть прогресс, в браузере пусто — оставляем прогресс Telegram;
 * - прогресс есть и там, и там — ждём выбора игрока (модалка конфликта).
 */
async function prepareLinkedProfile(
  linkedUserId: string,
  previousSave: AppState | null,
): Promise<void> {
  if (!client) return
  const localSave = previousSave ?? getSnapshot?.() ?? null

  let row: SavesRow | null = null
  try {
    const { data, error } = await client
      .from('saves')
      .select('data, saved_at, rev')
      .eq('user_id', linkedUserId)
      .maybeSingle()
    if (error) throw error
    row = data as SavesRow | null
  } catch (error) {
    console.error('Не удалось проверить облачный сейв привязанного профиля', error)
    return
  }

  const browserHasProgress = Boolean(row?.data && hasProgress(row.data))
  const localHasProgress = Boolean(localSave && hasProgress(localSave))
  if (!browserHasProgress && !localHasProgress) return

  if (browserHasProgress && !localHasProgress && row?.data) {
    // В браузере есть прогресс, а в Telegram — пустой новый профиль: берём браузерный сейв
    onRemoteLoaded?.(row.data)
    lastRev = row.rev
    lastPushAt = row.saved_at
    lastPullAt = Date.now()
    lastPullCheckAt = Date.now()
    setStatus('synced')
    return
  }

  if (localHasProgress && !browserHasProgress) {
    // В Telegram есть прогресс, а в браузере пусто (или облака ещё нет): сохраняем Telegram
    keepTelegramSave()
    return
  }

  if (localSave && row?.data && savesLookSame(localSave, row.data)) {
    // Прогресс совпадает — конфликта нет
    lastRev = row.rev
    lastPushAt = row.saved_at
    lastPullCheckAt = Date.now()
    return
  }

  pendingTelegramConflict = {
    browserSave: { data: row!.data, savedAt: row!.saved_at, rev: row!.rev },
    telegramSave: localSave!,
  }
}

/** Делает локальный сейв свежее облачного, чтобы следующая выгрузка его не проиграла */
function keepTelegramSave(): void {
  touchSave?.()
  lastRev = -1
  lastPullCheckAt = 0
}

/** Конфликт сейвов, ожидающий выбора игрока (null — конфликта нет) */
export function getPendingTelegramConflict(): TelegramConflict | null {
  return pendingTelegramConflict
}

/** Диагностика входа через Telegram для экрана настроек */
export function getTelegramAuthDebug(): string {
  return telegramAuthDebug
}

/** Сохраняет проигравший сейв в резервную копию (таблица save_backups) */
async function backupSave(data: Partial<AppState> | AppState, reason: string): Promise<void> {
  if (!client || !userId) return
  try {
    const { error } = await client.from('save_backups').insert({ user_id: userId, data, reason })
    if (error) throw error
  } catch (error) {
    console.error('Не удалось сохранить резервную копию сейва', error)
  }
}

/**
 * Применяет выбор игрока при конфликте браузер ↔ Telegram.
 * Проигравший сейв предварительно уходит в резервную копию.
 */
export async function resolveTelegramConflict(choice: 'browser' | 'telegram'): Promise<void> {
  const conflict = pendingTelegramConflict
  pendingTelegramConflict = null
  if (!conflict) return

  if (choice === 'browser') {
    await backupSave(conflict.telegramSave, 'telegram-conflict')
    onRemoteLoaded?.(conflict.browserSave.data)
    lastRev = conflict.browserSave.rev
    lastPushAt = conflict.browserSave.savedAt
    lastPullAt = Date.now()
    lastPullCheckAt = Date.now()
    setStatus('synced')
    return
  }

  await backupSave(conflict.browserSave.data, 'browser-conflict')
  keepTelegramSave()
}

/**
 * Создаёт одноразовый токен привязки для deep link «Открыть в Telegram».
 * Возвращает токен либо код ошибки.
 */
export async function createTelegramLinkToken(): Promise<{ token?: string; error?: string }> {
  if (!isCloudSyncAvailable() || !client || !url || !anonKey) return { error: 'cloud_unavailable' }
  try {
    const { data: sessionData } = await client.auth.getSession()
    const accessToken = sessionData.session?.access_token
    if (!accessToken) return { error: 'no_session' }

    const response = await fetch(`${url}/functions/v1/telegram-auth`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ action: 'create-link-token' }),
    })
    const data = (await response.json().catch(() => null)) as TelegramAuthResponse | null
    if (!response.ok || !data?.token) return { error: data?.error ?? 'request_failed' }
    return { token: data.token }
  } catch (error) {
    console.error('Не удалось получить ссылку для Telegram', error)
    return { error: 'network' }
  }
}

/** Привязан ли текущий профиль (браузер) к Telegram-аккаунту */
export async function isTelegramLinked(): Promise<boolean> {
  if (!isCloudSyncAvailable() || !client || !userId) return false
  try {
    const { data, error } = await client
      .from('telegram_links')
      .select('telegram_id')
      .eq('user_id', userId)
      .maybeSingle()
    if (error) return false
    return Boolean(data)
  } catch {
    return false
  }
}

/** Включена ли синхронизация в настройках (умолчанию — да) */
function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== '0'
  } catch {
    return true
  }
}

/**
 * Включена ли синхронизация по настройке (читается из localStorage).
 * Для UI до инициализации клиента — до signInAnonymously.
 */
export function isCloudSyncEnabled(): boolean {
  return readEnabled()
}

/** Включение/выключение синхронизации из настроек */
export function setCloudSyncEnabled(enabled: boolean): void {
  syncEnabled = enabled
  try {
    localStorage.setItem(ENABLED_KEY, enabled ? '1' : '0')
  } catch { /* ignore */ }
  // Статус: выключено вручную / ошибка / ожидание выгрузки
  if (!enabled) {
    setStatus('disabled')
  } else if (status === 'disabled') {
    setStatus('waiting')
  }
  if (enabled) void pushSave({ reason: 'settings' })
}

/** Текущий статус для UI */
export function getCloudSyncInfo(): CloudSyncInfo {
  return { status, lastPushAt, lastPullAt }
}

export function subscribeCloudSync(listener: (info: CloudSyncInfo) => void): () => void {
  listeners.add(listener)
  listener(getCloudSyncInfo())
  return () => {
    listeners.delete(listener)
  }
}

/** Доступен ли сейчас облачный сейв (ключи заданы и вход прошёл) */
export function isCloudSyncAvailable(): boolean {
  return client !== null && userId !== null && !initFailed
}

/**
 * Запускает периодические выгрузки и слушатели событий (online/visibility).
 * Вызывается при старте игры; повторные вызовы игнорируются.
 */
export function startCloudSync(): void {
  if (pushTimerId !== null || periodicTimerId !== null) return

  // Триггеры выгрузки: online, скрытие вкладки, закрытие страницы
  window.addEventListener('online', () => {
    void pushSave({ reason: 'online' })
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void pushSave({ reason: 'hidden' })
  })
  window.addEventListener('beforeunload', () => {
    void pushSave({ reason: 'unload', keepalive: true })
  })

  // Периодическая выгрузка каждые 5 минут
  periodicTimerId = window.setInterval(() => {
    void pushSave({ reason: 'periodic' })
  }, PERIODIC_PUSH_MS)
}

/**
 * Останавливает периодические выгрузки (при выходе из игры).
 * Слушатели online/visibility остаются — они дешёвые.
 */
export function stopCloudSync(): void {
  if (periodicTimerId !== null) {
    clearInterval(periodicTimerId)
    periodicTimerId = null
  }
}

/**
 * Загружает сейв из облака, если он свежее локального.
 * Возвращает true, если состояние было заменено на облачное.
 */
export async function pullSave(): Promise<boolean> {
  if (!isCloudSyncAvailable() || !syncEnabled || !getSnapshot) return false
  if (Date.now() - lastPullCheckAt < PULL_DEDUPE_MS) return false

  setStatus('syncing')
  try {
    const { data, error } = await client!
      .from('saves')
      .select('data, saved_at, rev')
      .eq('user_id', userId!)
      .maybeSingle()
    if (error) throw error
    const row = data as SavesRow | null
    if (!row || !row.data) {
      // В облаке ещё нет сейва — первым его создаст следующая выгрузка
      lastPullCheckAt = Date.now()
      setStatus('synced')
      return false
    }

    const local = getSnapshot()
    const localAt = typeof local.lastSaveTime === 'number' ? local.lastSaveTime : 0
    // Побеждает более свежая версия; при равенстве времени — облако (другое устройство)
    if (row.saved_at <= localAt) {
      // Запоминаем rev облака, чтобы следующая выгрузка продолжила нумерацию
      lastRev = row.rev
      lastPullCheckAt = Date.now()
      setStatus('synced')
      return false
    }

    onRemoteLoaded?.(row.data)
    lastPullAt = Date.now()
    lastPullCheckAt = Date.now()
    lastRev = row.rev
    lastPushAt = row.saved_at
    setStatus('synced')
    return true
  } catch (error) {
    console.error('Не удалось загрузить сейв из облака', error)
    setStatus('error')
    return false
  }
}

/**
 * Выгружает текущий сейв в облако.
 * reason: 'manual' — крупное событие (без троттлинга), иначе — авто-выгрузка.
 */
export async function pushSave(options?: { reason?: string; keepalive?: boolean }): Promise<boolean> {
  if (!isCloudSyncAvailable() || !syncEnabled || !getSnapshot) return false
  const isMajorEvent = !options || options.reason === undefined || options.reason === 'manual'
  if (!isMajorEvent && Date.now() - lastAutoPushAt < AUTO_PUSH_INTERVAL_MS) {
    return false
  }
  // Пока идёт выгрузка, не запускаем вторую параллельно (иначе старый снимок
  // может перезаписать новый). Крупное событие не теряем — выполним после текущей.
  if (pushInFlight) {
    if (!pendingPush || isMajorEvent) pendingPush = options ?? {}
    return false
  }
  lastAutoPushAt = Date.now()

  const snapshot = getSnapshot()
  const savedAt = typeof snapshot.lastSaveTime === 'number' ? snapshot.lastSaveTime : Date.now()

  pushInFlight = true
  if (options?.keepalive) keepaliveNextSave = true
  setStatus('syncing')
  try {
    const nextRev = lastRev + 1
    const { error } = await client!
      .from('saves')
      .upsert(
        { user_id: userId!, data: snapshot, saved_at: savedAt, rev: nextRev, updated_at: new Date().toISOString() },
        { onConflict: 'user_id' },
      )
    if (error) throw error
    lastRev = nextRev
    lastPushAt = savedAt
    setStatus('synced')
    return true
  } catch (error) {
    console.error('Не удалось сохранить сейв в облако', error)
    setStatus('error')
    // Повторим через 2 минуты, если ошибка не сетевая-одиночная
    if (retryTimerId === null) {
      retryTimerId = window.setTimeout(() => {
        retryTimerId = null
        void pushSave({ reason: 'retry' })
      }, RETRY_PUSH_MS)
    }
    return false
  } finally {
    keepaliveNextSave = false
    pushInFlight = false
    const next = pendingPush
    pendingPush = null
    if (next) void pushSave(next)
  }
}

/**
 * Подключает main.ts: функции снимка состояния и применения облачного сейва.
 * Вызывается один раз при старте игры.
 */
export function registerCloudSyncHooks(hooks: {
  getSnapshot: () => AppState
  onRemoteLoaded: RemoteLoadedHandler
  touchSave: () => void
}): void {
  getSnapshot = hooks.getSnapshot
  onRemoteLoaded = hooks.onRemoteLoaded
  touchSave = hooks.touchSave
}
