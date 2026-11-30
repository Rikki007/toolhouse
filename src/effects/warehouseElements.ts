import { Application, Assets, Sprite, Texture } from 'pixi.js'

// Статические импорты картинок — Vite хэширует их в dist/
import richTrack01 from '../assets/racks/richTrack01.png'
import mPalletJack from '../assets/racks/mPalletJack.png'
import orderPicker01 from '../assets/racks/orderPicker01.png'

import ePalletJack from '../assets/racks/ePalletJack.png'
import stackOfPallets from '../assets/racks/stackOfPallets.png'

// паллеты-клетки
import cagePallet01 from '../assets/racks/cagePallet01.png'
import cagePallet02 from '../assets/racks/cagePallet02.png'
import cagePallet03 from '../assets/racks/cagePallet03.png'
import cagePallet04 from '../assets/racks/cagePallet04.png'

// паллеты
import pallet01 from '../assets/racks/pallet01.png'
import pallet02 from '../assets/racks/pallet02.png'
import pallet03 from '../assets/racks/pallet03.png'
import pallet04 from '../assets/racks/pallet04.png'
import pallet05 from '../assets/racks/pallet05.png'
import pallet06 from '../assets/racks/pallet06.png'
import pallet07 from '../assets/racks/pallet07.png'

/**
 * Описание одного элемента на игровом поле.
 * Все координаты и размеры заданы в долях от размера окна (0..1),
 * поэтому расстановка сохраняется на экранах любого размера.
 */
export interface WarehouseElementConfig {
  /** Картинка элемента */
  url: string
  /** Центр спрайта по горизонтали: 0 — левый край окна, 1 — правый */
  x: number
  /** Центр спрайта по вертикали: 0 — верх окна, 1 — низ */
  y: number
  /** Ширина спрайта в долях от диагонали окна (при эталонном 9/16 совпадает с долей ширины) */
  width: number
  /** Поворот в градусах (по умолчанию 0) */
  rotation?: number
  /**
   * Слой отрисовки (z-index): чем больше, тем выше элемент.
   * По умолчанию — порядок в массиве (+1, чтобы быть поверх фона).
   */
  z?: number
}

/**
 * Зона на игровом поле — группа элементов, которые могут
 * частично появляться/исчезать при каждом входе в игру.
 */
export interface WarehouseZone {
  /** Название зоны (для отладки) */
  name: string
  /** Минимальное количество видимых элементов (0 = все могут исчезнуть) */
  min: number
  /** Максимальное количество видимых элементов */
  max: number
  /** Все элементы зоны */
  elements: WarehouseElementConfig[]
}

/**
 * Раскладка по зонам. Каждая зона определяет диапазон
 * случайного количества отображаемых элементов при входе в игру.
 */
export const warehouseZones: WarehouseZone[] = [
  {
    name: 'richTrack',
    min: 1, max: 3,
    elements: [
      { url: richTrack01, x: 0.53, y: 0.9, width: 0.1, z: 100 },
      { url: richTrack01, x: 0.475, y: 0.885, width: 0.1, z: 95 },
      { url: richTrack01, x: 0.425, y: 0.87, width: 0.1, z: 90 },
    ],
  },
  {
    name: 'cagePallet',
    min: 3, max: 5,
    elements: [
      { url: cagePallet01, x: 0.36, y: 0.84, width: 0.07, z: 80 },
      { url: cagePallet02, x: 0.32, y: 0.85, width: 0.057, z: 85 },
      { url: cagePallet03, x: 0.28, y: 0.86, width: 0.057, z: 90 },
      { url: cagePallet02, x: 0.24, y: 0.872, width: 0.057, z: 95 },
      { url: cagePallet04, x: 0.2, y: 0.88, width: 0.057, z: 100 },
    ],
  },
  {
    name: 'pallet',
    min: 2, max: 3,
    elements: [
      { url: pallet06, x: 0.15, y: 0.833, width: 0.07, z: 95 },
      { url: pallet07, x: 0.2, y: 0.823, width: 0.07, z: 90 },
      { url: pallet07, x: 0.25, y: 0.811, width: 0.07, z: 85 },
    ],
  },
  {
    name: 'palletWithGoods',
    min: 3, max: 5,
    elements: [
      { url: pallet05, x: 0.061, y: 0.736, width: 0.075, z: 75 },
      { url: pallet02, x: 0.101, y: 0.748, width: 0.075, z: 80 },
      { url: pallet03, x: 0.14, y: 0.759, width: 0.075, z: 85 },
      { url: pallet04, x: 0.039, y: 0.762, width: 0.075, z: 90 },
      { url: pallet01, x: 0.08, y: 0.774, width: 0.075, z: 95 },
    ],
  },
  {
    name: 'mPalletJack',
    min: 1, max: 2,
    elements: [
      { url: mPalletJack, x: 0.075, y: 0.468, width: 0.06, z: 95 },
      { url: mPalletJack, x: 0.048, y: 0.476, width: 0.06, z: 95 },
    ],
  },
  {
    name: 'orderPicker',
    min: 1, max: 3,
    elements: [
      { url: orderPicker01, x: 0.72, y: 0.26, width: 0.09, z: 80 },
      { url: orderPicker01, x: 0.685, y: 0.269, width: 0.09, z: 85 },
      { url: orderPicker01, x: 0.65, y: 0.278, width: 0.09, z: 90 },
      { url: orderPicker01, x: 0.615, y: 0.288, width: 0.09, z: 95 },
    ],
  },
  // Зоны без рандомизации — элементы всегда на месте (min = max)
  {
    name: 'static',
    min: 2, max: 2,
    elements: [
      { url: ePalletJack, x: 0.1, y: 0.84, width: 0.08, z: 100 },
      { url: stackOfPallets, x: 0.13, y: 0.425, width: 0.1, z: 80 },
    ],
  },
]

