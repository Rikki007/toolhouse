import type { PersonnelSlot } from '../types/shifts.ts'
import type { Staff, ShiftStaff, Rigging } from '../types/equipment.ts'
import { getShiftPersonnel, removeStaffFromShift, setStaffEquipmentSlot, setStaffTechniqueSlot } from '../state/shiftsStore.ts'
import { getStaffById, getRiggingById, getEquipmentById } from '../utils/itemLookup.ts'
import { getRiggingImage, getEquipmentImage } from '../utils/assets.ts'
import { pickerImages, richDriversImages, mastersImages, tierImages, masterLevelImages } from '../assets/assetLoader.ts'
import { getState } from '../state/state.ts'
import { createModal } from '../utils/modalFactory.ts'
import { getStaffTierProgress, getNextUpgrade, getStaffTierImageKey, getStaffTierName, getTierNameByNumber } from './staffUpgrades.ts'
import { playSound } from '../state/audioManager.ts'
import { createTierBookmark, createStaffUpgradeButton, createTokenUpgradeButton } from '../components/staffUpgradeButton.ts'
import { createMasterUpgradeButton, getMasterTitle, getMasterLevelImageKey } from '../components/masterUpgradeButton.ts'
import { shiftMasters } from '../data/staff.ts'
import { getMasterUpgradeLevel, getMasterUpgradeCost } from '../state/masterUpgradeStore.ts'
import { MASTER_UPGRADE_LEVELS } from '../data/masterUpgrades.ts'
import { MAX_TIER_LEVEL } from '../data/staffUpgrades.ts'
import { formatMoney } from './format.ts'
import { createCreditIcon } from './creditIcon.ts'
import { getUnlockLevel } from './unlocks.ts'
import { getMaxSlotsForShift } from '../data/shiftSlots.ts'
import { calculateStaffKpi, formatPassiveIncome, getTechniqueMultiplier } from './passiveIncome.ts'

/**
 * Создаёт массив слотов заданного количества.
 */
function createSlotsArray(base: number, role: 'forklift' | 'picker'): PersonnelSlot[] {
  const label = role === 'forklift' ? 'Водитель ричтрака' : 'Сборщик'
  return Array.from({ length: base }, (_, i) => ({
    id: `${role === 'forklift' ? 'forklift' : 'picker'}-${i + 1}`,
    role,
    label: `${label} ${i + 1}`,
  }))
}

/**
 * Текущие слоты водителя ричтраков (зависят от смены и уровня игрока).
 * В средней смене количество фиксировано и не растёт с уровнем.
 */
export function getForkliftSlots(shiftId: number): PersonnelSlot[] {
  const state = getState()
  const playerLevel = getUnlockLevel(state.xpMoney, state.endingsSeen)
  return createSlotsArray(getMaxSlotsForShift(playerLevel, 'forklift', shiftId), 'forklift')
}

/**
 * Текущие слоты сборщиков (зависят от смены и уровня игрока).
 * В средней смене количество фиксировано и не растёт с уровнем.
 */
export function getAssemblerSlots(shiftId: number): PersonnelSlot[] {
  const state = getState()
  const playerLevel = getUnlockLevel(state.xpMoney, state.endingsSeen)
  return createSlotsArray(getMaxSlotsForShift(playerLevel, 'picker', shiftId), 'picker')
}

/**
 * Карточка доходности сотрудника: сколько монет он приносит смене в секунду.
 * Значение — KPI сотрудника (скорость × снаряжение × техника), тот же показатель,
 * который сравнивается при выборе снаряжения.
 */
function createStaffIncomeBlock(shiftStaff: ShiftStaff): HTMLElement {
  const state = getState()
  const income = calculateStaffKpi(shiftStaff, state.staffUpgrades, state.staffDebuffs)

  const block = document.createElement('div')
  block.className = 'staff-detail-income'

  const label = document.createElement('span')
  label.className = 'staff-detail-income-label'
  label.textContent = 'Доход'
  block.appendChild(label)

  const value = document.createElement('span')
  value.className = 'staff-detail-income-value'
  value.textContent = `${formatPassiveIncome(income)}/сек`
  block.appendChild(value)

  return block
}

/**
  * Рендерит модальное окно с деталями сотрудника и слотами снаряжения.
  */
/**
 * Рендерит модальное окно с деталями сотрудника и слотами снаряжения.
 */
