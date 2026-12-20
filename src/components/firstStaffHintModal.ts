import { FIRST_STAFF_LINES, FIRST_STAFF_OK_LABEL } from '../data/staffOnboarding.ts'
import { showActingDialog } from '../utils/actingDialog.ts'
import { closeCurrentOverlay } from '../utils/shopModalFactory.ts'
import { closeTopModal } from '../utils/modalFactory.ts'
import { getState, subscribe, markFirstStaffHintSeen } from '../state/state.ts'
import { openInventoryModal } from './inventory.ts'

/**
 * Наблюдатель за наймом первого сотрудника.
 * Показывает окно И.О. один раз, когда в инвентаре появляется первый сотрудник,
 * и объясняет, что делать с ним дальше.
 * @returns функция отписки
 */
export function startFirstStaffHintObserver(container: HTMLElement): () => void {
  let showing = false

  const check = (): void => {
    if (showing) return
    const state = getState()

    if (state.firstStaffHintSeen) return
    if (!hasAnyStaff(state)) return

    markFirstStaffHintSeen()

    showing = true

    showActingDialog(container, {
      lines: FIRST_STAFF_LINES,
      finalLabel: FIRST_STAFF_OK_LABEL,
      onFinal: () => {
        openInventoryModal(container)
      },
      onClose: () => {
        showing = false
      },
      deferDuringBoost: true,
      onOpen: () => {
        // Закрываем магазин до показа окна И.О., чтобы обучающий диалог не наслаивался.
        // Магазин двухуровневый: сначала оверлей категории, затем окно магазина целиком.
        closeCurrentOverlay()
        closeTopModal(container)
      },
    })
  }

  return subscribe(check)
}

/** Есть ли у игрока хоть один сотрудник в инвентаре */
function hasAnyStaff(state: ReturnType<typeof getState>): boolean {
  const staff = state.inventory.staff
  return staff.reachTruckDrivers.length > 0 || staff.pickers.length > 0
}
