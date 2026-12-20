import {
  FIRST_SHIFT_OFFER_LINES,
  FIRST_SHIFT_OFFER_NEXT_LABEL,
  FIRST_SHIFT_OFFER_BUY_LABEL,
  FIRST_SHIFT_OFFER_LATER_LABEL,
} from '../data/firstShiftOffer.ts'
import { showActingDialog } from '../utils/actingDialog.ts'
import { closeTopModal } from '../utils/modalFactory.ts'
import { getState, subscribe, markFirstShiftOfferSeen } from '../state/state.ts'
import { formatNumber } from '../utils/format.ts'

/**
 * Наблюдатель за порогом первой смены.
 * Показывает окно И.О. один раз, когда денег хватает на покупку первой смены,
 * а смена ещё не куплена. Порог могут перескочить разом (бонус за шеринг,
 * ценный приз лутбокса) — подписка на стейт ловит любое зачисление.
 * @returns функция отписки
 */
export function startFirstShiftOfferObserver(container: HTMLElement): () => void {
  let showing = false

  const checkOffer = (): void => {
    if (showing) return
    const state = getState()

    if (state.firstShiftOfferSeen) return
    if (state.shifts.first.isActive) return
    if (state.money < state.shifts.first.cost) return

    // Отмечаем сразу: окно однократное, даже если игрок закроет его «Позже»
    markFirstShiftOfferSeen()

    showing = true
    showFirstShiftOfferModal(container, () => {
      showing = false
    })
  }

  // subscribe сразу вызывает слушателя с текущим стейтом — первая проверка бесплатная
  return subscribe(checkOffer)
}

/** Диалог И.О.: реплики с кнопкой «Далее», на последней — покупка или «Позже» */
function showFirstShiftOfferModal(container: HTMLElement, onClosed: () => void): void {
  // Стоимость подставляется из актуального стейта, а не хардкодится в тексте.
  // formatNumber, а не formatMoney: в диалоге нужна точная сумма («5 000»), а не «5.00 K».
  const cost = getState().shifts.first.cost
  const lines = FIRST_SHIFT_OFFER_LINES.map((line) => ({
    title: line.title,
    text: line.text.replace('{cost}', formatNumber(cost)),
  }))

  showActingDialog(container, {
    lines,
    nextLabel: FIRST_SHIFT_OFFER_NEXT_LABEL,
    finalLabel: FIRST_SHIFT_OFFER_BUY_LABEL,
    secondaryLabel: FIRST_SHIFT_OFFER_LATER_LABEL,
    onFinal: () => {
      // Закрываем окно, поверх которого показали диалог, и открываем смены
      closeTopModal(container)
      document.querySelector<HTMLElement>('.shifts-toolbar-btn')?.click()
    },
    onClose: onClosed,
    deferDuringBoost: true,
  })
}
