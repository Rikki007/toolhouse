import { getState } from '../state/state.ts'
import { createModal, showConfirmModal } from '../utils/modalFactory.ts'
import { createInventoryCard, type InventoryCardUpgrade, createTokenCard } from '../utils/inventory.ts'
import { getItemById, getRiggingById, getStaffById } from '../utils/itemLookup.ts'
import { sellItem, removeStaffFromInventory, sellRiggingItem, sellTechniqueItem, upgradeStaff, sellItemAll, sellRiggingItemAll, sellTechniqueItemAll } from '../state/inventoryStore.ts'
import { MAX_TIER_LEVEL } from '../data/staffUpgrades.ts'
import { getStaffTierProgress, getNextUpgrade } from '../utils/staffUpgrades.ts'
import { updateUpgradeCardUI } from '../utils/inventory.ts'
import { createTokenUpgradeButton } from './staffUpgradeButton.ts'
import { openStaffTokenPicker } from './staffTokenModal.ts'
import { assignStaffToShift, getActiveShifts, getShiftSlotAvailability } from '../state/shiftsStore.ts'
import { getStaffRestRemainingMs } from '../utils/staffRest.ts'
import { playSound } from '../state/audioManager.ts'
import { getUnlockLevel } from '../utils/unlocks.ts'
import { TOKENS } from '../data/tokens.ts'
import type { TokenId } from '../types/index.ts'
import { consumeToken, getTokenSellPrice, sellAllTokens, sellLootboxToken } from '../state/tokenStore.ts'
import { applyTokenEffect } from '../utils/tokenEffects.ts'
import { openLootBoxSequence } from './lootboxModal.ts'
import { interfaceIconImages, tokenImages } from '../assets/assetLoader.ts'

let inventoryModalHandle: ReturnType<typeof createModal> | null = null

/** Активный фильтр инвентаря; null — показаны все разделы */
type InventoryFilterId = 'technique' | 'pickers' | 'drivers' | 'rigging' | 'tokens'

interface InventoryFilterOption {
  id: InventoryFilterId
  label: string
  icon: string
}

const INVENTORY_FILTERS: InventoryFilterOption[] = [
  { id: 'technique', label: 'Техника', icon: interfaceIconImages['forclifts'] },
  { id: 'pickers', label: 'Сборщики', icon: interfaceIconImages['pickers'] },
  { id: 'drivers', label: 'Водители', icon: interfaceIconImages['forcliftDriver'] },
  { id: 'rigging', label: 'Снаряжение', icon: interfaceIconImages['rigging'] },
  { id: 'tokens', label: 'Жетоны', icon: tokenImages['lootboxTokenGold'] },
]

let activeInventoryFilter: InventoryFilterId | null = null

/** Показывать ли раздел при текущем фильтре */
function isSectionVisible(id: InventoryFilterId): boolean {
  return activeInventoryFilter === null || activeInventoryFilter === id
}

/** Колбэк закрытия текущей модалки инвентаря (для использования жетонов) */
let inventoryCloseCallback: (() => void) | null = null

export function openInventoryModal(container: HTMLElement): void {
  if (inventoryModalHandle) {
    inventoryModalHandle.close()
    inventoryModalHandle = null
    return
  }

  // При каждом открытии показываем все разделы
  activeInventoryFilter = null

  inventoryModalHandle = createModal(container, {
    overlayClass: 'inventory-modal-overlay',
    renderContent: (onClose) => renderInventoryModal(container, onClose),
    onClose: () => {
      inventoryModalHandle = null
      inventoryCloseCallback = null
    },
  })
}