/**
 * Формирует случайную раскладку из зон.
 * В каждой зоне выбирается случайное число элементов от min до max,
 * затем случайно выбираются сами элементы.
 * Результат сортируется по z для предсказуемого порядка отрисовки.
 */
export function buildRandomLayout(): WarehouseElementConfig[] {
  const result: WarehouseElementConfig[] = []

  for (const zone of warehouseZones) {
    const count = zone.min + Math.floor(Math.random() * (zone.max - zone.min + 1))
    const shuffled = [...zone.elements].sort(() => Math.random() - 0.5)
    result.push(...shuffled.slice(0, count))
  }

  return result
}

/** Плоская раскладка по умолчанию (все элементы). Удобна для отладки. */
export const warehouseElementsLayout: WarehouseElementConfig[] =
  warehouseZones.flatMap((zone) => zone.elements)

interface ElementSprite {
  sprite: Sprite
  config: WarehouseElementConfig
}

/**
 * Добавляет элементы склада на сцену Pixi поверх фона и держит их позиции
 * привязанными к размерам окна (в процентах от экрана).
 * При каждом вызове раскладка рандомизируется в пределах зон.
 * @returns функция очистки
 */
export function startWarehouseElements(
  app: Application,
  layout?: WarehouseElementConfig[],
): () => void {
  const activeLayout = layout ?? buildRandomLayout()
  const elements: ElementSprite[] = []
  const loadedUrls: string[] = []
  let disposed = false

  // Диагональ при эталонном aspect 9/16 (портрет).
  // Нужна для нормировки: при эталонном aspect scale = winW * config.width,
  // при изменении высоты масштаб меняется пропорционально диагонали.
  const BASE_ASPECT = 9 / 16
  const diagBase = Math.sqrt(1 + 1 / (BASE_ASPECT * BASE_ASPECT))

  const applyLayout = (sprite: Sprite, config: WarehouseElementConfig): void => {
    const winW = window.innerWidth
    const winH = window.innerHeight
    const textureWidth = sprite.texture.width
    const diag = Math.sqrt(winW * winW + winH * winH)

    // anchor 0.5 — x/y задают центр спрайта, а не левый верхний угол
    sprite.anchor.set(0.5)
    if (textureWidth > 0) {
      // масштаб от диагонали, нормированный под эталонный 9/16
      sprite.scale.set((diag * config.width) / (textureWidth * diagBase))
    }
    sprite.x = winW * config.x
    sprite.y = winH * config.y
    sprite.rotation = ((config.rotation ?? 0) * Math.PI) / 180
  }

  const resizeHandler = (): void => {
    for (const el of elements) {
      applyLayout(el.sprite, el.config)
    }
  }

  const addSprites = (): void => {
    if (disposed || !app.stage) return

    // Включаем сортировку по zIndex, иначе Pixi рисует строго по порядку добавления
    app.stage.sortableChildren = true

    activeLayout.forEach((config, index) => {
      const texture = Assets.cache.get(config.url) as Texture | undefined
      if (!texture) return

      const sprite = new Sprite(texture)
      // По умолчанию слой = порядок в массиве (+1: фон занимает слой 0)
      sprite.zIndex = config.z ?? index + 1
      applyLayout(sprite, config)
      app.stage.addChild(sprite)
      elements.push({ sprite, config })
    })

    window.addEventListener('resize', resizeHandler)
  }

  const urlsToLoad = [...new Set(activeLayout.map((config) => config.url))]
    .filter((url) => !Assets.cache.has(url))

  if (urlsToLoad.length > 0) {
    Assets.load(urlsToLoad)
      .then(() => {
        loadedUrls.push(...urlsToLoad)
        addSprites()
      })
      .catch((error: unknown) => {
        console.error('❌ Ошибка загрузки элементов склада:', error)
      })
  } else {
    addSprites()
  }

  // Функция очистки
  return () => {
    disposed = true
    window.removeEventListener('resize', resizeHandler)

    // Приложение могло быть уже уничтожено (например, при переходе между экранами)
    if (app.stage) {
      for (const el of elements) {
        app.stage.removeChild(el.sprite)
      }
    }
    elements.length = 0

    // Освобождаем текстуры из кеша
    for (const url of loadedUrls) {
      void Assets.unload(url)
    }
  }
}
