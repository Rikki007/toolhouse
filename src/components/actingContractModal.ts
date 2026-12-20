import type { ActingContractEvent } from '../types/index.ts'
import { ACTING_CONTRACT_EVENTS } from '../data/actingContracts.ts'
import { showActingDialog } from '../utils/actingDialog.ts'
import { hasOpenModal } from '../utils/modalFactory.ts'
import { formatMoney } from '../utils/format.ts'
import { getState } from '../state/state.ts'
import {
  ACTING_CONTRACT_MIN_LEVEL,
  acceptActingContract,
  declineActingContract,
  finishActingContract,
  getActingContract,
  resolveActingContract,
  startActingContractSession,
  tryOfferActingContract,
} from '../state/actingContractStore.ts'
import { levelFromXp } from '../data/playerLevels.ts'

/** Как часто наблюдатель проверяет, пора ли показать окно контракта */
const OBSERVER_TICK = 1000

export interface ActingContractDeps {
  /** Контейнер, в котором открываются модальные окна */
  container: HTMLElement
  /** Элемент с суммой денег для обновления UI */
  moneyEl?: HTMLElement | null
}

/** Событие контракта по индексу из стейта (с запасным вариантом на битый сейв) */
function getContractEvent(index: number): ActingContractEvent {
  return ACTING_CONTRACT_EVENTS[index] ?? ACTING_CONTRACT_EVENTS[0]
}

/**
 * Наблюдатель контрактов И.О.
 * Раз в секунду проверяет, пора ли предложить контракт или показать его итог.
 * Окна оформлены как интро/аутро: портрет И.О., реплики и две кнопки выбора.
 * @returns функция отписки
 */
export function startActingContractObserver(deps: ActingContractDeps): () => void {
  const { container, moneyEl } = deps

  startActingContractSession()

  let showing = false

  /** Согласие или отказ: окно уже закрыто, показывать больше нечего */
  const release = (): void => {
    showing = false
  }

  const showOffer = (): void => {
    const event = getContractEvent(getActingContract().eventIndex)

    showing = true
    showActingDialog(container, {
      lines: [
        {
          title: 'Есть одно дельце',
          text: 'У меня для Вас предложение. Рискованное, но очень выгодное.',
        },
        { title: event.title, text: event.offer },
        {
          text: 'Учтите: дело опасное. Если выгорит — получите половину текущего баланса, если нет — потеряете сорок процентов. Решайтесь, время не ждёт.',
        },
      ],
      finalLabel: 'Согласен',
      onFinal: () => {
        acceptActingContract()
        release()
      },
      secondaryLabel: 'Не согласен',
      onSecondary: () => {
        declineActingContract()
        release()
      },
      onClose: release,
      deferDuringBoost: true,
    })
  }

  const showResult = (): void => {
    const contract = getActingContract()
    const event = getContractEvent(contract.eventIndex)
    const amount = formatMoney(contract.amount)

    showing = true
    showActingDialog(container, {
      lines: contract.success
        ? [
            { title: 'Дело выгорело', text: event.success },
            { text: `Выручка составила ${amount}. Неплохо провернули, согласитесь.` },
          ]
        : [
            { title: 'Дело не выгорело', text: event.failure },
            { text: `Убыток составил ${amount}. В следующий раз повезёт больше.` },
          ],
      finalLabel: 'Понятно',
      onFinal: () => {
        finishActingContract()
        release()
      },
      onClose: release,
      deferDuringBoost: true,
    })
  }

  const tick = (): void => {
    // Пока идёт прелоадер, окна И.О. не показываем — он перекроет их
    if (container.querySelector('.preloader')) return

    // Итог принятого контракта применяется независимо от открытых окон
    if (resolveActingContract() && moneyEl) {
      moneyEl.textContent = formatMoney(getState().money)
    }

    if (showing) return
    // До 5-го уровня контракты не показываем
    if (levelFromXp(getState().xpMoney) < ACTING_CONTRACT_MIN_LEVEL) return
    // Не накладываем окно контракта поверх магазина, инвентаря и других модалок
    if (hasOpenModal(container)) return

    const contract = getActingContract()

    if (contract.stage === 'result') {
      showResult()
      return
    }

    if (contract.stage === 'offer') {
      showOffer()
      return
    }

    if (contract.stage === 'idle' && Date.now() >= contract.nextAt) {
      if (tryOfferActingContract()) showOffer()
    }
  }

  const intervalId = setInterval(tick, OBSERVER_TICK)

  return () => clearInterval(intervalId)
}
