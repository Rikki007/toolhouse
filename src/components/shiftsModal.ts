import { getCurrentShiftConfig, buyShift, shiftConfigs } from '../state/shiftsStore.ts'
import { createModal } from '../utils/modalFactory.ts'
import { createPersonnelCard, createMasterCard, getForkliftSlots, getAssemblerSlots, updateMasterCardUI } from '../utils/personnel.ts'
import { createShiftIncomeChart } from './shiftIncomeChart.ts'
import { showFirstShiftIntro } from './firstShiftIntroModal.ts'
import { getState, subscribe } from '../state/state.ts'
import { isShiftFullyStaffed } from '../utils/passiveIncome.ts'
import { interfaceIconImages, coinFrames } from '../assets/assetLoader.ts'
import { playSound } from '../state/audioManager.ts'
import { formatMoney } from '../utils/format.ts'
import { getUnlockLevel } from '../utils/unlocks.ts'

/**
 * Рендерит кнопку «Смены» в тулбаре
 */
export function renderShiftsButton(onToggle: () => void): HTMLElement {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'shifts-toolbar-btn'
  
  // Иконка и количество активных смен
  const icon = document.createElement('span')
  icon.className = 'shifts-toolbar-icon'
  const iconImg = document.createElement('img')
  iconImg.src = interfaceIconImages['shifts']
  iconImg.alt = 'Смены'
  icon.appendChild(iconImg)
  
  btn.appendChild(icon)
  
  btn.addEventListener('click', onToggle)
  return btn
}

/**
 * Обновляет бейдж кнопки смен
 */
export function updateShiftsButton(btn: HTMLElement): void {
  const shift = getCurrentShiftConfig()
  const badge = btn.querySelector('.shifts-toolbar-badge')
  if (badge) {
    badge.textContent = String(shift.id)
  }
}

/**
 * Рендерит модальное окно управления сменами.
 * Возвращает элемент с cleanup-функцией для отписки от изменений стейта.
 */
