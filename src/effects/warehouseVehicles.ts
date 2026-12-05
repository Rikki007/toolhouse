import { Application, Assets, Sprite, Texture, Ticker } from 'pixi.js'

// Статические импорты картинок — Vite хэширует их в dist/
// Импорт нужен только для активных маршрутов: noUnusedLocals не любит незадействованные
import vehicle02 from '../assets/racks/vehicle02.png'
import vehicle01 from '../assets/racks/vehicle01.png'
import vehicle03 from '../assets/racks/vehicle03.png'
import vehicle06 from '../assets/racks/vehicle06.png'

/**
 * Движущаяся техника по складу.
 *
 * Анимация не идёт непрерывно: одна машина запускается по событию (trigger).
 * Случайно выбирается маршрут из warehouseVehicleRoutes, техника появляется
 * в from и едет в сторону to, пока целиком не выйдет за границу экрана.
 * После этого она уничтожается и следующая не запускается — ждёт следующего
 * trigger. Так транспорт не возникает на глазах у игрока: запуск происходит
 * в момент нажатия кнопки закрытия модалки, пока игровое поле скрыто.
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
  /** Зеркалить картинку по горизонтали, по умолчанию false */
  flipped?: boolean
  /** Угол поворота картинки в градусах (по часовой стрелке), по умолчанию 0 */
  angle?: number
  /** Слой отрисовки: больше — выше (фон лежит на 0) */
  z?: number
  /** Относительная вероятность выбора маршрута при спавне, по умолчанию 1 */
  weight?: number
}

/** Едущая машина */
interface ActiveVehicle {
  sprite: Sprite
  route: WarehouseVehicleRoute
  /** Секунды в пути */
  elapsed: number
}

/**
 * Маршруты по умолчанию — черновик, координаты подгоняются под арт.
 * width подобран по аналогии со статичной техникой в warehouseElements.ts.
 */
export const warehouseVehicleRoutes: WarehouseVehicleRoute[] = [
  {
    url: vehicle01,
    from: { x: 0.83, y: 0.9 },
    to: { x: 0.28, y: 0.748 },
    speed: 0.04,
    width: 0.082,
    z: 60,
    flipped: true,
    angle: 0,
  },
  {
    url: vehicle01,
    from: { x: 0.75, y: 0.83 },
    to: { x: 0.915, y: 0.78 },
    speed: 0.04,
    width: 0.082,
    z: 60,
    flipped: false,
    angle: -5,
  },
  {
    url: vehicle01,
    from: { x: 0.525, y: 0.765 },
    to: { x: 0.94, y: 0.645 },
    speed: 0.04,
    width: 0.082,
    z: 60,
    flipped: false,
    angle: -5,
  },
  {
    url: vehicle01,
    from: { x: 0.31, y: 0.695 },
    to: { x: 0.895, y: 0.545 },
    speed: 0.04,
    width: 0.082,
    z: 60,
    flipped: false,
    angle: -5,
  },
  {
    url: vehicle06,
    from: { x: 0.81, y: 0.47 },
    to: { x: 0.13, y: 0.63 },
    speed: 0.04,
    width: 0.08,
    z: 60,
    flipped: false,
    angle: -5,
  },
  {
    url: vehicle01,
    from: { x: 0.81, y: 0.47 },
    to: { x: 0.13, y: 0.63 },
    speed: 0.04,
    width: 0.08,
    z: 60,
    flipped: false,
    angle: -5,
  },
  {
    url: vehicle02,
    from: { x: 0.81, y: 0.47 },
    to: { x: 0.14, y: 0.635 },
    speed: 0.04,
    width: 0.077,
    z: 60,
    flipped: false,
    angle: 2,
  },
  {
    url: vehicle03,
    from: { x: 0.81, y: 0.47 },
    to: { x: 0.14, y: 0.635 },
    speed: 0.04,
    width: 0.077,
    z: 60,
    flipped: false,
    angle: 2,
  },
  {
    url: vehicle03,
    from: { x: 0.79, y: 0.395 },
    to: { x: 0.04, y: 0.55 },
    speed: 0.04,
    width: 0.077,
    z: 100,
    flipped: false,
    angle: 2,
  },
  {
    url: vehicle02,
    from: { x: 0.79, y: 0.395 },
    to: { x: 0.04, y: 0.55 },
    speed: 0.04,
    width: 0.077,
    z: 100,
    flipped: false,
    angle: 6,
  },
  {
    url: vehicle01,
    from: { x: 0.78, y: 0.39 },
    to: { x: 0.04, y: 0.55 },
    speed: 0.04,
    width: 0.077,
    z: 100,
    flipped: false,
    angle: 6,
  },
  {
    url: vehicle02,
    from: { x: 0.02, y: 0.64 },
    to: { x: 0.87, y: 0.88 },
    speed: 0.04,
    width: 0.077,
    z: 60,
    flipped: true,
    angle: 0,
  },
  {
    url: vehicle03,
    from: { x: 0.02, y: 0.64 },
    to: { x: 0.87, y: 0.88 },
    speed: 0.04,
    width: 0.077,
    z: 60,
    flipped: true,
    angle: 0,
  },
  {
    url: vehicle02,
    from: { x: 0.75, y: 0.38 },
    to: { x: 0.98, y: 0.43 },
    speed: 0.04,
    width: 0.077,
    z: 60,
    flipped: true,
    angle: -5,
  },
  {
    url: vehicle03,
    from: { x: 0.75, y: 0.38 },
    to: { x: 0.98, y: 0.43 },
    speed: 0.04,
    width: 0.077,
    z: 60,
    flipped: true,
    angle: -5,
  },
]

