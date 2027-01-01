import type { Equipment, Staff, Rigging } from '../types/index.ts'
import { pickerImages, richDriversImages, interfaceIconImages } from '../assets/assetLoader.ts'
import { getEquipmentImage, getRiggingImage } from '../utils/assets.ts'
import { createPriceElement, formatMoney } from '../utils/format.ts'
import { createProgressBar } from '../utils/progressBar.ts'
import { showErrorModal } from '../utils/modalFactory.ts'
import { createShopOverlay } from '../utils/shopModalFactory.ts'
import coinImage from '../assets/coin/1.png'
import { getState, updateState } from '../state/state.ts'
import { addItemToShop, isItemPurchased } from '../state/inventoryStore.ts'
import { getEquipmentById, getStaffById, getRiggingById } from '../utils/itemLookup.ts'
import { playSound } from '../state/audioManager.ts'
import { levelFromXp } from '../data/playerLevels.ts'
import { getUnlockLevel } from '../utils/unlocks.ts'
import { pushSave } from '../utils/cloudSync.ts'

type ShopCategoryId = 'orderPickers' | 'reachTrucks' | 'pickers' | 'reachTruckDrivers' | 'rigging'

const SHOP_CATEGORIES = [
  { id: 'orderPickers', label: 'Ордерпикеры', icon: interfaceIconImages['orderpickers'] },
  { id: 'reachTrucks', label: 'Ричтраки', icon: interfaceIconImages['forclifts'] },
  { id: 'pickers', label: 'Сборщики', icon: interfaceIconImages['pickers'] },
  { id: 'reachTruckDrivers', label: 'Водители ричтраков', icon: interfaceIconImages['forcliftDriver'] },
  { id: 'rigging', label: 'Снаряжение', icon: interfaceIconImages['rigging'] },
]

function updateMoneyDisplay(container: HTMLElement): void {
  const el = container.querySelector('.game-money')
  if (el) {
    el.textContent = formatMoney(getState().money)
  }
}

/** Карточка-заглушка, когда в категории не осталось товаров */
function createEmptyCard(categoryId: ShopCategoryId): HTMLElement {
  const emptyCard = document.createElement('div')
  emptyCard.className = 'shop-card'
  emptyCard.style.textAlign = 'center'
  emptyCard.style.padding = '2rem'
  emptyCard.style.opacity = '0.5'
  emptyCard.style.color = '#999'
  emptyCard.textContent = categoryId === 'rigging'
    ? 'Нет доступного снаряжения'
    : categoryId === 'pickers' || categoryId === 'reachTruckDrivers'
      ? 'Нет доступного персонала'
      : 'Нет доступной техники'
  return emptyCard
}

/**
 * Убирает карточку купленного сотрудника из сетки без её полной перерисовки,
 * чтобы прокрутка магазина сохранилась.
 */
function removePurchasedCard(card: HTMLElement, categoryId: ShopCategoryId): void {
  const grid = card.parentElement
  card.remove()
  if (grid && grid.children.length === 0) {
    grid.appendChild(createEmptyCard(categoryId))
  }
}

/** Длительность анимации покупки, мс — совпадает с @keyframes shop-card-purchase */
const PURCHASE_ANIMATION_MS = 400

/**
 * Проигрывает анимацию покупки на карточке: она сжимается и возвращается.
 * Нужна для тач-устройств, где hover отключён и покупка иначе
 * подтверждается только звуком.
 * @param onDone — вызывается один раз после окончания анимации
 * (или сразу по таймеру, если анимация отключена через prefers-reduced-motion)
 */
function playPurchaseAnimation(card: HTMLElement, onDone?: () => void): void {
  // Перезапуск анимации при повторных покупках той же карточки
  card.classList.remove('shop-card-purchased')
  void card.offsetWidth
  card.classList.add('shop-card-purchased')

  let finished = false
  const finish = (): void => {
    if (finished) return
    finished = true
    card.classList.remove('shop-card-purchased')
    onDone?.()
  }

  card.addEventListener('animationend', finish, { once: true })
  window.setTimeout(finish, PURCHASE_ANIMATION_MS)
}

/**
 * Создаёт карточку товара магазина.
 */