/** Открыть модальное окно выбора смены */
function openShiftSelector(staffId: string, role: 'forklift' | 'picker'): void {
  const container = document.querySelector('.game-screen') as HTMLElement | null
  if (!container) return

  // Сотрудник на больничном после сюжетного события — в смену пока нельзя
  const restLeft = getStaffRestRemainingMs(getState(), staffId)
  if (restLeft > 0) {
    alert(`Сотрудник на больничном и вернётся через ${Math.ceil(restLeft / 60000)} мин.`)
    return
  }

  const activeShifts = getActiveShifts()
  if (activeShifts.length === 0) {
    alert('Нет активных смен')
    return
  }

  // Получаем информацию о свободных слотах
  const slotAvailability = getShiftSlotAvailability(role)

  createModal(container, {
    overlayClass: 'shift-selector-overlay',
    renderContent: (onClose) => {
      const modal = document.createElement('div')
      modal.className = 'shift-selector-modal'

      const header = document.createElement('div')
      header.className = 'shift-selector-header'

      const title = document.createElement('h3')
      title.className = 'shift-selector-title'
      title.textContent = 'Выберите смену'
      header.appendChild(title)

      const closeBtn = document.createElement('button')
      closeBtn.type = 'button'
      closeBtn.className = 'shift-selector-close'
      closeBtn.textContent = '×'
      closeBtn.addEventListener('click', () => {
        playSound('click')
        onClose()
      })
      header.appendChild(closeBtn)

      modal.appendChild(header)

      const body = document.createElement('div')
      body.className = 'shift-selector-body'

      // Список смен
      const shiftList = document.createElement('div')
      shiftList.className = 'shift-selector-list'

      for (const shift of activeShifts) {
        // Ищем доступные слоты для этой смены
        const avail = slotAvailability.find(a => a.shiftId === shift.id)
        const availableSlots = avail?.availableSlots ?? 0
        const isFull = availableSlots === 0

        const shiftItem = document.createElement('div')
        shiftItem.className = 'shift-selector-item'
        
        if (isFull) {
          // Смена заполнена — делаем неактивной
          shiftItem.classList.add('shift-selector-item-full')
          shiftItem.textContent = `${shift.label} (нет мест)`
        } else {
          // Смена свободна — показываем количество мест
          shiftItem.textContent = `${shift.label} (${availableSlots} мест)`
          shiftItem.addEventListener('click', () => {
            playSound('click')
            // Назначаем сотрудника
            const success = assignStaffToShift(shift.id, role, staffId)
            
            if (success) {
              // Удаляем из inventory
              removeStaffFromInventory(staffId)
              // Закрываем выбор смены
              onClose()
              // Перерисовываем инвентарь на месте — скролл не сбрасывается
              refreshInventory(container)
            } else {
              alert('Не удалось назначить сотрудника')
            }
          })
        }
        
        shiftList.appendChild(shiftItem)
      }

      body.appendChild(shiftList)
      modal.appendChild(body)
      return modal
    },
  })
}

/**
 * Собирает данные прокачки квалификации для карточки сотрудника.
 * undefined — сотрудника нет в каталоге.
 */
function buildStaffUpgrade(staffId: string): InventoryCardUpgrade | undefined {
  const staff = getStaffById(staffId)
  if (!staff) return undefined

  const state = getState()
  const playerLevel = getUnlockLevel(state.xpMoney, state.endingsSeen)
  const progress = getStaffTierProgress(staff, state.staffUpgrades)
  const next = getNextUpgrade(staff, state.staffUpgrades, playerLevel)

  return {
    level: progress.level,
    maxLevel: MAX_TIER_LEVEL,
    tier: progress.tier,
    cost: next?.cost ?? 0,
    affordable: next ? state.money >= next.cost : false,
    staffId,
    onUpgrade: () => {
      if (!upgradeStaff(staffId)) return
      playSound('buy')
      // Обновляем карточки на месте — скролл не сбрасывается
      updateUpgradeCardUI()
    },
  }
}

/**
 * Кнопка «Применить жетон повышения» для карточки сотрудника.
 * undefined — жетона нет либо сотрудник на максимуме.
 */
function buildTokenAction(staffId: string): HTMLElement[] | undefined {
  const staff = getStaffById(staffId)
  if (!staff) return undefined

  const button = createTokenUpgradeButton(staff, () => {
    // Обновляем карточки на месте — скролл не сбрасывается
    updateUpgradeCardUI()
  })
  return button ? [button] : undefined
}

function renderInventoryModal(container: HTMLElement, onClose: () => void): HTMLElement {
  // Запоминаем колбэк — жетоны закрывают окно инвентаря при использовании
  inventoryCloseCallback = onClose

  const modal = document.createElement('div')
  modal.className = 'inventory-modal'

  // Заголовок
  const header = document.createElement('div')
  header.className = 'inventory-modal-header'

  const title = document.createElement('h3')
  title.className = 'inventory-modal-title'
  title.textContent = 'Инвентарь'
  header.appendChild(title)

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'modal-close-btn inventory-modal-close'
  closeBtn.textContent = '×'
  closeBtn.addEventListener('click', () => {
    playSound('click')
    onClose()
  })
  header.appendChild(closeBtn)

  modal.appendChild(header)

  // Фильтры категорий — сразу под заголовком, вне прокручиваемой области
  const filters = document.createElement('div')
  filters.className = 'inventory-filters'
  renderInventoryFilters(filters, container)
  modal.appendChild(filters)

  const body = document.createElement('div')
  body.className = 'inventory-modal-body'
  renderInventoryBody(body, container)
  modal.appendChild(body)

  // Клик мимо карточек (карточки делают stopPropagation) — закрываем все раскрытые
  modal.addEventListener('click', () => {
    document.querySelectorAll('.inventory-card-expanded').forEach(c => {
      c.classList.remove('inventory-card-expanded')
      const btns = c.querySelector('.inventory-card-buttons') as HTMLElement | null
      if (btns) btns.style.display = 'none'
    })
  })

  return modal
}