export function renderShiftsModal(onClose: () => void, container?: HTMLElement): HTMLElement & { cleanup: () => void } {
  const modal = document.createElement('div')
  modal.className = 'shifts-modal'

  const modalHeader = document.createElement('div')
  modalHeader.className = 'shifts-modal-header'
  
  const title = document.createElement('h3')
  title.className = 'shifts-modal-title'
  title.textContent = 'Управление сменами'
  modalHeader.appendChild(title)
  
  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'modal-close-btn shifts-modal-close'
  closeBtn.textContent = '×'
  closeBtn.addEventListener('click', () => {
    playSound('click')
    onClose()
  })
  modalHeader.appendChild(closeBtn)
  
  modal.appendChild(modalHeader)

  const modalBody = document.createElement('div')
  modalBody.className = 'shifts-modal-body'
  modal.appendChild(modalBody)

  /** Текущий блок диаграммы дохода — обновляется при изменениях стейта */
  let incomeChart: (HTMLElement & { refresh: () => void }) | null = null

  /** Ссылки на подписи бонуса укомплектованности активных смен — обновляются на месте */
  let staffingBonusRefs: Array<{
    id: number
    key: keyof ReturnType<typeof getState>['shifts']
    footer: HTMLElement
    bonus: HTMLElement
  }> = []

  const shifts = [
    { id: 1, key: 'first' as const, label: '1-я смена' },
    { id: 2, key: 'second' as const, label: '2-я смена' },
    { id: 3, key: 'third' as const, label: '3-я смена' },
    { id: 4, key: 'fourth' as const, label: 'Средняя смена' },
  ]

  /**
   * Перерисовывает содержимое модалки по актуальному стейту.
   * Вызывается после покупки смены, чтобы окно осталось открытым,
   * а статус смены сразу стал «Активна».
   */
  const renderBody = (): void => {
    modalBody.replaceChildren()
    staffingBonusRefs = []

    // Аналитика дохода по купленным сменам (круговая диаграмма)
    const chart = createShiftIncomeChart()
    incomeChart = chart
    modalBody.appendChild(chart)

    const state = getState()

    for (const shiftInfo of shifts) {
      const shift = state.shifts[shiftInfo.key]
      const config = shiftConfigs.find(c => c.id === shiftInfo.id)
      const isActive = shift.isActive
      const isNext = !isActive && isPreviousShiftActive(shiftInfo.id)
      // Смена открывается для покупки только с определённого уровня игрока
      const levelOk = !config || getUnlockLevel(state.xpMoney, state.endingsSeen) >= config.requiredLevel

      const item = document.createElement('div')
      item.className = 'shifts-modal-item'

      // Название и статус
      const itemHeader = document.createElement('div')
      itemHeader.className = 'shifts-modal-item-header'

      const nameLabel = document.createElement('span')
      nameLabel.className = 'shifts-modal-item-name'
      nameLabel.textContent = shiftInfo.label
      itemHeader.appendChild(nameLabel)

      const statusLabel = document.createElement('span')
      statusLabel.className = 'shifts-modal-item-status'
      if (isActive) {
        statusLabel.textContent = 'Активна'
        statusLabel.classList.add('status-active')
      } else if (isNext && config && !levelOk) {
        statusLabel.textContent = `🔒 Нужен ${config.requiredLevel} уровень`
        statusLabel.classList.add('status-locked')
      } else if (isNext) {
        statusLabel.textContent = 'Доступна'
        statusLabel.classList.add('status-unlocked')
      } else {
        statusLabel.textContent = '🔒 Закрыта'
        statusLabel.classList.add('status-locked')
      }
      itemHeader.appendChild(statusLabel)

      item.appendChild(itemHeader)

      // Цена и кнопка
      const itemFooter = document.createElement('div')
      itemFooter.className = 'shifts-modal-item-footer'

      if (isActive) {
        // Уже активна — просто показываем множитель
        const mult = document.createElement('span')
        mult.className = 'shifts-modal-item-multiplier'
        const multiplier = getShiftIncomeMultiplierForShift(shiftInfo.id)
        mult.textContent = `Множитель дохода: ×${multiplier}`
        itemFooter.appendChild(mult)

        // Бонус за полную укомплектованность смены: рендерим всегда, а видимость
        // переключает updateStaffingBonuses при изменениях стейта
        const bonus = document.createElement('span')
        bonus.className = 'shifts-modal-item-bonus'
        bonus.textContent = 'Активен бонус укомплектованности'
        bonus.hidden = !isShiftFullyStaffed(shift, getUnlockLevel(state.xpMoney, state.endingsSeen), shiftInfo.id)
        itemFooter.appendChild(bonus)
        if (!bonus.hidden) {
          // Множитель и бонус stack'ом друг под другом
          itemFooter.classList.add('shifts-modal-item-footer-stacked')
        }
        staffingBonusRefs.push({ id: shiftInfo.id, key: shiftInfo.key, footer: itemFooter, bonus })
      } else if (isNext && config) {
        // Следующая смена — можно купить
        const price = document.createElement('span')
        price.className = 'shifts-modal-item-price'

        const coinImg = document.createElement('img')
        coinImg.src = coinFrames[0]
        coinImg.alt = 'Валюта'
        coinImg.style.width = '20px'
        coinImg.style.height = '20px'
        coinImg.style.verticalAlign = 'middle'
        coinImg.style.marginRight = '4px'
        price.appendChild(coinImg)

        const priceText = document.createTextNode(formatMoney(shift.cost))
        price.appendChild(priceText)
        itemFooter.appendChild(price)

        const buyBtn = document.createElement('button')
        buyBtn.type = 'button'
        buyBtn.className = 'shifts-modal-buy-btn'
        buyBtn.textContent = 'Купить'
        buyBtn.dataset.cost = String(shift.cost)
        buyBtn.dataset.requiredLevel = String(config.requiredLevel)

        itemFooter.appendChild(buyBtn)

        buyBtn.addEventListener('click', (e) => {
          // предотвращаем всплытие на карточку — иначе откроется модалка персонала
          e.stopPropagation()

          if (buyBtn.disabled) return

          // Звук покупки — кнопка активна, покупка состоится
          playSound('buy')

          const result = buyShift(shiftInfo.id)
          if (result.success) {
            // Окно не закрываем: перерисовываем статусы на месте
            const shiftsBtn = document.querySelector('.shifts-toolbar-btn')
            if (shiftsBtn) {
              updateShiftsButton(shiftsBtn as HTMLElement)
            }
            renderBody()
            // Показываем модалку И.О. только при первой покупке любой смены
            if (container && !getState().firstShiftIntroSeen) {
              showFirstShiftIntro(container)
            }
          } else {
            alert(result.error ?? 'Не удалось купить')
          }
        })
      } else {
        // Закрыта — показываем, что нужно купить предыдущую
        const locked = document.createElement('span')
        locked.className = 'shifts-modal-item-locked'
        locked.textContent = 'Сначала купите предыдущую смену'
        itemFooter.appendChild(locked)
      }

      item.appendChild(itemFooter)

      // Клик по карточке смены — открыть управление персоналом
      item.addEventListener('click', () => {
        playSound('click')
        openShiftPersonnelModal(shiftInfo.id)
      })

      modalBody.appendChild(item)
    }

    updateBuyButtonsAvailability(modalBody)
  }

  renderBody()

  /**
   * Переключает подпись бонуса укомплектованности на месте: при удалении или найме
   * сотрудника, а также при расширении смен (рост уровня) состав слотов меняется,
   * поэтому бонус должен появляться и исчезать без перерисовки всего окна.
   */
  const updateStaffingBonuses = (): void => {
    const state = getState()
    const level = getUnlockLevel(state.xpMoney, state.endingsSeen)
    for (const ref of staffingBonusRefs) {
      const shift = state.shifts[ref.key]
      const fullyStaffed = shift.isActive
        && isShiftFullyStaffed(shift, level, ref.id)
      ref.bonus.hidden = !fullyStaffed
      ref.footer.classList.toggle('shifts-modal-item-footer-stacked', fullyStaffed)
    }
  }

  // Подписка на изменения стейта — обновляем disabled кнопок при изменении денег,
  // пересчитываем диаграмму дохода (прокачка, техника, снаряжение)
  // и бонус укомплектованности смен
  const unsubscribe = subscribe(() => {
    updateBuyButtonsAvailability(modalBody)
    incomeChart?.refresh()
    updateStaffingBonuses()
  })

  // Добавляем cleanup-функцию к HTMLElement
  const result = modal as unknown as HTMLElement & { cleanup: () => void }
  result.cleanup = () => unsubscribe()

  return result
}