function renderStaffDetailModal(
  container: HTMLElement,
  staffInfo: Staff,
  shiftStaff: ShiftStaff,
  shiftId: number,
  role: 'forklift' | 'picker',
  slotIndex: number,
  onClose: () => void
): HTMLElement {
  const modal = document.createElement('div')
  modal.className = 'staff-detail-modal'

  // Заголовок — только кнопка закрытия
  const header = document.createElement('div')
  header.className = 'staff-detail-modal-header'

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'modal-close-btn staff-detail-modal-close'
  closeBtn.textContent = '×'
  closeBtn.addEventListener('click', () => {
    playSound('click')
    onClose()
  })
  header.appendChild(closeBtn)

  modal.appendChild(header)

  const body = document.createElement('div')
  body.className = 'staff-detail-modal-body'

  // Закладка тира
  const bookmark = createTierBookmark(staffInfo)
  if (bookmark) body.appendChild(bookmark)

  // Аватар
  const avatarKey = staffInfo.avatar
  const imageSrc = avatarKey ? (pickerImages[avatarKey] || richDriversImages[avatarKey]) : ''
  if (imageSrc) {
    const image = document.createElement('img')
    image.className = 'staff-detail-avatar'
    image.src = imageSrc
    image.alt = staffInfo.name
    image.onerror = () => {
      image.style.display = 'none'
      const placeholder = document.createElement('div')
      placeholder.className = 'staff-detail-avatar-placeholder'
      placeholder.textContent = '👤'
      body.appendChild(placeholder)
    }
    body.appendChild(image)
  } else {
    const placeholder = document.createElement('div')
    placeholder.className = 'staff-detail-avatar-placeholder'
    placeholder.textContent = '👤'
    body.appendChild(placeholder)
  }

  // Имя
  const nameEl = document.createElement('div')
  nameEl.className = 'staff-detail-name'
  nameEl.textContent = staffInfo.name
  body.appendChild(nameEl)

  // Скорость (звёзды = уровень внутри тира)
  const speedEl = document.createElement('div')
  speedEl.className = 'staff-detail-speed'
  const progress = getStaffTierProgress(staffInfo, getState().staffUpgrades)
  const starsCount = Math.max(0, Math.min(10, progress.level))
  speedEl.textContent = '⭐'.repeat(starsCount) + '☆'.repeat(10 - starsCount)
  body.appendChild(speedEl)

  const upgradeBtn = createStaffUpgradeButton(staffInfo, () => {
    // Обновляем модалку деталей и карточку в сетке на месте — без пересоздания окон
    updateStaffDetailUI(modal, staffInfo.id, shiftStaff)
    updatePersonnelCardSpeed(staffInfo.id)
  })
  if (upgradeBtn) body.appendChild(upgradeBtn)

  // Жетон повышения — повышает скорость без денег
  const tokenBtn = createTokenUpgradeButton(staffInfo, () => {
    updateStaffDetailUI(modal, staffInfo.id, shiftStaff)
    updatePersonnelCardSpeed(staffInfo.id)
  })
  if (tokenBtn) body.appendChild(tokenBtn)

  // Доходность сотрудника — сразу под кнопками прокачки
  body.appendChild(createStaffIncomeBlock(shiftStaff))

  // Три слота снаряжения в ряд
  const equipmentGrid = document.createElement('div')
  equipmentGrid.className = 'staff-detail-equipment-grid'

  const equipmentSlots: Array<{ key: 'headdress' | 'uniform' | 'tool'; label: string }> = [
    { key: 'headdress', label: 'Каска' },
    { key: 'uniform', label: 'Униформа' },
    { key: 'tool', label: 'Терминал' },
  ]

  for (const eqSlot of equipmentSlots) {
    const slot = document.createElement('div')
    slot.className = 'staff-detail-equipment-slot'

    const riggingId = shiftStaff.slots[eqSlot.key]
    if (riggingId) {
      const rigging = getRiggingById(riggingId)
      if (rigging) {
        // Рендерим картинку вместо текста
        const img = document.createElement('img')
        img.className = 'staff-detail-equipment-slot-image'
        img.src = getRiggingImage(rigging.image)
        img.alt = rigging.name
        img.onerror = () => { img.style.display = 'none' }
        slot.appendChild(img)
        slot.classList.add('staff-detail-equipment-slot-filled')
      } else {
        slot.textContent = eqSlot.label
      }
    } else {
      slot.textContent = eqSlot.label
    }

    // Сохраняем текущий ID в dataset
    slot.dataset.riggingId = riggingId ?? ''

    // Клик по слоту — открыть список снаряжения
    slot.addEventListener('click', () => {
      playSound('click')
      openEquipmentSelectorModal(
        container,
        eqSlot.key,
        riggingId,
        shiftId,
        role,
        slotIndex,
        // Функция ререндера модалки сотрудника
        () => rerenderStaffDetail(container, staffInfo.id, shiftId, role, slotIndex, onClose)
      )
    })

    equipmentGrid.appendChild(slot)
  }

  body.appendChild(equipmentGrid)

  // ===== СЕКЦИЯ ТЕХНИКИ =====
  const techniqueSlot = document.createElement('div')
  techniqueSlot.className = 'staff-detail-equipment-slot staff-detail-equipment-slot-technique'

  const techniqueId = shiftStaff.slots.technique
  if (techniqueId) {
    const equip = getEquipmentById(techniqueId)
    if (equip) {
      const img = document.createElement('img')
      img.className = 'staff-detail-equipment-slot-image'
      img.src = getEquipmentImage(equip.image)
      img.alt = equip.name
      img.onerror = () => { img.style.display = 'none' }
      techniqueSlot.appendChild(img)
      techniqueSlot.classList.add('staff-detail-equipment-slot-filled')
    } else {
      techniqueSlot.textContent = 'Техника'
    }
  } else {
    techniqueSlot.textContent = 'Техника'
  }

  techniqueSlot.dataset.riggingId = techniqueId ?? ''

  techniqueSlot.addEventListener('click', () => {
    playSound('click')
    openTechniqueSelectorModal(
      container,
      techniqueId,
      shiftId,
      role,
      slotIndex,
      () => rerenderStaffDetail(container, staffInfo.id, shiftId, role, slotIndex, onClose)
    )
  })

  body.appendChild(techniqueSlot)
  modal.appendChild(body)
  return modal
}

