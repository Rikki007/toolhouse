import { FIRST_SHIFT_ASSIGN_LINES, FIRST_SHIFT_ASSIGN_OK_LABEL } from '../data/staffOnboarding.ts'
import { showActingDialog } from '../utils/actingDialog.ts'
import { closeTopModal } from '../utils/modalFactory.ts'
import { getState, subscribe, markFirstShiftAssignSeen } from '../state/state.ts'
import { openActingManagerModal } from './actingManagerModal.ts'

/**
 * Наблюдатель за распределением первого сотрудника в смену.
 * Показывает финальное обучающее окно И.О. один раз.
 * @returns функция отписки
 */
export function startFirstShiftAssignObserver(container: HTMLElement): () => void {
  let showing = false

  const check = (): void => {
    if (showing) return
    const state = getState()

    if (state.firstShiftAssignSeen) return
    if (!hasAssignedStaff(state)) return

    markFirstShiftAssignSeen()

    showing = true
    showActingDialog(container, {
      lines: FIRST_SHIFT_ASSIGN_LINES,
      finalLabel: FIRST_SHIFT_ASSIGN_OK_LABEL,
      onFinal: () => {
        // Закрываем окно, из которого распределяли сотрудника, и открываем И.О.
        closeTopModal(container)
        openActingManagerModal(container)
      },
      onClose: () => {
        showing = false
      },
      deferDuringBoost: true,
    })
  }

  return subscribe(check)
}

/** Занято ли хоть одно место в любой смене */
function hasAssignedStaff(state: ReturnType<typeof getState>): boolean {
  const shifts = [state.shifts.first, state.shifts.second, state.shifts.third, state.shifts.fourth]
  return shifts.some(
    (shift) =>
      shift.personnel.reachTruckDrivers.length > 0 || shift.personnel.pickers.length > 0
  )
}