function createCard(item: Equipment | Staff | Rigging, categoryId: ShopCategoryId, container: HTMLElement): HTMLElement {
  const card = document.createElement('div')
  card.className = 'shop-card'

  // Снаряжение
  if (categoryId === 'rigging') {
    const rig = item as Rigging
    const imageSrc = getRiggingImage(rig.image)
    if (imageSrc) {
      const image = document.createElement('img')
      image.className = 'shop-card-image'
      image.src = imageSrc
      image.alt = rig.name
      image.onerror = () => {
        image.style.display = 'none'
        const placeholder = document.createElement('div')
        placeholder.className = 'shop-card-image-placeholder'
        placeholder.textContent = '🪖'
        card.insertBefore(placeholder, card.firstChild)
      }
      card.appendChild(image)
    } else {
      const imagePlaceholder = document.createElement('div')
      imagePlaceholder.className = 'shop-card-image'
      imagePlaceholder.textContent = '🪖'
      card.appendChild(imagePlaceholder)
    }
  }

  // Техника
  if (categoryId === 'orderPickers' || categoryId === 'reachTrucks') {
    const equip = item as Equipment
    const imageSrc = getEquipmentImage(equip.image)
    if (imageSrc) {
      const image = document.createElement('img')
      image.className = 'shop-card-image'
      image.src = imageSrc
      image.alt = equip.name
      image.onerror = () => {
        image.style.display = 'none'
        const placeholder = document.createElement('div')
        placeholder.className = 'shop-card-image-placeholder'
        placeholder.textContent = '📷'
        card.insertBefore(placeholder, card.firstChild)
      }
      card.appendChild(image)
    } else {
      const imagePlaceholder = document.createElement('div')
      imagePlaceholder.className = 'shop-card-image'
      imagePlaceholder.textContent = '📷'
      card.appendChild(imagePlaceholder)
    }
  }

  // Персонал
  if (categoryId === 'pickers' || categoryId === 'reachTruckDrivers') {
    const staff = item as Staff
    const avatarKey = staff.avatar
    const imageSrc = avatarKey ? (pickerImages[avatarKey] || richDriversImages[avatarKey]) : ''
    if (imageSrc) {
      const image = document.createElement('img')
      image.className = 'shop-card-image'
      image.src = imageSrc
      image.alt = staff.name
      image.onerror = () => {
        image.style.display = 'none'
        const placeholder = document.createElement('div')
        placeholder.className = 'shop-card-image-placeholder'
        placeholder.textContent = '👤'
        card.insertBefore(placeholder, card.firstChild)
      }
      card.appendChild(image)
    } else {
      const imagePlaceholder = document.createElement('div')
      imagePlaceholder.className = 'shop-card-image'
      imagePlaceholder.textContent = '👤'
      card.appendChild(imagePlaceholder)
    }
  }

  const name = document.createElement('h3')
  name.className = 'shop-card-name'
  name.textContent = item.name
  card.appendChild(name)

  const price = createPriceElement(
    categoryId === 'orderPickers' || categoryId === 'reachTrucks' 
      ? (item as Equipment).price 
      : categoryId === 'rigging'
        ? (item as Rigging).price
        : (item as Staff).cost,
    coinImage
  )
  price.className = 'shop-card-price'
  card.appendChild(price)

  // Прогресс-бары для техники и персонала
  if (categoryId === 'orderPickers' || categoryId === 'reachTrucks') {
    const equip = item as Equipment
    const speedValue = equip.speed ?? 0
    card.appendChild(createProgressBar('Скорость', speedValue))
  } else if (categoryId === 'pickers' || categoryId === 'reachTruckDrivers') {
    const staff = item as Staff
    const speedValue = staff.baseSpeed ?? 0
    card.appendChild(createProgressBar('Скорость', speedValue))
  } else if (categoryId === 'rigging') {
    const rig = item as Rigging
    const speedValue = rig.speed ?? 0
    card.appendChild(createProgressBar('Скорость', speedValue))
  }

  // Кнопка покупки
  const buyBtn = document.createElement('button')
  buyBtn.type = 'button'
  buyBtn.className = 'shop-card-buy'
  buyBtn.textContent = 'Купить'
  buyBtn.addEventListener('click', (e: MouseEvent) => {
    e.stopPropagation()
    const priceNum = categoryId === 'orderPickers' || categoryId === 'reachTrucks'
      ? (item as Equipment).price
      : categoryId === 'rigging'
        ? (item as Rigging).price
        : (item as Staff).cost
    const currentMoney = getState().money
    
    // Проверка: достаточно ли денег
    if (currentMoney < priceNum) {
      playSound('message')
      showErrorModal(container, 'Недостаточно средств')
      return
    }

    // Звук покупки — деньги есть, покупка состоится
    playSound('buy')

    updateState({ money: currentMoney - priceNum })
    addItemToShop(item.id)
    updateMoneyDisplay(container)
    // Покупка — крупное событие: выгружаем сразу, не дожидаясь таймера
    void pushSave({ reason: 'manual', keepalive: true })

    // Техника и снаряжение покупаются многократно и остаются в каталоге,
    // поэтому сетку не перерисовываем: пересоздание оверлея сбрасывало
    // прокрутку магазина в начало.
    // Персонал после покупки из каталога исчезает — убираем только его карточку,
    // но после анимации, чтобы покупка была видна и на тач-устройствах.
    const isStaff = categoryId === 'pickers' || categoryId === 'reachTruckDrivers'
    if (isStaff) buyBtn.disabled = true

    playPurchaseAnimation(card, () => {
      if (isStaff) removePurchasedCard(card, categoryId)
    })
  })
  card.appendChild(buyBtn)
  
  return card
}