/** Перерендерить модалку сотрудника с новыми данными из стейта */
function rerenderStaffDetail(
  container: HTMLElement,
  staffId: string,
  shiftId: number,
  role: 'forklift' | 'picker',
  slotIndex: number,
  onClose: () => void
): void {
  const overlay = container.querySelector('.staff-detail-overlay') as HTMLElement | null
  if (!overlay) return

  const newStaffInfo = getStaffById(staffId)
  if (!newStaffInfo) return

  const personnel = getShiftPersonnel(shiftId)
  const currentStaff = role === 'forklift'
    ? personnel.reachTruckDrivers[slotIndex]
    : personnel.pickers[slotIndex]
  const newShiftStaff: ShiftStaff = typeof currentStaff === 'string'
    ? { id: currentStaff, slots: { headdress: null, uniform: null, tool: null, technique: null } }
    : currentStaff

  // Обновляем иконки снаряжения на карточке в сетке смены
  updatePersonnelCardEquipment(staffId, newShiftStaff)

  // Создаем новую модалку
  const newModal = renderStaffDetailModal(container, newStaffInfo, newShiftStaff, shiftId, role, slotIndex, onClose)
  // Заменяем содержимое оверлея (модалку) на новую
  const oldModal = overlay.querySelector('.staff-detail-modal')
  if (oldModal) {
    oldModal.replaceWith(newModal)
  } else {
    overlay.appendChild(newModal)
  }
}

/** Товар в селекторе вместе с количеством его копий в инвентаре */
interface GroupedSelectorItem<T> {
  item: T
  count: number
}

/**
 * Схлопывает одинаковые товары (по id) в одну позицию и считает копии.
 * Порядок — по первому появлению в инвентаре.
 */
function groupSelectorItems<T extends { id: string }>(items: T[]): GroupedSelectorItem<T>[] {
  const groups = new Map<string, GroupedSelectorItem<T>>()
  for (const item of items) {
    const existing = groups.get(item.id)
    if (existing) {
      existing.count += 1
    } else {
      groups.set(item.id, { item, count: 1 })
    }
  }
  return [...groups.values()]
}

/** Бейдж «×N» в правом верхнем углу позиции селектора */
function createSelectorCountBadge(count: number): HTMLElement {
  const badge = document.createElement('span')
  badge.className = 'equipment-selector-item-count'
  badge.textContent = `×${count}`
  return badge
}

/**
 * Насколько изменится производительность сотрудника (KPI), если надеть предмет, %.
 * Сравниваем KPI с текущими слотами и KPI после замены одного слота,
 * поэтому учитываются и легендарный комплект, и остальное снаряжение.
 * null — сотрудник не найден или его KPI нулевой.
 */
function getEquipmentKpiDeltaPercent(
  shiftStaff: ShiftStaff | null,
  equipmentSlot: 'headdress' | 'uniform' | 'tool',
  riggingId: string,
): number | null {
  if (!shiftStaff) return null

  const state = getState()
  const upgrades = state.staffUpgrades
  const debuffs = state.staffDebuffs
  const baseKpi = calculateStaffKpi(shiftStaff, upgrades, debuffs)
  if (baseKpi <= 0) return null

  const nextStaff: ShiftStaff = {
    ...shiftStaff,
    slots: { ...shiftStaff.slots, [equipmentSlot]: riggingId },
  }
  const nextKpi = calculateStaffKpi(nextStaff, upgrades, debuffs)

  return ((nextKpi - baseKpi) / baseKpi) * 100
}

/** Блок изменения производительности: ↑ зелёный, ↓ красный, 0 белый */
function createKpiChangeBlock(
  deltaPercent: number,
  title = 'Изменение производительности сотрудника',
): HTMLElement {
  const percent = Math.round(deltaPercent)

  const block = document.createElement('span')
  block.className = 'equipment-selector-item-kpi'
  block.title = title

  if (percent > 0) {
    block.classList.add('equipment-selector-item-kpi-up')
    block.textContent = `↑ ${percent}`
  } else if (percent < 0) {
    block.classList.add('equipment-selector-item-kpi-down')
    block.textContent = `↓ ${Math.abs(percent)}`
  } else {
    block.classList.add('equipment-selector-item-kpi-zero')
    block.textContent = '0'
  }

  return block
}

/**
 * Насколько изменится доход сотрудника, если надеть технику, %.
 * Техника — множитель к KPI, поэтому сравниваем KPI с текущей техникой
 * и KPI с выбранной.
 * null — сотрудник не найден или его доход нулевой.
 */
function getTechniqueDeltaPercent(
  shiftStaff: ShiftStaff | null,
  techniqueId: string,
): number | null {
  if (!shiftStaff) return null

  const state = getState()
  const upgrades = state.staffUpgrades
  const baseIncome = calculateStaffKpi(shiftStaff, upgrades, state.staffDebuffs)
  if (baseIncome <= 0) return null

  const currentMultiplier = getTechniqueMultiplier(shiftStaff.slots.technique)
  const nextMultiplier = getTechniqueMultiplier(techniqueId)
  const nextIncome = (baseIncome / currentMultiplier) * nextMultiplier
  return ((nextIncome - baseIncome) / baseIncome) * 100
}

