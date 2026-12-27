import { Application, Assets, Sprite, Texture, Ticker } from 'pixi.js'
import { computeCarRotation, updateCarScale } from '../utils/pixiHelpers.ts'

interface MovingCar {
  sprite: Sprite
  speed: number
  angle: number
  /** Множитель размера модели: грузовик — 1, легковая — 0.8 */
  scale: number
}

/** Картинка машины и её относительный размер */
interface CarFile {
  url: string
  /** Множитель размера относительно грузовика (1). Легковые — 0.8 */
  scale?: number
}

interface CarAnimationConfig {
  carFiles: CarFile[]
  /** Базовый zIndex: передние машины рисуются поверх задних */
  zIndex: number
  getStartPoint: (winW: number, winH: number) => { x: number; y: number }
  getTargetAngle: (winW: number, winH: number) => number
  isOutOfBounds: (car: MovingCar, currentWinW: number, currentWinH: number) => boolean
}

const baseSpeed = 40

/**
 * Слои отрисовки машин. Передний план ближе к игроку и должен перекрывать
 * дальние машины, поэтому у него zIndex больше.
 */
const BACK_CARS_Z_INDEX = 1
const FRONT_CARS_Z_INDEX = 10

/** Легковая машина по габаритам примерно на 20% меньше грузовика */
const CAR_SCALE_LIGHT = 0.8

// Статические импорты картинок — Vite хэширует их в dist/
// (в dev работает и как строка, но в проде src/ недоступен)
import carBack1 from '../assets/transportBack/car1.png'
import carBack2 from '../assets/transportBack/car2.png'
import carBack3 from '../assets/transportBack/car3.png'
import carBack4 from '../assets/transportBack/car4.png'
import carBack5 from '../assets/transportBack/car5.png'
import carBack6 from '../assets/transportBack/car6.png'

import carFront1 from '../assets/transportFront/car1.png'
import carFront2 from '../assets/transportFront/car2.png'
import carFront3 from '../assets/transportFront/car3.png'
import carFront4 from '../assets/transportFront/car4.png'
import carFront5 from '../assets/transportFront/car5.png'
import carFront6 from '../assets/transportFront/car6.png'
import carFront7 from '../assets/transportFront/car7.png'
import carFront8 from '../assets/transportFront/car8.png'

const BACK_CAR_FILES: CarFile[] = [
  { url: carBack1 },
  { url: carBack2, scale: CAR_SCALE_LIGHT },
  { url: carBack3 },
  { url: carBack4, scale: CAR_SCALE_LIGHT },
  { url: carBack5, scale: CAR_SCALE_LIGHT },
  { url: carBack6, scale: CAR_SCALE_LIGHT },
]

const FRONT_CAR_FILES: CarFile[] = [
  { url: carFront1 },
  { url: carFront2, scale: CAR_SCALE_LIGHT },
  { url: carFront3, scale: CAR_SCALE_LIGHT },
  { url: carFront4, scale: CAR_SCALE_LIGHT },
  { url: carFront5 },
  { url: carFront6 },
  { url: carFront7, scale: CAR_SCALE_LIGHT },
  { url: carFront8, scale: CAR_SCALE_LIGHT },
]

export function startCarAnimationBack(app: Application): () => void {
  return startCarAnimation(app, {
    carFiles: BACK_CAR_FILES,
    zIndex: BACK_CARS_Z_INDEX,
    getStartPoint: (winW, winH) => ({ x: winW, y: winH * 0.86 }),
    getTargetAngle: (winW, winH) => Math.atan2(-winH / 2.95, -winW),
    isOutOfBounds: (car, _currentWinW, currentWinH) =>
      car.sprite.x < -car.sprite.width ||
      car.sprite.y < -car.sprite.height ||
      car.sprite.y > currentWinH + car.sprite.height,
  })
}

export function startCarAnimationFront(app: Application): () => void {
  return startCarAnimation(app, {
    carFiles: FRONT_CAR_FILES,
    zIndex: FRONT_CARS_Z_INDEX,
    getStartPoint: (_winW, winH) => ({ x: 0, y: winH / 1.83 }),
    getTargetAngle: (winW, winH) => {
      const targetX = winW * 1.09
      const targetY = winH * 0.875
      const dx = targetX - 0
      const dy = targetY - winH / 2
      return Math.atan2(dy, dx)
    },
    isOutOfBounds: (car, _currentWinW, currentWinH) =>
      car.sprite.x > _currentWinW + car.sprite.width ||
      car.sprite.y > currentWinH + car.sprite.height ||
      car.sprite.y < -car.sprite.height,
  })
}

