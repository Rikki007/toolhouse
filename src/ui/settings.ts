import { subscribe, serializeSave, getSaveFileName, importSaveFromJson, deleteSaveData } from '../state/state.ts'
import { toggleSound, getSettings } from '../state/settingsStore.ts'
import { playSound } from '../state/audioManager.ts'
import { createBackButton, createToggleRow, createDisclaimer } from '../utils/domFactory.ts'
import { showConfirmModal } from '../utils/modalFactory.ts'
import {
  isCloudSyncEnabled,
  setCloudSyncEnabled,
  subscribeCloudSync,
  isCloudSyncAvailable,
  pushSave,
  createTelegramLinkToken,
  isTelegramLinked,
  getTelegramAuthDebug,
  type CloudSyncInfo,
} from '../utils/cloudSync.ts'
import { isTelegramWebApp } from '../utils/telegramWebApp.ts'

/**
 * Блок «Сохранение»: скачивание сейва в JSON-файл, загрузка из него и удаление.
 * Импорт и удаление меняют прогресс, поэтому после успеха перезагружаем страницу —
 * так все экраны и таймеры гарантированно пересоберутся с новыми данными.
 */
function createSaveBlock(container: HTMLElement): HTMLDivElement {
  const block = document.createElement('div')
  block.className = 'settings-save-block'

  const title = document.createElement('span')
  title.className = 'settings-save-title'
  title.textContent = 'Сохранение'

  const actions = document.createElement('div')
  actions.className = 'settings-save-actions'

  const downloadButton = document.createElement('button')
  downloadButton.type = 'button'
  downloadButton.className = 'settings-save-button'
  downloadButton.textContent = 'Скачать сейв'

  const uploadButton = document.createElement('button')
  uploadButton.type = 'button'
  uploadButton.className = 'settings-save-button'
  uploadButton.textContent = 'Загрузить сейв'

  const deleteButton = document.createElement('button')
  deleteButton.type = 'button'
  deleteButton.className = 'settings-save-button settings-save-button-danger'
  deleteButton.textContent = 'Удалить сейв'

  const fileInput = document.createElement('input')
  fileInput.type = 'file'
  fileInput.accept = 'application/json,.json'
  fileInput.className = 'settings-save-file'

  const status = document.createElement('span')
  status.className = 'settings-save-status'
  status.setAttribute('role', 'status')

  downloadButton.addEventListener('click', () => {
    playSound('click')
    const blob = new Blob([serializeSave()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = getSaveFileName()
    document.body.appendChild(link)
    link.click()
    link.remove()
    // Ссылку освобождаем после начала скачивания
    setTimeout(() => URL.revokeObjectURL(url), 0)
    status.textContent = 'Сейв скачан'
  })

  uploadButton.addEventListener('click', () => {
    playSound('click')
    // Сбрасываем значение: иначе повторный выбор того же файла не вызовет change
    fileInput.value = ''
    fileInput.click()
  })

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    if (!file) return

    // Импорт затирает текущий прогресс — спрашиваем подтверждение
    if (!window.confirm('Загрузить этот сейв? Текущий прогресс будет заменён.')) {
      fileInput.value = ''
      return
    }

    status.textContent = 'Загружаем…'
    try {
      const text = await file.text()
      importSaveFromJson(text)
      status.textContent = 'Сейв загружен. Перезапуск…'
      setTimeout(() => location.reload(), 600)
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Не удалось загрузить сейв'
    } finally {
      fileInput.value = ''
    }
  })

  deleteButton.addEventListener('click', () => {
    playSound('click')

    showConfirmModal(
      container,
      'Удалить сейв? Весь прогресс игрока будет утерян безвозвратно.',
      () => {
        deleteSaveData()
        status.textContent = 'Сейв удалён. Перезапуск…'
        location.reload()
      },
    )
  })

  actions.appendChild(downloadButton)
  actions.appendChild(uploadButton)
  actions.appendChild(deleteButton)
  block.appendChild(title)
  block.appendChild(actions)
  block.appendChild(status)
  block.appendChild(fileInput)
  return block
}

export async function renderSettings(container: HTMLElement, onBack: () => void): Promise<{ cleanup: () => void }> {
  const section = document.createElement('section')
  section.className = 'settings-screen'

  const head = document.createElement('div')
  head.className = 'settings-screen-head'
  head.appendChild(createBackButton(onBack))

  const card = document.createElement('div')
  card.className = 'settings-card'

  let soundRow: HTMLDivElement

  function render() {
    const settings = getSettings()

    if (!soundRow) {
      soundRow = createToggleRow('Звук', settings.sound, async () => toggleSound())
      card.appendChild(soundRow)
    } else {
      const toggle = soundRow.querySelector('.toggle-button') as HTMLButtonElement | null
      const label = soundRow.querySelector('.settings-label') as HTMLSpanElement | null
      if (toggle && label) {
        toggle.setAttribute('aria-pressed', String(settings.sound))
        toggle.textContent = settings.sound ? 'Вкл' : 'Выкл'
        label.textContent = `Звук: ${settings.sound ? 'Вкл' : 'Выкл'}`
      }
    }
  }

  section.appendChild(head)
  section.appendChild(card)
  section.appendChild(createDisclaimer())
  container.appendChild(section)

  render()
  // Блок сохранения не зависит от состояния игры — добавляем один раз
  card.appendChild(createSaveBlock(container))
  // Блок синхронизации: тумблер и отметка о последней синхронизации
  const cloudCleanup = createCloudSyncBlock(card)
  // Перенос прогресса браузер -> Telegram (только в обычном браузере)
  createTelegramBlock(card)

  const unsubscribe = subscribe(render)

  return {
    cleanup: () => {
      unsubscribe()
      cloudCleanup()
    },
  }
}

