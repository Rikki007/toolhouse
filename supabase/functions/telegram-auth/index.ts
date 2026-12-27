/**
 * Edge Function telegram-auth: авторизация в Supabase по данным Telegram Mini App.
 *
 * Два действия (POST, JSON):
 * 1. { action: 'create-link-token' } + заголовок Authorization: Bearer <access_token>
 *    — создаёт одноразовый токен для deep link https://t.me/<bot>/<app>?startapp=<token>.
 * 2. { action: 'telegram-auth', initData }
 *    — проверяет подпись initData, при start_param привязывает Telegram к профилю,
 *      а для уже привязанного Telegram выдаёт одноразовый token_hash для входа
 *      в тот же профиль Supabase Auth (общий сейв с браузером).
 *
 * Деплой: supabase functions deploy telegram-auth --no-verify-jwt
 * Секрет: supabase secrets set TELEGRAM_BOT_TOKEN=<токен бота из BotFather>
 */
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

/** Сколько секунд initData считается свежим */
const INIT_DATA_MAX_AGE_SEC = 3600
/** Время жизни токена привязки (deep link) */
const LINK_TOKEN_TTL_SEC = 10 * 60
/** Домен служебных email для анонимных профилей, привязанных к Telegram */
const SERVICE_EMAIL_DOMAIN = 'users.toolhouse.by'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function hmacSha256(keyBytes: Uint8Array, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ])
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data))
  return new Uint8Array(signature)
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return toHex(new Uint8Array(digest))
}