/** Обновляет доступность всех кнопок покупки в зависимости от денег и уровня */
function updateBuyButtonsAvailability(root: ParentNode = document): void {
  const state = getState()
  const level = getUnlockLevel(state.xpMoney, state.endingsSeen)
  const buttons = root.querySelectorAll<HTMLButtonElement>('.shifts-modal-buy-btn')
  for (const btn of buttons) {
    const cost = Number(btn.dataset.cost ?? 0)
    const requiredLevel = Number(btn.dataset.requiredLevel ?? 0)
    btn.disabled = state.money < cost || level < requiredLevel
  }

  // Подписи требования уровня прячем, как только уровень достигнут
  const reqs = root.querySelectorAll<HTMLElement>('.shifts-modal-item-level-req')
  for (const req of reqs) {
    req.hidden = level >= Number(req.dataset.requiredLevel ?? 0)
  }
}

/** Проверяет, активна ли предыдущая смена */
function isPreviousShiftActive(shiftId: number): boolean {
  const state = getState()
  if (shiftId === 1) return true // первая всегда доступна для покупки
  if (shiftId === 2) return state.shifts.first.isActive
  if (shiftId === 3) return state.shifts.second.isActive
  if (shiftId === 4) return state.shifts.third.isActive
  return false
}

/** Получить множитель дохода для смены */
function getShiftIncomeMultiplierForShift(shiftId: number): number {
  const state = getState()
  let multiplier = 1
  
  if (shiftId >= 1 && state.shifts.first.isActive) multiplier = Math.max(multiplier, 1)
  if (shiftId >= 2 && state.shifts.second.isActive) multiplier = Math.max(multiplier, 1.2)
  if (shiftId >= 3 && state.shifts.third.isActive) multiplier = Math.max(multiplier, 1.5)
  if (shiftId >= 4 && state.shifts.fourth.isActive) multiplier = Math.max(multiplier, 2)
  
  return multiplier
}

// ===== Открытие модалки персонала =====

/**
 * Рендерит модальное окно управления персоналом смены
 */