export function renderShopModal(container: HTMLElement): HTMLElement {
  const content = document.createElement('div')
  content.className = 'shop-container'

  for (const cat of SHOP_CATEGORIES) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'shop-category-btn'
    const iconImg = document.createElement('img')
    iconImg.className = 'shop-category-icon'
    iconImg.src = cat.icon
    iconImg.alt = cat.label
    const labelEl = document.createElement('span')
    labelEl.className = 'shop-category-label'
    labelEl.textContent = cat.label
    btn.appendChild(iconImg)
    btn.appendChild(labelEl)
    btn.addEventListener('click', () => {
      playSound('click')
      openCategory(cat.id as ShopCategoryId, container)
    })
    content.appendChild(btn)
  }

  return content
}

function openCategory(categoryId: ShopCategoryId, container: HTMLElement): void {
  // Берём ID из state.shop
  const shop = getState().shop
  let idList: string[] = []
  
  if (categoryId === 'orderPickers') {
    idList = shop.equipment.orderPickers
  } else if (categoryId === 'reachTrucks') {
    idList = shop.equipment.reachTrucks
  } else if (categoryId === 'pickers') {
    idList = shop.staff.pickers
  } else if (categoryId === 'reachTruckDrivers') {
    idList = shop.staff.reachTruckDrivers
  } else if (categoryId === 'rigging') {
    idList = shop.rigging
  }

  // Преобразуем ID в полные объекты
  const playerLevel = levelFromXp(getState().xpMoney)
  const unlockLevel = getUnlockLevel(getState().xpMoney, getState().endingsSeen)

  let items: Array<Equipment | Staff | Rigging> = []
  if (categoryId === 'pickers' || categoryId === 'reachTruckDrivers') {
    items = idList
      .map(id => getStaffById(id))
      .filter((item): item is NonNullable<typeof item> => item !== undefined)
      .filter(item => item.purpose === 'shop')
      .filter(item => !isItemPurchased(item.id))
  } else if (categoryId === 'rigging') {
    items = idList
      .map(id => getRiggingById(id))
      .filter((item): item is NonNullable<typeof item> => item !== undefined)
      // Слабые предметы пропадают из магазина с определённого уровня игрока
      .filter(item => !item.removeLevel || playerLevel < item.removeLevel)
      .sort((a, b) => {
        const order: Record<string, number> = { headdress: 1, uniform: 2, tool: 3 }
        return (order[a.type] ?? 99) - (order[b.type] ?? 99)
      })
  } else {
    items = idList
      .map(id => getEquipmentById(id))
      .filter((item): item is NonNullable<typeof item> => item !== undefined)
      .filter(item => !item.unlockLevel || unlockLevel >= item.unlockLevel)
      // Слабые предметы пропадают из магазина с определённого уровня игрока
      .filter(item => !item.removeLevel || playerLevel < item.removeLevel)
  }

  createShopOverlay(container, (onClose) => {
    const modal = document.createElement('div')
    modal.className = 'shop-modal'

    const header = document.createElement('div')
    header.className = 'shop-modal-header'

    const title = document.createElement('h2')
    title.className = 'shop-modal-title'
    title.textContent = SHOP_CATEGORIES.find(c => c.id === categoryId)?.label ?? ''
    header.appendChild(title)

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'shop-modal-close'
    closeBtn.innerHTML = '×'
    closeBtn.addEventListener('click', () => {
      playSound('click')
      onClose()
    })
    header.appendChild(closeBtn)

    modal.appendChild(header)

    const itemsGrid = document.createElement('div')
    itemsGrid.className = 'shop-items-grid'

    if (items.length === 0) {
      itemsGrid.appendChild(createEmptyCard(categoryId))
    } else {
      for (const item of items) {
        const card = createCard(item, categoryId, container)
        itemsGrid.appendChild(card)
      }
    }

    modal.appendChild(itemsGrid)
    return modal
  })
}