/** Сотрудник в указанном слоте смены (в старом формате — без надетого снаряжения) */
function getShiftStaffAt(shiftId: number, role: 'forklift' | 'picker', slotIndex: number): ShiftStaff | null {
  const personnel = getShiftPersonnel(shiftId)
  const current = role === 'forklift'
    ? personnel.reachTruckDrivers[slotIndex]
    : personnel.pickers[slotIndex]

  if (!current) return null
  if (typeof current === 'string') {
    return { id: current, slots: { headdress: null, uniform: null, tool: null, technique: null } }
  }
  return current
}

/** Открыть модальное окно выбора снаряжения */
function openEquipmentSelectorModal(
  container: HTMLElement,
  equipmentSlot: 'headdress' | 'uniform' | 'tool',
  currentRiggingId: string | null,
  shiftId: number,
  role: 'forklift' | 'picker',
  slotIndex: number,
  onRerender: () => void  // функция ререндера модалки сотрудника
): void {
  const state = getState()
  const slotLabels: Record<string, string> = {
    headdress: 'Каска',
    uniform: 'Униформа',
    tool: 'Терминал',
  }

  // Звук зависит от типа слота: каска / униформа / терминал
  const slotSound: Record<'headdress' | 'uniform' | 'tool', string> = {
    headdress: 'helmet',
    uniform: 'closes',
    tool: 'terminal',
  }
  const equipSound = slotSound[equipmentSlot]

  // Получаем ID снаряжения из инвентаря
  const inventoryRiggingIds = state.inventory.rigging
  // Фильтруем по типу
  const availableRigging: Rigging[] = []
  for (const id of inventoryRiggingIds) {
    const rigging = getRiggingById(id)
    if (rigging && rigging.type === equipmentSlot) {
      availableRigging.push(rigging)
    }
  }

  createModal(container, {
    overlayClass: 'equipment-selector-overlay',
    renderContent: (onCloseModal) => {
      const modal = document.createElement('div')
      modal.className = 'equipment-selector-modal'

      // Заголовок
      const header = document.createElement('div')
      header.className = 'equipment-selector-modal-header'

      const title = document.createElement('h3')
      title.className = 'equipment-selector-modal-title'
      title.textContent = `Выбор: ${slotLabels[equipmentSlot]}`
      header.appendChild(title)

      const closeBtn = document.createElement('button')
      closeBtn.type = 'button'
      closeBtn.className = 'modal-close-btn equipment-selector-modal-close'
      closeBtn.textContent = '×'
      closeBtn.addEventListener('click', () => {
        playSound('click')
        onCloseModal()
      })
      header.appendChild(closeBtn)

      modal.appendChild(header)

      const body = document.createElement('div')
      body.className = 'equipment-selector-modal-body'

      // Кнопка "Снять" (если что-то надето)
      if (currentRiggingId) {
        const removeBtn = document.createElement('button')
        removeBtn.type = 'button'
        removeBtn.className = 'equipment-selector-remove-btn'
        removeBtn.textContent = 'Снять'
        removeBtn.addEventListener('click', () => {
          playSound(equipSound)
          setStaffEquipmentSlot(shiftId, role, slotIndex, equipmentSlot, null)
          onCloseModal()
          onRerender()  // ререндерим модалку сотрудника после снятия
        })
        body.appendChild(removeBtn)
      }

      // Список снаряжения
      if (availableRigging.length === 0) {
        const empty = document.createElement('div')
        empty.className = 'equipment-selector-empty'
        empty.textContent = 'Нет доступного снаряжения'
        body.appendChild(empty)
      } else {
        // Сотрудник нужен для оценки изменения производительности у каждой вещи
        const shiftStaff = getShiftStaffAt(shiftId, role, slotIndex)

        for (const { item: rigging, count } of groupSelectorItems(availableRigging)) {
          const item = document.createElement('div')
          item.className = 'equipment-selector-item'
          if (rigging.id === currentRiggingId) {
            item.classList.add('equipment-selector-item-selected')
          }

          // Иконка
          const img = document.createElement('img')
          img.className = 'equipment-selector-item-image'
          img.src = getRiggingImage(rigging.image)
          img.alt = rigging.name
          img.onerror = () => { img.style.display = 'none' }
          item.appendChild(img)

          // Название
          const nameEl = document.createElement('div')
          nameEl.className = 'equipment-selector-item-name'
          nameEl.textContent = rigging.name
          item.appendChild(nameEl)

          // Количество копий: одинаковые товары схлопнуты в одну позицию
          if (count > 1) item.appendChild(createSelectorCountBadge(count))

          // Изменение производительности сотрудника при надевании
          const deltaPercent = getEquipmentKpiDeltaPercent(shiftStaff, equipmentSlot, rigging.id)
          if (deltaPercent !== null) item.appendChild(createKpiChangeBlock(deltaPercent))

          item.addEventListener('click', () => {
            playSound(equipSound)
            setStaffEquipmentSlot(shiftId, role, slotIndex, equipmentSlot, rigging.id)
            onCloseModal()
            onRerender()  // ререндерим модалку сотрудника после выбора
          })

          body.appendChild(item)
        }
      }

      modal.appendChild(body)
      return modal
    },
  })
}