// Эталонный аспект фона (9:21) — для нормировки размера по диагонали
const BASE_ASPECT = 9 / 21
const DIAG_BASE = Math.sqrt(1 + 1 / (BASE_ASPECT * BASE_ASPECT))

/**
 * Управление анимацией техники.
 * trigger запускает одну поездку, cleanup останавливает анимацию и чистит текстуры.
 */
export interface WarehouseVehiclesHandle {
  /** Запустить одну поездку. Пока едет машина, повторные вызовы игнорируются */
  trigger: () => void
  /** Остановить анимацию и выгрузить текстуры */
  cleanup: () => void
}

/**
 * Запускает систему анимации техники поверх фона игрового экрана.
 * Сама по себе ничего не показывает: первая машина появится после trigger().
 * @param app приложение Pixi, на котором уже лежит фон
 * @param routes маршруты, по умолчанию warehouseVehicleRoutes
 * @returns handle с методами trigger и cleanup
 */
export function startWarehouseVehicles(
  app: Application,
  routes: WarehouseVehicleRoute[] = warehouseVehicleRoutes,
): WarehouseVehiclesHandle {
  const textures = new Map<string, Texture>()
  const loadedUrls: string[] = []
  let current: ActiveVehicle | null = null
  /** Запрошен запуск, но текстуры ещё грузятся — спавн ждёт следующего тика */
  let pending = false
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
    const { route, elapsed, sprite } = car

    // anchor 0.5 — x/y задают центр спрайта
    sprite.anchor.set(0.5)

    const diag = Math.sqrt(winW * winW + winH * winH)
    const textureWidth = sprite.texture.width
    if (textureWidth > 0) {
      const scale = (diag * route.width) / (textureWidth * DIAG_BASE)
      // Отрицательный scaleX зеркалит спрайт вокруг центра (anchor 0.5)
      sprite.scale.set(route.flipped ? -scale : scale, scale)
    }

    sprite.rotation = ((route.angle ?? 0) * Math.PI) / 180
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

  /** Ставит на экран случайную машину. false — маршрут/текстура ещё недоступны */
  const spawnNext = (winW: number, winH: number): boolean => {
    if (disposed || current) return false

    const route = pickRoute()
    const texture = route ? textures.get(route.url) : undefined
    if (!route || !texture) return false

    const sprite = new Sprite(texture)
    current = { sprite, route, elapsed: 0 }
    applyTransform(current, winW, winH)
    app.stage.addChild(sprite)
    return true
  }

  /** Снимает текущую машину со сцены */
  const destroyCurrent = (): void => {
    if (!current) return
    app.stage.removeChild(current.sprite)
    current.sprite.destroy()
    current = null
  }

  const tickerCallback = (ticker: Ticker): void => {
    const deltaSec = ticker.deltaMS / 1000
    // Размеры области отрисовки (вертикальная колонка #app), а не окна браузера
    const winW = app.screen.width
    const winH = app.screen.height

    // Свободно: запускаем, только если был запрос trigger()
    if (!current) {
      if (pending && spawnNext(winW, winH)) {
        pending = false
      }
      return
    }

    // Позиция считается из долей экрана каждый кадр, поэтому отдельный
    // обработчик ресайза не нужен: машина сама ложится на новую геометрию.
    current.elapsed += deltaSec
    applyTransform(current, winW, winH)

    // Съехала с экрана — умирает. Следующая поездка только по новому trigger()
    if (isOutOfBounds(current.sprite, winW, winH)) {
      destroyCurrent()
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

    app.ticker.add(tickerCallback)
  }

  void start().catch((error) => {
    console.error('❌ Ошибка запуска анимации техники склада:', error)
  })

  const trigger = (): void => {
    // Пока едет машина или запуск уже запрошен — второй не нужен
    if (disposed || current || pending) return
    pending = true
  }

  const cleanup = (): void => {
    disposed = true
    pending = false

    if (app.ticker) {
      app.ticker.remove(tickerCallback)
    }

    if (app.stage) {
      destroyCurrent()
    }

    // Освобождаем из кеша только то, что загрузили сами
    for (const url of loadedUrls) {
      void Assets.unload(url)
    }
  }

  return { trigger, cleanup }
}
