import { Application, Assets, Sprite, Texture, Ticker } from 'pixi.js'

// Статические импорты картинок — Vite хэширует их в dist/
import forkliftSlowUrl from '../assets/forklifts/forkliftSlow.png'
import pickerSlowUrl from '../assets/orderPickers/pickerSlow.png'

/**
 * Движущаяся техника по складу.
 * Техника появляется в точке from, едет в сторону точки to
 * и исчезает, только полностью выйдя за границу экрана.
 * Работает по той же схеме, что и carAnimation.ts (спавн, ticker, очистка).
 */

/** Точка на экране в долях: 0 — левый/верхний край, 1 — правый/нижний */
export interface VehiclePoint {
  x: number
  y: number
}

/**
 * Один маршрут техники.
 * Координаты задаются в долях от размера области отрисовки, поэтому
 * маршрут сохраняется на экранах любого размера (как в warehouseElements.ts).
 */
export interface WarehouseVehicleRoute {
  /** Картинка техники */
  url: string
  /** Точка появления на экране */
  from: VehiclePoint
  /**
   * Опорная точка направления: техника едет «в сторону to»,
   * но не останавливается в ней — продолжает до выхода за край экрана.
   */
  to: VehiclePoint
  /**
   * Скорость в долях диагонали экрана в секунду.
   * 0.06 — примерно 1 секунда на 60 пикселей при диагонали 1000 px,
   * то есть экран по ширине проезжается за ~7 секунд.
   */
  speed: number
  /** Ширина спрайта в долях от диагонали экрана (нормирована под 9:21) */
  width: number
  /** Поворот в градусах, по умолчанию 0 */
  rotation?: number
  /**
   * Зеркальное отражение по горизонтали.
   * По умолчанию отражает автоматически, если точка to левее точки from.
   */
  flipX?: boolean
  /** Слой отрисовки: больше — выше (фон лежит на 0) */
  z?: number
  /** Относительная вероятность выбора маршрута при спавне, по умолчанию 1 */
  weight?: number
}

export interface WarehouseVehiclesOptions {
  /** Пауза между спавнами в секундах: [мин, макс], по умолчанию [3, 7] */
  spawnGap?: [number, number]
  /** Сколько техники может ехать одновременно, по умолчанию 2 */
  maxActive?: number
}

/** Едущий объект */
interface ActiveVehicle {
  sprite: Sprite
  route: WarehouseVehicleRoute
  /** Секунды в пути */
  elapsed: number
  /** Отражать ли спрайт по горизонтали */
  flipped: boolean
}

/**
 * Маршруты по умолчанию — черновик, координаты подгоняются под арт.
 * width подобран по аналогии со статичной техникой в warehouseElements.ts.
 */
export const warehouseVehicleRoutes: WarehouseVehicleRoute[] = [
  {
    url: forkliftSlowUrl,
    from: { x: 0.92, y: 0.87 },
    to: { x: 0.2, y: 0.83 },
    speed: 0.06,
    width: 0.075,
    z: 120,
  },
  {
    url: pickerSlowUrl,
    from: { x: 0.16, y: 0.84 },
    to: { x: 0.78, y: 0.86 },
    speed: 0.05,
    width: 0.07,
    z: 125,
  },
]

// Эталонный аспект фона (9:21) — для нормировки размера по диагонали
const BASE_ASPECT = 9 / 21
const DIAG_BASE = Math.sqrt(1 + 1 / (BASE_ASPECT * BASE_ASPECT))

const DEFAULT_SPAWN_GAP: [number, number] = [3, 7]
const DEFAULT_MAX_ACTIVE = 2

/**
 * Запускает движение техники поверх фона игрового экрана.
 * @param app приложение Pixi, на котором уже лежит фон
 * @param routes маршруты, по умолчанию warehouseVehicleRoutes
 * @param options пауза между спавнами и лимит одновременно едущих
 * @returns функция остановки анимации и выгрузки текстур
 */