function randomToken(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

interface InitDataResult {
  params?: Record<string, string>
  error?: string
  /** Диагностика при ошибке проверки (не секретные данные) */
  debug?: Record<string, unknown>
}

/** Разбор initData с сохранением «+» как плюса (Telegram кодирует пробелы и так, и как %20) */
function parseRawInitData(initData: string): Record<string, string> | null {
  try {
    const result: Record<string, string> = {}
    for (const part of initData.split('&')) {
      if (!part) continue
      const eq = part.indexOf('=')
      if (eq < 0) return null
      const key = decodeURIComponent(part.slice(0, eq))
      const value = decodeURIComponent(part.slice(eq + 1))
      result[key] = value
    }
    return result
  } catch {
    return null
  }
}

/**
 * Проверяет подпись initData по алгоритму Telegram:
 * secret = HMAC_SHA256(key=bot_token, data="WebAppData"),
 * hash = HMAC_SHA256(key=secret, data=data_check_string).
 */
async function verifyInitData(
  initData: string,
  botToken: string,
): Promise<InitDataResult> {
  const standardParams = new URLSearchParams(initData)
  const hash = standardParams.get('hash')
  if (!hash) return { error: 'no_hash' }

  const standard: Record<string, string> = {}
  for (const [key, value] of standardParams.entries()) {
    if (key !== 'hash') standard[key] = value
  }
  const raw = parseRawInitData(initData)
  const baseVariants: Record<string, string>[] = [standard]
  if (raw && raw.hash !== undefined) {
    const rawWithoutHash: Record<string, string> = {}
    for (const [key, value] of Object.entries(raw)) {
      if (key !== 'hash') rawWithoutHash[key] = value
    }
    baseVariants.push(rawWithoutHash)
  }

  // Пробуем также вариант без поля signature: в новых версиях Telegram
  // подпись третьей стороны не входит в data-check-string для hash
  const variants: Record<string, string>[] = []
  for (const params of baseVariants) {
    variants.push(params)
    if (params.signature !== undefined) {
      const withoutSignature: Record<string, string> = {}
      for (const [key, value] of Object.entries(params)) {
        if (key !== 'signature') withoutSignature[key] = value
      }
      variants.push(withoutSignature)
    }
  }

  const encoder = new TextEncoder()
  const botBytes = encoder.encode(botToken)
  // Основной ключ WebApp: HMAC_SHA256(bot_token, "WebAppData").
  // Запасной вариант (алгоритм Login Widget): SHA256(bot_token) — на случай
  // нестандартной подписи у отдельных клиентов Telegram.
  const secrets: Uint8Array[] = [
    await hmacSha256(botBytes, 'WebAppData'),
    new Uint8Array(await crypto.subtle.digest('SHA-256', botBytes)),
  ]
  let matched: Record<string, string> | null = null
  let computed = ''
  for (const secret of secrets) {
    for (const params of variants) {
      const pairs = Object.keys(params)
        .sort()
        .map((key) => `${key}=${params[key]}`)
      computed = toHex(await hmacSha256(secret, pairs.join('\n')))
      if (timingSafeEqual(computed, hash)) {
        matched = params
        break
      }
    }
    if (matched) break
  }
  if (!matched) {
    return {
      error: 'bad_hash',
      debug: {
        keys: Object.keys(standard),
        hashLen: hash.length,
        hashPrefix: hash.slice(0, 8),
        computedPrefix: computed.slice(0, 8),
        tokenLen: botToken.length,
        hasSignature: standard.signature !== undefined,
      },
    }
  }

  const authDate = Number(matched.auth_date ?? 0)
  const now = Math.floor(Date.now() / 1000)
  if (!authDate) return { error: 'no_auth_date' }
  if (now - authDate > INIT_DATA_MAX_AGE_SEC) return { error: 'expired' }
  if (authDate > now + 60) return { error: 'future_auth_date' }

  return { params: matched }
}

/** Создаёт одноразовый токен привязки для текущего пользователя (браузер) */
async function handleCreateLinkToken(
  req: Request,
  admin: SupabaseClient,
): Promise<Response> {
  const authHeader = req.headers.get('Authorization') ?? ''
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : ''
  if (!jwt) return json({ error: 'unauthorized' }, 401)

  const { data: userData, error: userError } = await admin.auth.getUser(jwt)
  if (userError || !userData.user) return json({ error: 'unauthorized' }, 401)
  const userId = userData.user.id

  // У пользователя может быть только один активный токен привязки
  await admin.from('telegram_link_tokens').delete().eq('user_id', userId)
  // Попутно подчищаем истёкшие токены
  await admin
    .from('telegram_link_tokens')
    .delete()
    .lt('expires_at', new Date().toISOString())

  const token = randomToken()
  const tokenHash = await sha256Hex(token)
  const expiresAt = new Date(Date.now() + LINK_TOKEN_TTL_SEC * 1000).toISOString()

  const { error } = await admin
    .from('telegram_link_tokens')
    .insert({ token_hash: tokenHash, user_id: userId, expires_at: expiresAt })
  if (error) {
    console.error('Не удалось сохранить токен привязки', error)
    return json({ error: 'db_error' }, 500)
  }

  return json({ token, expires_in: LINK_TOKEN_TTL_SEC })
}

interface ConsumeResult {
  error?: string
  status?: number
}

/** Проверяет и погашает одноразовый токен привязки, создавая связь Telegram <-> профиль */
async function consumeLinkToken(
  admin: SupabaseClient,
  telegramId: number,
  rawToken: string,
): Promise<ConsumeResult> {
  const tokenHash = await sha256Hex(rawToken)
  const { data: tokenRow, error: tokenError } = await admin
    .from('telegram_link_tokens')
    .select('token_hash, user_id, expires_at, used_at')
    .eq('token_hash', tokenHash)
    .maybeSingle()
  if (tokenError) return { error: 'db_error', status: 500 }
  if (
    !tokenRow ||
    tokenRow.used_at ||
    new Date(tokenRow.expires_at as string).getTime() <= Date.now()
  ) {
    return { error: 'link_token_invalid', status: 400 }
  }
  const userId = tokenRow.user_id as string

  // Профиль уже привязан к другому Telegram-аккаунту?
  const { data: byUser, error: byUserError } = await admin
    .from('telegram_links')
    .select('telegram_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (byUserError) return { error: 'db_error', status: 500 }
  if (byUser && Number(byUser.telegram_id) !== telegramId) {
    return { error: 'already_linked', status: 409 }
  }

  // Этот Telegram уже привязан к другому профилю?
  const { data: byTg, error: byTgError } = await admin
    .from('telegram_links')
    .select('user_id')
    .eq('telegram_id', telegramId)
    .maybeSingle()
  if (byTgError) return { error: 'db_error', status: 500 }
  if (byTg && byTg.user_id !== userId) {
    return { error: 'telegram_already_linked', status: 409 }
  }

  // Гасим токен атомарно: повторный запрос с тем же токеном не пройдёт
  const { data: consumed, error: consumeError } = await admin
    .from('telegram_link_tokens')
    .update({ used_at: new Date().toISOString() })
    .eq('token_hash', tokenHash)
    .is('used_at', null)
    .select('token_hash')
  if (consumeError) return { error: 'db_error', status: 500 }
  if (!consumed || consumed.length === 0) {
    return { error: 'link_token_invalid', status: 400 }
  }

  if (!byTg) {
    const { error: insertError } = await admin
      .from('telegram_links')
      .insert({ telegram_id: telegramId, user_id: userId })
    if (insertError) {
      console.error('Не удалось сохранить привязку Telegram', insertError)
      return { error: 'db_error', status: 500 }
    }
  }

  return {}
}

interface SessionTokenResult {
  tokenHash?: string
  verificationType?: string
  error?: string
}

/**
 * Выдаёт одноразовый token_hash для входа в существующий профиль.
 * У анонимного пользователя нет email, а generateLink(magiclink) требует его,
 * поэтому назначаем служебный email (письма на него не отправляются).
 */
async function issueSessionToken(
  admin: SupabaseClient,
  userId: string,
  telegramId: number,
): Promise<SessionTokenResult> {
  const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId)
  if (userError || !userData.user) return { error: 'user_not_found' }

  let email = userData.user.email ?? null
  if (!email) {
    email = `telegram-${telegramId}@${SERVICE_EMAIL_DOMAIN}`
    const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
      email,
      email_confirm: true,
    })
    if (updateError) {
      console.error('Не удалось назначить служебный email', updateError)
      return { error: 'user_update_failed' }
    }
  }

  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  })
  if (linkError || !linkData?.properties?.hashed_token) {
    console.error('Не удалось сгенерировать токен входа', linkError)
    return { error: 'link_generation_failed' }
  }

  return {
    tokenHash: linkData.properties.hashed_token,
    verificationType: linkData.properties.verification_type,
  }
}

