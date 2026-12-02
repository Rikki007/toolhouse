import { Application, Assets, Sprite, Texture } from 'pixi.js'

// Статические импорты картинок — Vite хэширует их в dist/
import richTrack01 from '../assets/racks/richTrack01.png'
import richTrack02 from '../assets/racks/richTrack02.png'
import mPalletJack from '../assets/racks/mPalletJack.png'
import orderPicker01 from '../assets/racks/orderPicker01.png'

import ePalletJack from '../assets/racks/ePalletJack.png'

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
import longPallet01 from '../assets/racks/longPallet01.png'
import longPallet02 from '../assets/racks/longPallet02.png'

// колонны
import column1 from '../assets/racks/column1.png'
import column2 from '../assets/racks/column2.png'

// айтемы для декора торцов стеллажей
import bigBag1 from '../assets/racks/bigBag1.png'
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
    min: 3, max: 4,
    elements: [
      { url: richTrack01, x: 0.65, y: 0.88, width: 0.09, z: 75 },
      { url: richTrack01, x: 0.69, y: 0.89, width: 0.09, z: 80 },
      { url: richTrack01, x: 0.555, y: 0.856, width: 0.09, z: 65 },
      { url: richTrack02, x: 0.14, y: 0.479, width: 0.08, z: 65 },
      { url: richTrack02, x: 0.1, y: 0.4875, width: 0.08, z: 70 },
    ],
  },
  {
    name: 'cagePallet',
    min: 2, max: 5,
    elements: [
      { url: cagePallet01, x: 0.49, y: 0.85, width: 0.065, z: 60 },
      { url: cagePallet02, x: 0.45, y: 0.86, width: 0.053, z: 85 },
      { url: cagePallet03, x: 0.405, y: 0.87, width: 0.053, z: 90 },
      { url: cagePallet02, x: 0.362, y: 0.883, width: 0.053, z: 95 },
      { url: cagePallet04, x: 0.315, y: 0.894, width: 0.053, z: 100 },
    ],
  },
  {
    name: 'pallet',
    min: 1, max: 4,
    elements: [
      { url: pallet06, x: 0.345, y: 0.805, width: 0.065, z: 75 },
      { url: pallet07, x: 0.291, y: 0.82, width: 0.065, z: 80 },
      { url: pallet06, x: 0.238, y: 0.835, width: 0.065, z: 85 },
      { url: pallet07, x: 0.185, y: 0.849, width: 0.065, z: 90 },
    ],
  },
  {
    name: 'palletWithGoods',
    min: 5, max: 10,
    elements: [
      { url: pallet05, x: 0.08, y: 0.725, width: 0.07, z: 75 },
      { url: pallet05, x: 0.119, y: 0.7354, width: 0.07, z: 80 },
      { url: pallet04, x: 0.156, y: 0.75, width: 0.07, z: 85 },
      { url: pallet02, x: 0.02, y: 0.742, width: 0.07, z: 80 },
      { url: pallet03, x: 0.06, y: 0.752, width: 0.07, z: 85 },
      { url: pallet01, x: 0.1, y: 0.7645, width: 0.07, z: 90 },
      { url: pallet03, x: 0.044, y: 0.777, width: 0.07, z: 90 },
      { url: longPallet02, x: 0.17, y: 0.777, width: 0.13, z: 90 },
      { url: longPallet01, x: 0.22, y: 0.79, width: 0.13, z: 65 },
      { url: longPallet02, x: 0.08, y: 0.8, width: 0.13, z: 95 },
      { url: longPallet02, x: 0.125, y: 0.812, width: 0.13, z: 95 },
    ],
  },
  {
    name: 'mPalletJack',
    min: 2, max: 2,
    elements: [
      // { url: mPalletJack, x: 0.075, y: 0.468, width: 0.06, z: 95 },
      // { url: mPalletJack, x: 0.048, y: 0.476, width: 0.06, z: 95 },
    ],
  },
  {
    name: 'orderPicker',
    min: 4, max: 4,
    elements: [
      // { url: orderPicker01, x: 0.72, y: 0.26, width: 0.09, z: 80 },
      // { url: orderPicker01, x: 0.685, y: 0.269, width: 0.09, z: 85 },
      // { url: orderPicker01, x: 0.65, y: 0.278, width: 0.09, z: 90 },
      // { url: orderPicker01, x: 0.615, y: 0.288, width: 0.09, z: 95 },
    ],
  },
  // Зоны без рандомизации — элементы всегда на месте (min = max)
  {
    name: 'static',
    min: 8, max: 8,
    elements: [
      { url: ePalletJack, x: 0.129, y: 0.855, width: 0.08, z: 95 },
      { url: column1, x: 0.04, y: 0.68, width: 0.08, z: 70 },
      { url: column2, x: 0.893, y: 0.875, width: 0.08, z: 70 },
      { url: column1, x: 0.595, y: 0.838, width: 0.08, z: 70 },
      { url: column2, x: 0.29, y: 0.753, width: 0.08, z: 70 },
      { url: bigBag1, x: 0.1, y: 0.62, width: 0.05, z: 50 },
      { url: bigBag1, x: 0.462, y: 0.753, width: 0.055, z: 50 },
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

  // Диагональ при эталонном aspect 9/21 (портрет, как у фоновых картинок).
  // Нужна для нормировки: при эталонном aspect scale = winW * config.width,
  // при изменении высоты масштаб меняется пропорционально диагонали.
  const BASE_ASPECT = 9 / 21
  const diagBase = Math.sqrt(1 + 1 / (BASE_ASPECT * BASE_ASPECT))

  const applyLayout = (sprite: Sprite, config: WarehouseElementConfig): void => {
    // Размеры области отрисовки (вертикальная колонка #app), а не окна браузера
    const winW = app.screen.width
    const winH = app.screen.height
    const textureWidth = sprite.texture.width
    const diag = Math.sqrt(winW * winW + winH * winH)

    // anchor 0.5 — x/y задают центр спрайта, а не левый верхний угол
    sprite.anchor.set(0.5)
    if (textureWidth > 0) {
      // масштаб от диагонали, нормированный под эталонный 9/21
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