export function startWarehouseVehicles(
  app: Application,
  routes: WarehouseVehicleRoute[] = warehouseVehicleRoutes,
  options: WarehouseVehiclesOptions = {},
): () => void {
  const spawnGap = options.spawnGap ?? DEFAULT_SPAWN_GAP
  const maxActive = options.maxActive ?? DEFAULT_MAX_ACTIVE

  const textures = new Map<string, Texture>()
  const active: ActiveVehicle[] = []
  const loadedUrls: string[] = []
  let nextSpawnTime: number | null = null
  let disposed = false

  /**
   * Единичный вектор направления в пиксельном пространстве.
   * Считается в пикселях, а не в долях, иначе на вытянутом экране 9:21
   * угол «выпрямлялся» бы по вертикали.
   */
  const getDirection = (
    route: WarehouseVehicleRoute,
    winW: number,
    winH: number,
  ): { x: number; y: number } => {
    const dx = (route.to.x - route.from.x) * winW
    const dy = (route.to.y - route.from.y) * winH
    const len = Math.hypot(dx, dy)
    if (len === 0) return { x: 0, y: 0 }
    return { x: dx / len, y: dy / len }
  }

  /** Пересчитывает размер, поворот и позицию спрайта под текущий экран */
  const applyTransform = (car: ActiveVehicle, winW: number, winH: number): void => {
    const { route, elapsed, flipped, sprite } = car

    // anchor 0.5 — x/y задают центр спрайта
    sprite.anchor.set(0.5)

    const diag = Math.sqrt(winW * winW + winH * winH)
    const textureWidth = sprite.texture.width
    if (textureWidth > 0) {
      const scale = (diag * route.width) / (textureWidth * DIAG_BASE)
      sprite.scale.set(flipped ? -scale : scale, scale)
    }

    sprite.rotation = ((route.rotation ?? 0) * Math.PI) / 180
    sprite.zIndex = route.z ?? 100

    // Пройденный путь: speed — доля диагонали экрана в секунду
    const dir = getDirection(route, winW, winH)
    const travelled = route.speed * elapsed * diag
    sprite.x = route.from.x * winW + dir.x * travelled
    sprite.y = route.from.y * winH + dir.y * travelled
  }

  /** Спрайт целиком вышел за границу области отрисовки */
  const isOutOfBounds = (sprite: Sprite, winW: number, winH: number): boolean => {
    const halfW = Math.abs(sprite.width) / 2
    const halfH = Math.abs(sprite.height) / 2
    return (
      sprite.x < -halfW ||
      sprite.x > winW + halfW ||
      sprite.y < -halfH ||
      sprite.y > winH + halfH
    )
  }

  /** Выбор маршрута с учётом weight */
  const pickRoute = (): WarehouseVehicleRoute | null => {
    const available = routes.filter((route) => textures.has(route.url))
    if (available.length === 0) return null

    const total = available.reduce((sum, route) => sum + (route.weight ?? 1), 0)
    let roll = Math.random() * total
    for (const route of available) {
      roll -= route.weight ?? 1
      if (roll <= 0) return route
    }
    return available[available.length - 1]
  }

  const spawnVehicle = (winW: number, winH: number): void => {
    if (disposed || active.length >= maxActive) return

    const route = pickRoute()
    if (!route) return

    const texture = textures.get(route.url)
    if (!texture) return

    const sprite = new Sprite(texture)
    const flipped = route.flipX ?? route.to.x < route.from.x
    const car: ActiveVehicle = { sprite, route, elapsed: 0, flipped }

    applyTransform(car, winW, winH)
    active.push(car)
    app.stage.addChild(sprite)
  }

  const despawn = (index: number): void => {
    const car = active[index]
    app.stage.removeChild(car.sprite)
    car.sprite.destroy()
    active.splice(index, 1)
  }

  const tickerCallback = (ticker: Ticker): void => {
    // lastTime — абсолютный timestamp, а не дельта кадра (см. carAnimation.ts)
    const elapsedSec = ticker.lastTime / 1000
    const deltaSec = ticker.deltaMS / 1000
    const winW = app.screen.width
    const winH = app.screen.height

    // Первый тик только планирует следующий спавн: стартовая техника уже создана при запуске
    if (nextSpawnTime === null) {
      nextSpawnTime = elapsedSec + spawnGap[0] + Math.random() * (spawnGap[1] - spawnGap[0])
    } else if (elapsedSec >= nextSpawnTime) {
      spawnVehicle(winW, winH)
      nextSpawnTime = elapsedSec + spawnGap[0] + Math.random() * (spawnGap[1] - spawnGap[0])
    }

    // Позиции считаются из долей экрана каждый кадр, поэтому ресайз не требует
    // отдельного обработчика: техника сама ложится на новую геометрию.
    for (let i = active.length - 1; i >= 0; i--) {
      const car = active[i]
      car.elapsed += deltaSec
      applyTransform(car, winW, winH)

      // Техника живёт, пока целиком не окажется за границей экрана
      if (isOutOfBounds(car.sprite, winW, winH)) {
        despawn(i)
      }
    }
  }

  /** Загружает недостающие текстуры и запускает анимацию */
  const start = async (): Promise<void> => {
    const urlsToLoad = [...new Set(routes.map((route) => route.url))]
      .filter((url) => !Assets.cache.has(url))

    if (urlsToLoad.length > 0) {
      await Assets.load(urlsToLoad)
      loadedUrls.push(...urlsToLoad)
    }

    for (const route of routes) {
      const texture = Assets.cache.get(route.url) as Texture | undefined
      if (texture && !textures.has(route.url)) textures.set(route.url, texture)
    }

    if (disposed) return

    // Сортировка по zIndex: техника поверх статичных элементов и фона
    app.stage.sortableChildren = true

    spawnVehicle(app.screen.width, app.screen.height)
    app.ticker.add(tickerCallback)
  }

  void start().catch((error) => {
    console.error('❌ Ошибка запуска анимации техники склада:', error)
  })

  return () => {
    disposed = true

    if (app.ticker) {
      app.ticker.remove(tickerCallback)
    }

    if (app.stage) {
      for (const car of active) {
        app.stage.removeChild(car.sprite)
        car.sprite.destroy()
      }
    }
    active.length = 0

    // Освобождаем из кеша только то, что загрузили сами
    for (const url of loadedUrls) {
      void Assets.unload(url)
    }
  }
}
