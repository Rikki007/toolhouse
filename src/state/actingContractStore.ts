import type { ActingContractState } from '../types/index.ts'
import { getState, updateState } from './state.ts'
import {
  ACTING_CONTRACT_EVENTS,
  ACTING_CONTRACT_INTERVAL_MS,
  ACTING_CONTRACT_LOSS_RATE,
  ACTING_CONTRACT_OFFER_CHANCE,
  ACTING_CONTRACT_PROFIT_RATE,
  ACTING_CONTRACT_RESULT_DELAY_MS,
  ACTING_CONTRACT_SUCCESS_CHANCE,
} from '../data/actingContracts.ts'
import { roundToCents } from '../utils/passiveIncome.ts'
import { levelFromXp } from '../data/playerLevels.ts'
import { pushSave } from '../utils/cloudSync.ts'

/** Уровень игрока, с которого И.О. начинает предлагать контракты */
export const ACTING_CONTRACT_MIN_LEVEL = 5

/** Текущее состояние контракта И.О. */
export function getActingContract(): ActingContractState {
  return getState().actingContract
}

/** Записывает изменения контракта, не задевая остальной стейт */
function writeActingContract(patch: Partial<ActingContractState>): void {
  updateState({ actingContract: { ...getState().actingContract, ...patch } })
}

/**
 * Новый заход в игру.
 * Итог принятого контракта показываем сразу при входе, не дожидаясь пяти минут:
 * игрок мог закрыть игру раньше, а результат должен его дождаться.
 */
export function startActingContractSession(): void {
  const contract = getState().actingContract
  if (contract.stage === 'pending' || contract.stage === 'result') {
    writeActingContract({ nextAt: Date.now() })
  }
}

/** Случайное событие, по возможности не повторяя предыдущее */
function pickEventIndex(previous: number): number {
  if (ACTING_CONTRACT_EVENTS.length <= 1) return 0
  let index = Math.floor(Math.random() * ACTING_CONTRACT_EVENTS.length)
  if (index === previous) index = (index + 1) % ACTING_CONTRACT_EVENTS.length
  return index
}

/**
 * Пробует предложить новый контракт, если подошло время.
 * Срабатывает с вероятностью 30%; иначе следующая попытка — через 10 минут.
 * @returns true, если предложение создано и его пора показывать
 */
export function tryOfferActingContract(): boolean {
  const state = getState()
  const contract = state.actingContract
  if (contract.stage !== 'idle' || Date.now() < contract.nextAt) return false

  // До 5-го уровня контракты не предлагаются: nextAt не сдвигаем,
  // чтобы первое предложение появилось сразу после получения уровня
  if (levelFromXp(state.xpMoney) < ACTING_CONTRACT_MIN_LEVEL) return false

  // Без денег доля от баланса ничего не принесёт — переносим попытку
  if (state.money <= 0) {
    writeActingContract({ nextAt: Date.now() + ACTING_CONTRACT_INTERVAL_MS })
    return false
  }

  if (Math.random() >= ACTING_CONTRACT_OFFER_CHANCE) {
    writeActingContract({ nextAt: Date.now() + ACTING_CONTRACT_INTERVAL_MS })
    return false
  }

  writeActingContract({
    stage: 'offer',
    eventIndex: pickEventIndex(contract.eventIndex),
    nextAt: Date.now(),
  })
  return true
}

/** Игрок согласился: итог наступит через пять минут */
export function acceptActingContract(): void {
  const contract = getState().actingContract
  if (contract.stage !== 'offer') return
  writeActingContract({
    stage: 'pending',
    acceptedAt: Date.now(),
    nextAt: Date.now() + ACTING_CONTRACT_RESULT_DELAY_MS,
  })
}

/** Игрок отказался: следующая попытка — через десять минут */
export function declineActingContract(): void {
  const contract = getState().actingContract
  if (contract.stage !== 'offer') return
  writeActingContract({
    stage: 'idle',
    acceptedAt: 0,
    nextAt: Date.now() + ACTING_CONTRACT_INTERVAL_MS,
  })
}

/**
 * Подводит итог принятого контракта, когда время вышло.
 * Успех — выручка 50% от текущего баланса, провал — убыток 40%.
 * @returns true, если итог только что наступил
 */
export function resolveActingContract(): boolean {
  const state = getState()
  const contract = state.actingContract
  if (contract.stage !== 'pending' || Date.now() < contract.nextAt) return false

  const success = Math.random() < ACTING_CONTRACT_SUCCESS_CHANCE
  const rate = success ? ACTING_CONTRACT_PROFIT_RATE : ACTING_CONTRACT_LOSS_RATE
  const amount = roundToCents(Math.abs(state.money) * rate)
  const money = success
    ? roundToCents(state.money + amount)
    : Math.max(0, roundToCents(state.money - amount))

  updateState({
    money,
    actingContract: {
      ...contract,
      stage: 'result',
      success,
      amount,
      nextAt: Date.now(),
    },
  })
  // Итог контракта изменил баланс — выгружаем сразу
  void pushSave({ reason: 'manual', keepalive: true })
  return true
}

/** Итог показан: следующая попытка предложить контракт — через десять минут */
export function finishActingContract(): void {
  const contract = getState().actingContract
  if (contract.stage !== 'result') return
  writeActingContract({
    stage: 'idle',
    acceptedAt: 0,
    nextAt: Date.now() + ACTING_CONTRACT_INTERVAL_MS,
  })
}