function renderShiftPersonnelModal(shiftId: number, onClose: () => void): HTMLElement {
  const config = shiftConfigs.find(c => c.id === shiftId) ?? shiftConfigs[0]
  const modal = document.createElement('div')
  modal.className = 'shifts-personnel-modal'

  // Заголовок
  const header = document.createElement('div')
  header.className = 'shifts-personnel-modal-header'

  const title = document.createElement('h3')
  title.className = 'shifts-modal-item-name'
  title.textContent = config.label
  header.appendChild(title)

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'modal-close-btn shifts-modal-close'
  closeBtn.textContent = '×'
  closeBtn.addEventListener('click', () => {
    playSound('click')
    onClose()
  })
  header.appendChild(closeBtn)

  modal.appendChild(header)

  const body = document.createElement('div')
  body.className = 'shifts-modal-body'

  // Секция: мастер смены — перерисовывается при изменениях стейта,
  // чтобы актуальными были и цена прокачки, и доступность кнопки
  const masterSection = document.createElement('div')
  masterSection.className = 'shifts-personnel-section'

  const masterTitle = document.createElement('h4')
  masterTitle.className = 'shifts-personnel-section-title'
  masterTitle.textContent = 'Мастер смены'
  masterSection.appendChild(masterTitle)

  /** Ключ смены в стейте */
  const shiftKey = shiftId === 1 ? 'first' : shiftId === 2 ? 'second' : shiftId === 3 ? 'third' : 'fourth'

  /**
   * Обновляет блок мастера: если карточка этого мастера уже отрисована —
   * обновляем её элементы на месте, без пересоздания DOM и сброса скролла.
   */
  let renderedMasterId = ''

  const refreshMasterCard = (): void => {
    const state = getState()
    const shift = state.shifts[shiftKey]
    const masterId = shift.personnel.master ?? 'master_01'

    const existingCard = masterSection.querySelector('.shifts-master-card') as HTMLElement | null
    if (existingCard && masterId === renderedMasterId) {
      updateMasterCardUI(existingCard, masterId, shift.cost)
      return
    }

    renderedMasterId = masterId
    existingCard?.remove()
    masterSection.appendChild(createMasterCard(masterId, shift.cost))
  }

  refreshMasterCard()
  const unsubscribeMaster = subscribe(refreshMasterCard)

  body.appendChild(masterSection)

  // Секция: водители ричтраков
  const forkliftSection = document.createElement('div')
  forkliftSection.className = 'shifts-personnel-section'

  const forkliftTitle = document.createElement('h4')
  forkliftTitle.className = 'shifts-personnel-section-title'
  forkliftTitle.textContent = 'Водители ричтраков'
  forkliftSection.appendChild(forkliftTitle)

  const forkliftGrid = document.createElement('div')
  forkliftGrid.className = 'shifts-personnel-grid'

  const forkliftSlots = getForkliftSlots(shiftId)
  for (let i = 0; i < forkliftSlots.length; i++) {
    forkliftGrid.appendChild(createPersonnelCard(forkliftSlots[i], shiftId, i))
  }

  forkliftSection.appendChild(forkliftGrid)
  body.appendChild(forkliftSection)

  // Секция: сборщики
  const assemblerSection = document.createElement('div')
  assemblerSection.className = 'shifts-personnel-section'

  const assemblerTitle = document.createElement('h4')
  assemblerTitle.className = 'shifts-personnel-section-title'
  assemblerTitle.textContent = 'Сборщики'
  assemblerSection.appendChild(assemblerTitle)

  const assemblerGrid = document.createElement('div')
  assemblerGrid.className = 'shifts-personnel-grid'

  const assemblerSlots = getAssemblerSlots(shiftId)
  for (let i = 0; i < assemblerSlots.length; i++) {
    assemblerGrid.appendChild(createPersonnelCard(assemblerSlots[i], shiftId, i))
  }

  assemblerSection.appendChild(assemblerGrid)
  body.appendChild(assemblerSection)

  modal.appendChild(body)

  // Отписка от стейта при закрытии модалки
  const result = modal as unknown as HTMLElement & { cleanup: () => void }
  result.cleanup = () => unsubscribeMaster()
  return result
}

/**
 * Открывает модалку управления персоналом смены поверх модалки смен.
 * Закрытие затрагивает только эту модалку — родительская остаётся открытой.
 */
export function openShiftPersonnelModal(shiftId: number): void {
  const container = document.querySelector('.game-screen') as HTMLElement | null
  if (!container) return

  createModal(container, {
    overlayClass: 'shifts-personnel-overlay',
    renderContent: (onCloseModal) => renderShiftPersonnelModal(shiftId, onCloseModal),
  })
}