function startCarAnimation(app: Application, config: CarAnimationConfig): () => void {
  // Текстура + её относительный размер
  const carTextures: { texture: Texture; scale: number }[] = []
  const activeCars: MovingCar[] = []
  const loadedUrls: string[] = []
  // Анимация могла быть остановлена до окончания загрузки текстур (быстрый переход с экрана)
  let disposed = false

  const spawnCar = (winW: number, winH: number) => {
    if (carTextures.length === 0) return

    const picked = carTextures[Math.floor(Math.random() * carTextures.length)]
    const sprite = new Sprite(picked.texture)
    sprite.anchor.set(0.5)

    updateCarScale(sprite, winW, winH, picked.scale)
    sprite.rotation = computeCarRotation(winW, winH)
    // Передние машины перекрывают задние независимо от порядка добавления на сцену
    sprite.zIndex = config.zIndex

    const start = config.getStartPoint(winW, winH)
    sprite.x = start.x
    sprite.y = start.y

    activeCars.push({
      sprite,
      speed: baseSpeed,
      angle: config.getTargetAngle(winW, winH),
      scale: picked.scale,
    })
    app.stage.addChild(sprite)
  }

  const tickerCallback = (ticker: Ticker) => {
    // lastTime — абсолютный timestamp (performance.now()), а не дельта кадра
    const elapsedSec = ticker.lastTime / 1000
    // Размеры области отрисовки (вертикальная колонка #app), а не окна браузера
    const currentWinW = app.screen.width
    const currentWinH = app.screen.height

    // Первый тик только планирует следующую машину: стартовая уже создана при запуске.
    // Без этого elapsedSec (большой timestamp) сразу превышал нулевой nextSpawnTime
    // и на первом кадре появлялась вторая машина поверх первой.
    if (nextSpawnTime === null) {
      nextSpawnTime = elapsedSec + 2 + Math.random() * 2
    } else if (elapsedSec >= nextSpawnTime) {
      spawnCar(currentWinW, currentWinH)
      nextSpawnTime = elapsedSec + 2 + Math.random() * 2
    }

    for (let i = activeCars.length - 1; i >= 0; i--) {
      const car = activeCars[i]
      car.sprite.x += Math.cos(car.angle) * car.speed * (ticker.deltaTime / 16)
      car.sprite.y += Math.sin(car.angle) * car.speed * (ticker.deltaTime / 16)

      if (config.isOutOfBounds(car, currentWinW, currentWinH)) {
        app.stage.removeChild(car.sprite)
        activeCars.splice(i, 1)
      }
    }
  }

  const resizeHandler = () => {
    const _winW = app.screen.width
    const winH = app.screen.height

    for (let i = activeCars.length - 1; i >= 0; i--) {
      const car = activeCars[i]
      updateCarScale(car.sprite, _winW, winH, car.scale)
      car.sprite.rotation = computeCarRotation(_winW, winH)
      car.angle = config.getTargetAngle(_winW, winH)

      if (config.isOutOfBounds(car, _winW, winH)) {
        app.stage.removeChild(car.sprite)
        activeCars.splice(i, 1)
      }
    }
  }

  let nextSpawnTime: number | null = null

  /** Раскладывает загруженные текстуры вместе с их относительным размером */
  const collectTextures = (): void => {
    for (const file of config.carFiles) {
      const texture = Assets.cache.get(file.url) as Texture | undefined
      if (texture) {
        carTextures.push({ texture, scale: file.scale ?? 1 })
      }
    }
  }

  const start = (): void => {
    // Приложение уже уничтожено или экран закрыт — запускать нечего
    if (disposed || !app.stage) return
    collectTextures()
    // Сортировка по zIndex: иначе машина, заспавненная позже, рисуется поверх всех
    app.stage.sortableChildren = true

    const winW = app.screen.width
    const winH = app.screen.height
    spawnCar(winW, winH)

    app.ticker.add(tickerCallback)
    window.addEventListener('resize', resizeHandler)
  }

  // Загружаем только те текстуры, которых ещё нет в кеше
  const urlsToLoad = config.carFiles
    .map(file => file.url)
    .filter(url => !Assets.cache.has(url))

  if (urlsToLoad.length > 0) {
    void Assets.load(urlsToLoad).then(() => {
      loadedUrls.push(...urlsToLoad)
      start()
    })
  } else {
    start()
  }

  // Функция очистки
  return () => {
    disposed = true
    window.removeEventListener('resize', resizeHandler)

    // Приложение могло быть уже уничтожено (например, при переходе между экранами)
    if (app.ticker) {
      app.ticker.remove(tickerCallback)
    }

    // Удаляем все машины со сцены
    if (app.stage) {
      for (const car of activeCars) {
        app.stage.removeChild(car.sprite)
      }
    }
    activeCars.length = 0

    // Освобождаем текстуры из кеша
    for (const url of loadedUrls) {
      void Assets.unload(url)
    }
  }
}