/** Открыть модальное окно выбора техники */
function openTechniqueSelectorModal(
  container: HTMLElement,
  currentTechniqueId: string | null,
  shiftId: number,
  role: 'forklift' | 'picker',
  slotIndex: number,
  onRerender: () => void
): void {
  const state = getState()

  // Получаем технику из inventory по роли
  const techIds = role === 'picker'
    ? state.inventory.equipment.orderPickers
    : state.inventory.equipment.reachTrucks

  const availableTechnique = techIds
    .map(id => getEquipmentById(id))
    .filter((item): item is NonNullable<typeof item> => item !== undefined)

  createModal(container, {
    overlayClass: 'equipment-selector-overlay',
    renderContent: (onCloseModal) => {
      const modal = document.createElement('div')
      modal.className = 'equipment-selector-modal'

      // Заголовок
      const header = document.createElement('div')
      header.className = 'equipment-selector-modal-header'

      const title = document.createElement('h3')
      title.className = 'equipment-selector-modal-title'
      title.textContent = role === 'picker' ? 'Ордерпикеры' : 'Погрузчики и ричтраки'
      header.appendChild(title)

      const closeBtn = document.createElement('button')
      closeBtn.type = 'button'
      closeBtn.className = 'modal-close-btn equipment-selector-modal-close'
      closeBtn.textContent = '×'
      closeBtn.addEventListener('click', () => {
        playSound('click')
        onCloseModal()
      })
      header.appendChild(closeBtn)

      modal.appendChild(header)

      const body = document.createElement('div')
      body.className = 'equipment-selector-modal-body'

      // Кнопка "Снять" (если техника надета)
      if (currentTechniqueId) {
        const removeBtn = document.createElement('button')
        removeBtn.type = 'button'
        removeBtn.className = 'equipment-selector-remove-btn'
        removeBtn.textContent = 'Снять технику'
        removeBtn.addEventListener('click', () => {
          playSound('forklift')
          setStaffTechniqueSlot(shiftId, role, slotIndex, null)
          onCloseModal()
          onRerender()
        })
        body.appendChild(removeBtn)
      }

      // Список техники
      if (availableTechnique.length === 0) {
        const empty = document.createElement('div')
        empty.className = 'equipment-selector-empty'
        empty.textContent = 'Нет доступной техники'
        body.appendChild(empty)
      } else {
        // Сотрудник нужен для оценки изменения дохода у каждой единицы техники
        const shiftStaff = getShiftStaffAt(shiftId, role, slotIndex)

        for (const { item: equip, count } of groupSelectorItems(availableTechnique)) {
          const item = document.createElement('div')
          item.className = 'equipment-selector-item'
          if (equip.id === currentTechniqueId) {
            item.classList.add('equipment-selector-item-selected')
          }

          const img = document.createElement('img')
          img.className = 'equipment-selector-item-image'
          img.src = getEquipmentImage(equip.image)
          img.alt = equip.name
          img.onerror = () => { img.style.display = 'none' }
          item.appendChild(img)

          const nameEl = document.createElement('div')
          nameEl.className = 'equipment-selector-item-name'
          nameEl.textContent = equip.name
          item.appendChild(nameEl)

          // Количество копий: одинаковые товары схлопнуты в одну позицию
          if (count > 1) item.appendChild(createSelectorCountBadge(count))

          // Изменение дохода сотрудника при закреплении техники
          const deltaPercent = getTechniqueDeltaPercent(shiftStaff, equip.id)
          if (deltaPercent !== null) {
            item.appendChild(createKpiChangeBlock(deltaPercent, 'Изменение дохода сотрудника'))
          }

          item.addEventListener('click', () => {
            playSound('forklift')
            setStaffTechniqueSlot(shiftId, role, slotIndex, equip.id)
            onCloseModal()
            onRerender()
          })

          body.appendChild(item)
        }
      }

      modal.appendChild(body)
      return modal
    },
  })
}

 /** Порядок иконок надетого снаряжения в карточке сотрудника */
const STAFF_EQUIPMENT_SLOTS = ['headdress', 'uniform', 'tool', 'technique'] as const
type StaffEquipmentSlotKey = (typeof STAFF_EQUIPMENT_SLOTS)[number]

/** Приводит сотрудника из смены к объекту со слотами (старый формат — только ID) */
function normalizeShiftStaff(staff: ShiftStaff | string): ShiftStaff {
  if (typeof staff === 'string') {
    return { id: staff, slots: { headdress: null, uniform: null, tool: null, technique: null } }
  }
  return staff
}

/** Надетый в слот предмет: картинка и название (null — слот пуст) */
function getStaffEquipmentItem(
  staff: ShiftStaff,
  slotKey: StaffEquipmentSlotKey,
): { src: string; name: string } | null {
  const itemId = staff.slots[slotKey]
  if (!itemId) return null

  if (slotKey === 'technique') {
    const equipment = getEquipmentById(itemId)
    if (!equipment) return null
    return { src: getEquipmentImage(equipment.image), name: equipment.name }
  }

  const rigging = getRiggingById(itemId)
  if (!rigging) return null
  return { src: getRiggingImage(rigging.image), name: rigging.name }
}

