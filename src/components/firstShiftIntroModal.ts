import type { IntroLine } from '../data/intro.ts'
import {
  FIRST_SHIFT_LINES,
  FIRST_SHIFT_NEXT_LABEL,
  FIRST_SHIFT_OK_LABEL,
  FIRST_SHIFT_SHARE_HINT,
} from '../data/firstShiftIntro.ts'
import { showActingDialog } from '../utils/actingDialog.ts'
import { closeTopModal } from '../utils/modalFactory.ts'
import { getShareRewardAmount, getState, markFirstShiftIntroSeen } from '../state/state.ts'
import { formatMoney } from '../utils/format.ts'

/**
 * Показывает модалку И.О. о покупке первой смены.
 * Вызывается при первой покупке смены, чтобы игрок сразу нанял персонал.
 */
export function showFirstShiftIntro(container: HTMLElement): void {
  if (getState().firstShiftIntroSeen) return
  showFirstShiftIntroModal(container)
}

function showFirstShiftIntroModal(container: HTMLElement): void {
  const lines: IntroLine[] = FIRST_SHIFT_LINES.map((text) => ({ text }))

  // Если бонус за приглашение ещё не забран — напоминаем, где взять денег на персонал
  if (!getState().shareRewardClaimed) {
    lines.push({
      text: FIRST_SHIFT_SHARE_HINT.replace('{amount}', formatMoney(getShareRewardAmount())),
    })
  }

  showActingDialog(container, {
    lines,
    nextLabel: FIRST_SHIFT_NEXT_LABEL,
    finalLabel: FIRST_SHIFT_OK_LABEL,
    onFinal: () => {
      markFirstShiftIntroSeen()
      // Диалог открывается поверх окна смен — закрываем его, чтобы не наслаивать окна
      closeTopModal(container)
      // Вкладка магазина в нижней панели игры
      document.querySelector<HTMLElement>('.game-tab-btn[data-tab="shop"]')?.click()
    },
  })
}
