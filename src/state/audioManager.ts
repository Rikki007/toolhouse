import { getState } from './state.ts'
import minigSound00 from '../assets/music/minig00.mp3'
import minigSound01 from '../assets/music/mining01.mp3'
import minigSound02 from '../assets/music/mining02.mp3'
import minigSound03 from '../assets/music/mining03.mp3'
import minigSound04 from '../assets/music/mining04.mp3'
import minigSound05 from '../assets/music/mining05.mp3'
import minigSound06 from '../assets/music/mining06.mp3'
import lootboxSound from '../assets/music/lootbox.mp3'
import messageSound from '../assets/music/message.mp3'
import levelUpSound from '../assets/music/levelUp.mp3'
import buySound from '../assets/music/buy.mp3'
import clickSound from '../assets/music/click.mp3'
import helmetSound from '../assets/music/helmet.mp3'
import closesSound from '../assets/music/closes.mp3'
import terminalSound from '../assets/music/terminal.mp3'
import forkliftSound from '../assets/music/forklift.mp3'
import accelerationSound from '../assets/music/acceleration.mp3'
import brakingSound from '../assets/music/braking.mp3'
import badEndMusic from '../assets/music/badEnd.mp3'
import goldPathMusic from '../assets/music/goldPath.mp3'

// Звуковые эффекты — Vite-импорты (файлы в src/assets/music/)
const soundFiles: Record<string, string> = {
  lootbox: lootboxSound,
  message: messageSound,
  levelUp: levelUpSound,
  buy: buySound,
  click: clickSound,
  helmet: helmetSound,
  closes: closesSound,
  terminal: terminalSound,
  forklift: forkliftSound,
  acceleration: accelerationSound,
  braking: brakingSound,
}

/** Варианты звука майнинга (бывший одиночный minig.mp3) */
const minigVariations: string[] = [
  minigSound00,
  minigSound01,
  minigSound02,
  minigSound03,
  minigSound04,
  minigSound05,
  minigSound06,
]

let soundEnabled = true

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled
  // Выключение звука в настройках сразу глушит и фоновую музыку
  if (!enabled) stopMusic()
}

function isSoundEnabled(): boolean {
  return soundEnabled
}

/**
 * Группы вариаций одного звука.
 * При каждом проигрывании выбирается случайный вариант, не совпадающий с предыдущим,
 * плюс небольшой джиттер громкости — за счёт частых повторов (клик при майнинге)
 * звук не приедается.
 *
 * Каждый вызов playSound создаёт новый Audio-элемент — так не возникает
 * AbortError при быстрых повторных кликах на один и тот же звук.
 */
const soundVariations: Record<string, string[]> = {
  minig: minigVariations,
}

/** Базовая громкость эффектов */
const SOUND_BASE_VOLUME = 0.25

/** Отклонение громкости: ±5% */
const SOUND_JITTER = 0.05

/** Индекс последнего сыгранного варианта для каждой группы — защита от повтора */
const lastVariationIndex: Record<string, number> = {}

/**
 * Выбирает индекс варианта группы, отличный от предыдущего.
 * При длине группы 1 повтор неизбежен — возвращает 0.
 */
function pickVariationIndex(groupName: string, group: string[]): number {
  if (group.length < 2) return 0
  const previous = lastVariationIndex[groupName] ?? -1
  let index = Math.floor(Math.random() * group.length)
  while (index === previous) {
    index = Math.floor(Math.random() * group.length)
  }
  lastVariationIndex[groupName] = index
  return index
}

export function playSound(soundName: string): void {
  if (!isSoundEnabled()) return

  const group = soundVariations[soundName]
  const url = group
    ? group[pickVariationIndex(soundName, group)]
    : soundFiles[soundName]

  if (!url) {
    console.warn(`Неизвестный звук: ${soundName}`)
    return
  }

  // Новый элемент на каждый вызов: переиспользование одного Audio приводит
  // к AbortError и тишине при частых кликах (play() отменяет предыдущее)
  const audio = new Audio(url)
  audio.loop = false

  // Джиттер громкости в пределах ±5% от базовой
  const volumeFactor = 1 + (Math.random() * 2 - 1) * SOUND_JITTER
  audio.volume = SOUND_BASE_VOLUME * volumeFactor

  audio.play().catch(() => {
    console.warn(`Не удалось воспроизвести звук: ${soundName}`)
  })
}

export function initAudioFromSettings(): void {
  setSoundEnabled(getState().settings.sound)
}

/** Фоновые музыкальные треки (играют один раз при открытии окна) */
const musicFiles: Record<string, string> = {
  badEnd: badEndMusic,
  goldPath: goldPathMusic,
}

/** Громкость фоновой музыки */
const MUSIC_VOLUME = 0.35

/** Сейчас играющий фоновый трек (null — музыки нет) */
let currentMusic: HTMLAudioElement | null = null

/**
 * Запускает фоновую музыку один раз (без зацикливания).
 * Повторный вызов с тем же треком ничего не меняет; другой трек заменяет текущий.
 * Уважает настройку звука: при выключенном звуке музыка не играет.
 */
export function playMusic(musicName: string): void {
  if (!isSoundEnabled()) return

  const url = musicFiles[musicName]
  if (!url) {
    console.warn(`Неизвестная музыка: ${musicName}`)
    return
  }

  // Тот же трек уже играет — не перезапускаем
  if (currentMusic && currentMusic.src === new URL(url, document.baseURI).href) return

  stopMusic()

  const audio = new Audio(url)
  audio.loop = false
  audio.volume = MUSIC_VOLUME
  currentMusic = audio
  // Трек доиграл сам — снимаем ссылку, чтобы следующий вызов мог его запустить снова
  audio.addEventListener('ended', () => {
    if (currentMusic === audio) currentMusic = null
  })
  audio.play().catch(() => {
    console.warn(`Не удалось воспроизвести музыку: ${musicName}`)
    if (currentMusic === audio) currentMusic = null
  })
}

/** Останавливает фоновую музыку */
export function stopMusic(): void {
  if (!currentMusic) return
  currentMusic.pause()
  currentMusic.currentTime = 0
  currentMusic = null
}