/**
 * Ряд иконок надетого снаряжения: каска, униформа, терминал, техника.
 * Пустые слоты остаются видимыми пунктирными рамками.
 */
function createStaffEquipmentRow(staff: ShiftStaff): HTMLElement {
  const row = document.createElement('div')
  row.className = 'shifts-personnel-card-equipment'

  for (const slotKey of STAFF_EQUIPMENT_SLOTS) {
    const slot = document.createElement('div')
    slot.className = 'shifts-personnel-card-equipment-slot'

    const item = getStaffEquipmentItem(staff, slotKey)
    if (item) {
      const image = document.createElement('img')
      image.className = 'shifts-personnel-card-equipment-image'
      image.src = item.src
      image.alt = item.name
      image.title = item.name
      image.draggable = false
      image.onerror = () => { image.style.display = 'none' }
      slot.appendChild(image)
      slot.classList.add('shifts-personnel-card-equipment-slot-filled')
    }

    row.appendChild(slot)
  }

  return row
}

 /**
   * Создаёт карточку сотрудника (похожую на shop-card).
   */
  function createStaffCard(
    staffId: string,
    shiftStaff: ShiftStaff | string,
    shiftId: number,
    role: 'forklift' | 'picker',
    slotIndex: number
  ): HTMLElement {
    const staff = getStaffById(staffId)
    if (!staff) {
      return document.createElement('div')
    }

    const card = document.createElement('div')
    card.className = 'shifts-personnel-card'
    card.dataset.staffId = staffId

    // Закладка тира
    const tierKey = getStaffTierImageKey(staff, getState().staffUpgrades)
    const tierSrc = tierImages[tierKey]
    if (tierSrc) {
      const bookmark = document.createElement('img')
      bookmark.className = 'staff-tier-bookmark'
      bookmark.src = tierSrc
      bookmark.alt = getStaffTierName(staff)
      bookmark.draggable = false
      card.appendChild(bookmark)
    }

   // Аватар
   const avatarKey = staff.avatar
   const imageSrc = avatarKey ? (pickerImages[avatarKey] || richDriversImages[avatarKey]) : ''
   if (imageSrc) {
     const image = document.createElement('img')
     image.className = 'shifts-personnel-card-image'
     image.src = imageSrc
     image.alt = staff.name
     image.onerror = () => {
       image.style.display = 'none'
       const placeholder = document.createElement('div')
       placeholder.className = 'shifts-personnel-card-avatar'
       placeholder.textContent = '👤'
       card.appendChild(placeholder)
     }
     card.appendChild(image)
   } else {
     const placeholder = document.createElement('div')
     placeholder.className = 'shifts-personnel-card-avatar'
     placeholder.textContent = '👤'
     card.appendChild(placeholder)
   }

   // Имя
   const nameEl = document.createElement('div')
   nameEl.className = 'shifts-personnel-card-name'
   nameEl.textContent = staff.name
   card.appendChild(nameEl)

   // Скорость (уровень внутри тира)
   const speedEl = document.createElement('div')
   speedEl.className = 'shifts-personnel-card-speed'
   const progress = getStaffTierProgress(staff, getState().staffUpgrades)
   const starsCount = Math.max(0, Math.min(10, progress.level))
   speedEl.textContent = '⭐'.repeat(starsCount) + '☆'.repeat(10 - starsCount)
   card.appendChild(speedEl)

   // Надетое снаряжение: каска, униформа, терминал, техника
   card.appendChild(createStaffEquipmentRow(normalizeShiftStaff(shiftStaff)))

     // Клик по карточке — открыть модалку с деталями
     card.addEventListener('click', () => {
      playSound('click')
      const container = document.querySelector('.game-screen') as HTMLElement | null
      if (!container) return

      const staffInfo = getStaffById(staffId)
      if (!staffInfo) return

      // Берём актуальные данные из стейта при каждом открытии
      const personnel = getShiftPersonnel(shiftId)
      const currentStaff = role === 'forklift'
        ? personnel.reachTruckDrivers[slotIndex]
        : personnel.pickers[slotIndex]
      const shiftStaff: ShiftStaff = typeof currentStaff === 'string'
        ? { id: currentStaff, slots: { headdress: null, uniform: null, tool: null, technique: null } }
        : currentStaff

      createModal(container, {
        overlayClass: 'staff-detail-overlay',
        renderContent: (onClose) => renderStaffDetailModal(container, staffInfo, shiftStaff, shiftId, role, slotIndex, onClose),
      })
    })

  // Кнопка "Снять"
  const removeBtn = document.createElement('button')
  removeBtn.type = 'button'
  removeBtn.className = 'modal-close-btn shifts-personnel-card-remove'
  removeBtn.textContent = '×'
  removeBtn.title = 'Снять со смены'
  removeBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    playSound('click')
    removeStaffFromShift(shiftId, role, slotIndex)
    // Перерендерим всю секцию
    const grid = card.closest('.shifts-personnel-grid')
    if (grid) {
      grid.innerHTML = ''
      const slots = role === 'forklift' ? getForkliftSlots(shiftId) : getAssemblerSlots(shiftId)
      for (let i = 0; i < slots.length; i++) {
        grid.appendChild(createPersonnelCard(slots[i], shiftId, i))
      }
    }
  })
  card.appendChild(removeBtn)

  return card
}