/**
 * Панель круглых иконок-фильтров.
 * Повторное нажатие на активную иконку сбрасывает фильтр и показывает все разделы.
 */
function renderInventoryFilters(bar: HTMLElement, container: HTMLElement): void {
  bar.replaceChildren()

  for (const filter of INVENTORY_FILTERS) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'inventory-filter-btn'
    btn.title = filter.label
    btn.setAttribute('aria-label', filter.label)
    btn.setAttribute('aria-pressed', String(activeInventoryFilter === filter.id))
    if (activeInventoryFilter === filter.id) {
      btn.classList.add('inventory-filter-btn-active')
    }

    const icon = document.createElement('img')
    icon.className = 'inventory-filter-icon'
    icon.src = filter.icon
    icon.alt = filter.label
    btn.appendChild(icon)

    btn.addEventListener('click', () => {
      playSound('click')
      activeInventoryFilter = activeInventoryFilter === filter.id ? null : filter.id
      // Обновляем панель и содержимое на месте — скролл не сбрасывается
      renderInventoryFilters(bar, container)
      refreshInventory(container)

      // При смене фильтра показываем начало списка
      const body = document.querySelector<HTMLElement>('.inventory-modal .inventory-modal-body')
      if (body) body.scrollTop = 0
    })

    bar.appendChild(btn)
  }
}

/**
 * Группирует одинаковые ID: возвращает массив { id, count }.
 * Сохраняет порядок первого появления каждого ID.
 */
function groupIds(ids: string[]): { id: string; count: number }[] {
  const groups: { id: string; count: number }[] = []
  const index = new Map<string, number>()
  for (const id of ids) {
    const at = index.get(id)
    if (at === undefined) {
      index.set(id, groups.length)
      groups.push({ id, count: 1 })
    } else {
      groups[at].count++
    }
  }
  return groups
}

/**
 * Перерисовывает содержимое инвентаря на месте, сохраняя позицию прокрутки.
 * Полное пересоздание окна сбрасывало скролл к началу страницы.
 */
function refreshInventory(container: HTMLElement): void {
  const body = document.querySelector<HTMLElement>('.inventory-modal .inventory-modal-body')
  if (!body) return

  const scrollTop = body.scrollTop
  renderInventoryBody(body, container)
  body.scrollTop = scrollTop
}

/**
 * Окно подтверждения продажи: название, количество и сумма к получению.
 * @param count — сколько копий продаём
 * @param unitPrice — цена одной копии
 */
function showSellConfirm(
  container: HTMLElement,
  name: string,
  count: number,
  unitPrice: number,
  onYes: () => void,
): void {
  const message = count > 1
    ? `Вы точно хотите продать «${name}» ×${count}?`
    : `Вы точно хотите продать «${name}»?`

  showConfirmModal(container, message, onYes, {
    label: 'К получению',
    amount: unitPrice * count,
  })
}

/**
 * Заполняет тело окна инвентаря секциями.
 * Вызывается и при первом рендере, и при обновлении после продажи/назначения.
 */