/**
 * Блок «Синхронизация»: тумблер вкл/выкл и отметка о последней синхронизации.
 * Процесс синхронизации показывает глобальный индикатор в правом верхнем углу.
 */
function createCloudSyncBlock(card: HTMLElement): () => void {
  const block = document.createElement('div')
  block.className = 'settings-save-block settings-cloud-block'

  const status = document.createElement('span')
  status.className = 'settings-save-status settings-cloud-status'
  status.setAttribute('role', 'status')

  const row = createToggleRow('Синхронизация', isCloudSyncEnabled(), async (enabled) => {
    playSound('click')
    setCloudSyncEnabled(enabled)
    if (enabled) await pushSave({ reason: 'manual' })
  })

  block.appendChild(row)
  block.appendChild(status)

  // Если облако недоступно (нет ключей/сети) — объясняем
  function renderStatus(info: CloudSyncInfo): void {
    if (!isCloudSyncAvailable()) {
      status.textContent = 'Облако недоступно: нет соединения'
      return
    }

    switch (info.status) {
      case 'disabled':
        status.textContent = 'Синхронизация выключена'
        break
      case 'waiting':
        status.textContent = 'Ожидание первой синхронизации…'
        break
      case 'syncing':
        status.textContent = 'Синхронизация…'
        break
      case 'synced':
        status.textContent = `Синхронизировано${info.lastPushAt ? ` · ${formatSyncTime(info.lastPushAt)}` : ''}`
        break
      case 'error':
        status.textContent = 'Ошибка синхронизации — повторим автоматически'
        break
      case 'off':
      default:
        status.textContent = 'Синхронизация недоступна'
        break
    }
  }

  const unsubscribe = subscribeCloudSync(renderStatus)
  card.appendChild(block)

  return unsubscribe
}

/** Текст ошибки получения ссылки на Telegram */
function telegramLinkErrorText(error?: string): string {
  switch (error) {
    case 'cloud_unavailable':
      return 'Облако недоступно: нет соединения'
    case 'no_session':
      return 'Нет активной сессии — перезапустите игру'
    case 'network':
      return 'Нет соединения с сервером'
    default:
      return 'Не удалось получить ссылку. Попробуйте ещё раз'
  }
}

/**
 * Блок «Telegram»: кнопка «Открыть в Telegram» с одноразовой ссылкой.
 * Внутри Telegram — статус привязки (и временная диагностика).
 * Показывается только когда в .env заданы username бота и short name Mini App.
 */
function createTelegramBlock(card: HTMLElement): void {
  const botUsername = import.meta.env.VITE_TELEGRAM_BOT_USERNAME
  const appName = import.meta.env.VITE_TELEGRAM_APP_NAME
  if (!botUsername || !appName) return

  const block = document.createElement('div')
  block.className = 'settings-save-block settings-telegram-block'

  // Внутри Telegram кнопка не нужна — показываем статус и диагностику входа
  if (isTelegramWebApp()) {
    const title = document.createElement('span')
    title.className = 'settings-save-title'
    title.textContent = 'Telegram'

    const status = document.createElement('span')
    status.className = 'settings-save-status'
    status.textContent = getTelegramAuthDebug() || 'Вход через Telegram не выполнялся'

    block.appendChild(title)
    block.appendChild(status)
    card.appendChild(block)
    return
  }

  const title = document.createElement('span')
  title.className = 'settings-save-title'
  title.textContent = 'Telegram'

  const hint = document.createElement('span')
  hint.className = 'settings-save-status'
  hint.textContent = 'Перенесите прогресс в Telegram Mini App'

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'settings-save-button'
  button.textContent = 'Открыть в Telegram'

  const status = document.createElement('span')
  status.className = 'settings-save-status'
  status.setAttribute('role', 'status')

  button.addEventListener('click', async () => {
    playSound('click')
    button.disabled = true
    status.textContent = 'Готовим ссылку…'
    // Окно открываем синхронно в обработчике клика, иначе браузер заблокирует popup
    const popup = window.open('', '_blank')

    const result = await createTelegramLinkToken()
    if (!result.token) {
      popup?.close()
      button.disabled = false
      status.textContent = telegramLinkErrorText(result.error)
      return
    }

    const link = `https://t.me/${botUsername}/${appName}?startapp=${encodeURIComponent(result.token)}`
    if (popup) {
      popup.location.href = link
    } else {
      window.location.href = link
    }
    status.textContent = 'Открываем Telegram… Там войдите в игру и выберите нужный сейв.'
    button.disabled = false
  })

  block.appendChild(title)
  block.appendChild(hint)
  block.appendChild(button)
  block.appendChild(status)
  card.appendChild(block)

  void isTelegramLinked().then((linked) => {
    if (!block.isConnected) return
    status.textContent = linked
      ? 'Профиль привязан к Telegram'
      : 'Профиль ещё не привязан к Telegram'
  })
}

/** Время последней синхронизации в человекочитаемом виде */
function formatSyncTime(timestamp: number): string {
  const date = new Date(timestamp)
  const time = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  const today = new Date().toLocaleDateString('ru-RU')
  return date.toLocaleDateString('ru-RU') === today ? time : `${time}, ${date.toLocaleDateString('ru-RU')}`
}

