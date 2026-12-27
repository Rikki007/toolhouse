/** Переменные окружения из .env (см. .env.example) */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  /** Username бота из BotFather без @ (например, ToolHouseBot) */
  readonly VITE_TELEGRAM_BOT_USERNAME?: string
  /** Short name Mini App из BotFather (например, toolhouse) */
  readonly VITE_TELEGRAM_APP_NAME?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