/**
 * Создаёт пустую карточку-слот.
 */
function createEmptySlotCard(
  slot: PersonnelSlot,
  _shiftId: number
): HTMLElement {
  const card = document.createElement('div')
  card.className = 'shifts-personnel-card'
  card.dataset.slotId = slot.id
  card.style.opacity = '0.6'

  const status = document.createElement('div')
  status.className = 'shifts-personnel-card-status'
  status.textContent = 'Свободно'
  card.appendChild(status)

  return card
}

/**
 * Рендерит карточку персонала с учётом назначенного сотрудника.
 */
export function createPersonnelCard(
  slot: PersonnelSlot,
  shiftId: number,
  slotIndex: number
): HTMLElement {
  const personnel = getShiftPersonnel(shiftId)
  const assignedStaff = slot.role === 'forklift'
    ? personnel.reachTruckDrivers[slotIndex]
    : personnel.pickers[slotIndex]

  if (assignedStaff) {
    // Если сотрудник назначен — рендерим карточку сотрудника
    const staffId = typeof assignedStaff === 'string' ? assignedStaff : assignedStaff.id
    return createStaffCard(staffId, assignedStaff, shiftId, slot.role, slotIndex)
  } else {
    // Если слот пустой — рендерим пустую карточку-слот
    return createEmptySlotCard(slot, shiftId)
  }
}

/**
 * Создаёт карточку мастера смены.
 * Обновление блока после прокачки выполняет подписка на стейт в shiftsModal.
 * @param masterId ID мастера
 * @param shiftCost Стоимость смены (для расчёта цены прокачки)
 */
export function createMasterCard(masterId: string, shiftCost: number): HTMLElement {
  const card = document.createElement('div')
  card.className = 'shifts-master-card'

  // Находим данные мастера
  const masterData = shiftMasters.find(m => m.id === masterId)

  // Аватар — ищем по masterId
  const avatarImg = mastersImages[masterId]

  if (avatarImg) {
    const image = document.createElement('img')
    image.className = 'shifts-master-card-image'
    image.src = avatarImg
    image.alt = masterData?.name ?? 'Мастер'
    image.onerror = () => {
      image.style.display = 'none'
      const placeholder = document.createElement('div')
      placeholder.className = 'shifts-master-card-avatar'
      placeholder.textContent = '👷'
      card.appendChild(placeholder)
    }
    card.appendChild(image)
  } else {
    const placeholder = document.createElement('div')
    placeholder.className = 'shifts-master-card-avatar'
    placeholder.textContent = '👷'
    card.appendChild(placeholder)
  }

  // Иконка уровня мастера (левый верхний угол)
  const levelKey = getMasterLevelImageKey(masterId)
  const levelImgSrc = masterLevelImages[levelKey]
  if (levelImgSrc) {
    const levelImg = document.createElement('img')
    levelImg.className = 'shifts-master-card-level'
    levelImg.src = levelImgSrc
    levelImg.alt = 'Уровень мастера'
    levelImg.draggable = false
    card.appendChild(levelImg)
  }

  // Имя и должность
  if (masterData) {
    const info = document.createElement('div')
    info.className = 'shifts-master-card-info'

    const nameEl = document.createElement('div')
    nameEl.className = 'shifts-master-card-name'
    nameEl.textContent = masterData.name
    info.appendChild(nameEl)

    // Звание мастера
    const titleEl = document.createElement('div')
    titleEl.className = 'shifts-master-card-title'
    titleEl.textContent = getMasterTitle(masterId)
    info.appendChild(titleEl)

    card.appendChild(info)
  }

  // Кнопка прокачки: блок перерисует подписка на стейт в shiftsModal
  card.appendChild(createMasterUpgradeButton(masterId, shiftCost, () => updateMasterCardUI(card, masterId, shiftCost)))

  return card
}

/**
 * Обновляет карточку мастера на месте после прокачки:
 * иконку уровня, звание и кнопку. Не пересоздаёт DOM-элементы,
 * поэтому скролл окна смены не сбрасывается.
 */