function renderInventoryBody(body: HTMLElement, container: HTMLElement): void {
  body.replaceChildren()

  // Загружаем инвентарь (купленные товары)
  const inventory = getState().inventory

  // Секция: Техника
  const transportSection = document.createElement('div')
  transportSection.className = 'inventory-section'

  const transportTitle = document.createElement('h4')
  transportTitle.className = 'inventory-section-title'
  transportTitle.textContent = 'Техника'
  transportSection.appendChild(transportTitle)

  const transportGrid = document.createElement('div')
  transportGrid.className = 'inventory-grid'

  // Собираем все ID техники
  const allTechIds = [
    ...inventory.equipment.orderPickers,
    ...inventory.equipment.reachTrucks,
  ]

  if (allTechIds.length === 0) {
    const emptySlot = document.createElement('div')
    emptySlot.className = 'inventory-empty-card'
    emptySlot.textContent = 'Пусто'
    transportGrid.appendChild(emptySlot)
  } else {
    // Одинаковая техника складывается в одну карточку со счётчиком
    for (const { id: techId, count } of groupIds(allTechIds)) {
      const item = getItemById(techId)
      if (item) {
        const card = createInventoryCard(
          item,
          undefined,
          () => {
            showSellConfirm(container, item.name, 1, item.cost, () => {
              playSound('buy')
              sellTechniqueItem(techId)
              refreshInventory(container)
            })
          },
          undefined,
          {
            count,
            onSellAll: () => {
              showSellConfirm(container, item.name, count, item.cost, () => {
                playSound('buy')
                sellTechniqueItemAll(techId)
                refreshInventory(container)
              })
            },
          }
        )
        transportGrid.appendChild(card)
      }
    }
  }

  transportSection.appendChild(transportGrid)
  if (isSectionVisible('technique')) body.appendChild(transportSection)

  // Секция: Сборщики
  const pickersSection = document.createElement('div')
  pickersSection.className = 'inventory-section'

  const pickersTitle = document.createElement('h4')
  pickersTitle.className = 'inventory-section-title'
  pickersTitle.textContent = 'Сборщики'
  pickersSection.appendChild(pickersTitle)

  const pickersGrid = document.createElement('div')
  pickersGrid.className = 'inventory-grid'

  const pickerIds = inventory.staff.pickers
  if (pickerIds.length === 0) {
    const emptyCard = document.createElement('div')
    emptyCard.className = 'inventory-empty-card'
    emptyCard.textContent = 'Нет сборщиков'
    pickersGrid.appendChild(emptyCard)
  } else {
    // Одинаковые сотрудники складываются в одну карточку со счётчиком
    for (const { id: pickerId, count } of groupIds(pickerIds)) {
      const item = getItemById(pickerId, getState().staffUpgrades)
      if (item) {
        const card = createInventoryCard(
          item,
          () => {
            // Назначить — открываем выбор смены
            openShiftSelector(pickerId, 'picker')
          },
          () => {
            // Продажа требует подтверждения — сумма возврата зависит от состояния shop
            showSellConfirm(container, item.name, 1, item.cost, () => {
              playSound('buy')
              // Продать — перемещаем в shop и возвращаем деньги
              sellItem(pickerId)
              refreshInventory(container)
            })
          },
          buildStaffUpgrade(pickerId),
          {
            count,
            extraActions: buildTokenAction(pickerId),
            onSellAll: () => {
              showSellConfirm(container, item.name, count, item.cost, () => {
                playSound('buy')
                sellItemAll(pickerId)
                refreshInventory(container)
              })
            },
          }
        )
        pickersGrid.appendChild(card)
      }
    }
  }

  pickersSection.appendChild(pickersGrid)
  if (isSectionVisible('pickers')) body.appendChild(pickersSection)

  // Секция: Водители ричтраков
  const driversSection = document.createElement('div')
  driversSection.className = 'inventory-section'

  const driversTitle = document.createElement('h4')
  driversTitle.className = 'inventory-section-title'
  driversTitle.textContent = 'Водители ричтраков'
  driversSection.appendChild(driversTitle)

  const driversGrid = document.createElement('div')
  driversGrid.className = 'inventory-grid'

  const driverIds = inventory.staff.reachTruckDrivers
  if (driverIds.length === 0) {
    const emptyCard = document.createElement('div')
    emptyCard.className = 'inventory-empty-card'
    emptyCard.textContent = 'Нет водителей'
    driversGrid.appendChild(emptyCard)
  } else {
    // Одинаковые водители складываются в одну карточку со счётчиком
    for (const { id: driverId, count } of groupIds(driverIds)) {
      const item = getItemById(driverId, getState().staffUpgrades)
      if (item) {
        const card = createInventoryCard(
          item,
          () => {
            // Назначить — открываем выбор смены
            openShiftSelector(driverId, 'forklift')
          },
          () => {
            // Продажа требует подтверждения — сумма возврата зависит от состояния shop
            showSellConfirm(container, item.name, 1, item.cost, () => {
              playSound('buy')
              // Продать — перемещаем в shop и возвращаем деньги
              sellItem(driverId)
              refreshInventory(container)
            })
          },
          buildStaffUpgrade(driverId),
          {
            count,
            extraActions: buildTokenAction(driverId),
            onSellAll: () => {
              showSellConfirm(container, item.name, count, item.cost, () => {
                playSound('buy')
                sellItemAll(driverId)
                refreshInventory(container)
              })
            },
          }
        )
        driversGrid.appendChild(card)
      }
    }
  }

  driversSection.appendChild(driversGrid)
  if (isSectionVisible('drivers')) body.appendChild(driversSection)

  // Секция: Снаряжение
  const equipmentSection = document.createElement('div')
  equipmentSection.className = 'inventory-section'

  const equipmentTitle = document.createElement('h4')
  equipmentTitle.className = 'inventory-section-title'
  equipmentTitle.textContent = 'Снаряжение'
  equipmentSection.appendChild(equipmentTitle)

  const equipmentGrid = document.createElement('div')
  equipmentGrid.className = 'inventory-grid'

  const riggingIds = inventory.rigging ?? []
  if (riggingIds.length === 0) {
    const emptyCard = document.createElement('div')
    emptyCard.className = 'inventory-empty-card'
    emptyCard.textContent = 'Пусто'
    equipmentGrid.appendChild(emptyCard)
  } else {
    // Одинаковое снаряжение складывается в одну карточку со счётчиком
    for (const { id: riggingId, count } of groupIds(riggingIds)) {
      const rigging = getRiggingById(riggingId)
      if (rigging) {
        const item = {
          id: rigging.id,
          name: rigging.name,
          type: 'rigging' as const,
          category: 'Снаряжение',
          cost: rigging.price,
          speed: rigging.speed,
          imageKey: rigging.image,
        }
        const card = createInventoryCard(
          item,
          undefined,
          () => {
            // Продать — удаляем одну копию из инвентаря и возвращаем деньги
            showSellConfirm(container, item.name, 1, item.cost, () => {
              sellRiggingItem(riggingId)
              refreshInventory(container)
            })
          },
          undefined,
          {
            count,
            onSellAll: () => {
              showSellConfirm(container, item.name, count, item.cost, () => {
                sellRiggingItemAll(riggingId)
                refreshInventory(container)
              })
            },
          }
        )
        equipmentGrid.appendChild(card)
      }
    }
  }

  equipmentSection.appendChild(equipmentGrid)
  if (isSectionVisible('rigging')) body.appendChild(equipmentSection)

  // Секция: Жетоны
  const tokensSection = document.createElement('div')
  tokensSection.className = 'inventory-section'

  const tokensTitle = document.createElement('h4')
  tokensTitle.className = 'inventory-section-title'
  tokensTitle.textContent = 'Жетоны'
  tokensSection.appendChild(tokensTitle)

  const tokensGrid = document.createElement('div')
  tokensGrid.className = 'inventory-grid'

  const tokenIds = (inventory.tokens ?? []) as TokenId[]
  if (tokenIds.length === 0) {
    const emptyCard = document.createElement('div')
    emptyCard.className = 'inventory-empty-card'
    emptyCard.textContent = 'Нет жетонов'
    tokensGrid.appendChild(emptyCard)
  } else {
    // Одинаковые жетоны складываются в одну карточку со счётчиком
    for (const { id: tokenId, count } of groupIds(tokenIds)) {
      const config = TOKENS.find((t) => t.id === tokenId)
      if (!config) continue

      const card = createTokenCard(
        config.id,
        config.label,
        config.description,
        count,
        {
          onUse: () => useTokenFromInventory(config.id, container),
          onSell: () => {
            // Продать одну копию жетона по цене редкости
            showSellConfirm(container, config.label, 1, getTokenSellPrice(config.id), () => {
              sellLootboxToken(config.id)
              refreshInventory(container)
            })
          },
          onSellAll: () => {
            // Продать все копии этого жетона
            showSellConfirm(container, config.label, count, getTokenSellPrice(config.id), () => {
              sellAllTokens(config.id)
              refreshInventory(container)
            })
          },
        },
      )
      tokensGrid.appendChild(card)
    }
  }

  tokensSection.appendChild(tokensGrid)
  if (isSectionVisible('tokens')) body.appendChild(tokensSection)
}

/**
 * Использовать жетон из инвентаря:
 * списывает жетон, закрывает инвентарь и запускает эффект
 * (ускорение склада или серию лутбоксов).
 */
function useTokenFromInventory(tokenId: TokenId, container: HTMLElement): void {
  const config = TOKENS.find((t) => t.id === tokenId)
  if (!config) return

  // Жетон повышения — открываем выбор сотрудника, инвентарь не закрываем
  if (config.kind === 'levelUp') {
    openStaffTokenPicker(container, config.id, {
      onApplied: () => refreshInventory(container),
    })
    return
  }

  const consumed = consumeToken(tokenId)
  if (!consumed) return

  // По ТЗ окно инвентаря исчезает в обоих случаях — и для буста, и для лутбоксов
  inventoryCloseCallback?.()

  applyTokenEffect(consumed.id, {
    onLootboxOpen: (count) => openLootBoxSequence(container, count),
  })
}