async function handleTelegramAuth(
  body: Record<string, unknown>,
  admin: SupabaseClient,
  botToken: string,
): Promise<Response> {
  const initData = typeof body.initData === 'string' ? body.initData : ''
  if (!initData) return json({ error: 'invalid_init_data' }, 400)

  const verified = await verifyInitData(initData, botToken)
  if (!verified.params) {
    let botUsername = ''
    try {
      const me = await fetch(`https://api.telegram.org/bot${botToken}/getMe`)
      const meData = (await me.json()) as { ok?: boolean; result?: { username?: string } }
      botUsername = meData.result?.username ?? ''
    } catch { /* ignore */ }
    return json(
      {
        error: `invalid_init_data:${verified.error}`,
        debug: { ...verified.debug, botUsername },
      },
      401,
    )
  }
  const parsed = verified.params

  let telegramUser: { id?: unknown } | null = null
  try {
    telegramUser = JSON.parse(parsed.user ?? 'null')
  } catch {
    telegramUser = null
  }
  const telegramId = typeof telegramUser?.id === 'number' ? telegramUser.id : null
  if (telegramId === null) return json({ error: 'invalid_init_data:no_user' }, 400)

  // Привязка по start_param из deep link (одноразовый токен из браузера).
  // В части клиентов Telegram start_param приходит только в initDataUnsafe,
  // поэтому клиент может передать его отдельным полем startParam.
  let linkError: ConsumeResult | null = null
  const rawStartParam = parsed.start_param || (typeof body.startParam === 'string' ? body.startParam : '')
  const startParam = /^[A-Za-z0-9_-]{16,64}$/.test(rawStartParam) ? rawStartParam : ''
  if (startParam) {
    const result = await consumeLinkToken(admin, telegramId, startParam)
    if (result.error) linkError = result
  }

  // Ищем профиль, привязанный к этому Telegram-аккаунту
  const { data: link, error: linkSelectError } = await admin
    .from('telegram_links')
    .select('user_id')
    .eq('telegram_id', telegramId)
    .maybeSingle()
  if (linkSelectError) return json({ error: 'db_error' }, 500)

  if (!link?.user_id) {
    if (linkError?.error) return json({ error: linkError.error }, linkError.status ?? 400)
    return json({ linked: false })
  }

  const session = await issueSessionToken(admin, link.user_id as string, telegramId)
  if (session.error || !session.tokenHash || !session.verificationType) {
    return json({ error: session.error ?? 'link_generation_failed' }, 500)
  }

  return json({
    linked: true,
    user_id: link.user_id,
    token_hash: session.tokenHash,
    verification_type: session.verificationType,
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  const botToken = (Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '').trim()
  if (!supabaseUrl || !serviceRoleKey || !botToken) {
    return json({ error: 'server_not_configured' }, 500)
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'invalid_body' }, 400)
  }
  if (!body || typeof body !== 'object') return json({ error: 'invalid_body' }, 400)

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const action = typeof body.action === 'string' ? body.action : ''
  if (action === 'create-link-token') return handleCreateLinkToken(req, admin)
  if (action === 'telegram-auth') return handleTelegramAuth(body, admin, botToken)
  return json({ error: 'unknown_action' }, 400)
})