export function updateMasterCardUI(card: HTMLElement, masterId: string, shiftCost: number): void {
  const level = getMasterUpgradeLevel(masterId)
  const levelData = MASTER_UPGRADE_LEVELS[level]

  // Иконка уровня
  const levelImg = card.querySelector('.shifts-master-card-level') as HTMLImageElement | null
  const levelImgSrc = masterLevelImages[levelData?.imageKey ?? 'first']
  if (levelImg && levelImgSrc) levelImg.src = levelImgSrc

  // Звание
  const titleEl = card.querySelector('.shifts-master-card-title') as HTMLElement | null
  if (titleEl) titleEl.textContent = levelData?.name ?? 'Новичок'

  // Кнопка прокачки: текст, стоимость, доступность, состояние «МАКС»
  const btn = card.querySelector('.master-upgrade-btn') as HTMLButtonElement | null
  if (!btn) return

  const maxedOut = level >= MASTER_UPGRADE_LEVELS.length - 1
  if (maxedOut) {
    btn.classList.add('maxed')
    btn.disabled = true
    btn.title = ''
    btn.textContent = 'Максимальный уровень'
    return
  }

  btn.classList.remove('maxed')
  const cost = getMasterUpgradeCost(masterId, shiftCost) ?? 0
  const nextLevel = MASTER_UPGRADE_LEVELS[level + 1]
  btn.innerHTML = ''
  btn.append(
    `Прокачать: ${levelData?.name ?? ''} → ${nextLevel?.name ?? ''} · ${formatMoney(cost)}`,
    createCreditIcon(),
  )

  if (getState().money < cost) {
    btn.disabled = true
    btn.title = 'Недостаточно средств'
  } else {
    btn.disabled = false
    btn.title = ''
  }
}

/**
 * Обновляет звёзды скорости на карточке сотрудника в сетке смены.
 * Вызывается после прокачки из модалки деталей, чтобы карточка осталась на месте.
 */
export function updatePersonnelCardSpeed(staffId: string): void {
  const staff = getStaffById(staffId)
  if (!staff) return

  const cards = document.querySelectorAll<HTMLElement>(`.shifts-personnel-card[data-staff-id="${staffId}"]`)
  const progress = getStaffTierProgress(staff, getState().staffUpgrades)
  const stars = '⭐'.repeat(Math.min(10, progress.level)).padEnd(10, '☆')
  for (const card of cards) {
    const speedEl = card.querySelector('.shifts-personnel-card-speed') as HTMLElement | null
    if (speedEl) speedEl.textContent = stars
    // Обновляем закладку тира
    const bookmark = card.querySelector('.staff-tier-bookmark') as HTMLImageElement | null
    const tierKey = getStaffTierImageKey(staff, getState().staffUpgrades)
    if (bookmark && tierImages[tierKey]) bookmark.src = tierImages[tierKey]
  }
}

/**
 * Обновляет иконки надетого снаряжения на карточке сотрудника в сетке смены.
 * Вызывается после смены снаряжения в модалке деталей.
 */
export function updatePersonnelCardEquipment(staffId: string, shiftStaff: ShiftStaff): void {
  const cards = document.querySelectorAll<HTMLElement>(`.shifts-personnel-card[data-staff-id="${staffId}"]`)
  for (const card of cards) {
    const row = card.querySelector('.shifts-personnel-card-equipment')
    if (row) row.replaceWith(createStaffEquipmentRow(shiftStaff))
  }
}

/**
 * Обновляет модалку деталей сотрудника на месте после прокачки:
 * звёзды скорости, доходность и кнопку. Не пересоздаёт окно,
 * поэтому скролл модалки не сбрасывается.
 */
export function updateStaffDetailUI(
  modal: HTMLElement,
  staffId: string,
  shiftStaff: ShiftStaff,
): void {
  const staff = getStaffById(staffId)
  if (!staff) return

  const state = getState()
  const playerLevel = getUnlockLevel(state.xpMoney, state.endingsSeen)
  const progress = getStaffTierProgress(staff, state.staffUpgrades)

  // Звёзды скорости (уровень внутри тира)
  const speedEl = modal.querySelector('.staff-detail-speed') as HTMLElement | null
  if (speedEl) speedEl.textContent = '⭐'.repeat(Math.min(10, progress.level)) + '☆'.repeat(10 - Math.min(10, progress.level))

  // Доходность: KPI зависит от скорости, которая только что выросла
  const incomeEl = modal.querySelector('.staff-detail-income-value') as HTMLElement | null
  if (incomeEl) {
    const income = calculateStaffKpi(shiftStaff, state.staffUpgrades, state.staffDebuffs)
    incomeEl.textContent = `${formatPassiveIncome(income)}/сек`
  }

  // Обновляем закладку тира
  const bookmark = modal.querySelector('.staff-tier-bookmark') as HTMLImageElement | null
  const tierKey = getStaffTierImageKey(staff, state.staffUpgrades)
  if (bookmark && tierImages[tierKey]) bookmark.src = tierImages[tierKey]

  // Кнопка прокачки: при достижении потолка кнопка удаляется
  const btn = modal.querySelector('.staff-upgrade-btn') as HTMLButtonElement | null
  if (!btn) return

  const next = getNextUpgrade(staff, state.staffUpgrades, playerLevel)
  if (!next) {
    btn.remove()
    return
  }

  btn.innerHTML = ''
  if (progress.level >= MAX_TIER_LEVEL && next.nextTier !== progress.tier) {
    btn.append(`Открыть ${getTierNameByNumber(next.nextTier)} лигу · ${formatMoney(next.cost)}`, createCreditIcon())
  } else {
    btn.append(`Прокачать ${next.from}★ → ${next.to}★ · ${formatMoney(next.cost)}`, createCreditIcon())
  }

  if (state.money < next.cost) {
    btn.disabled = true
    btn.title = 'Недостаточно средств'
  } else {
    btn.disabled = false
    btn.title = ''
  }
}
