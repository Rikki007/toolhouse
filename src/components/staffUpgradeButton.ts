import type { Staff } from '../types/equipment.ts'
import { getState } from '../state/state.ts'
import { upgradeStaff } from '../state/inventoryStore.ts'
import { applyLevelUpTokenToStaff, getBestLevelUpToken } from '../state/tokenStore.ts'
import { getStaffTierProgress, getNextUpgrade, getStaffTierName, getTierNameByNumber, previewStarUpgrade } from '../utils/staffUpgrades.ts'
import { getTokenConfig } from '../utils/tokenLookup.ts'
import { createCreditIcon } from '../utils/creditIcon.ts'
import { MAX_STAFF_TIER, MAX_TIER_LEVEL, STAFF_TIERS } from '../data/staffUpgrades.ts'
import { playSound } from '../state/audioManager.ts'
import { formatMoney } from '../utils/format.ts'
import { getUnlockLevel } from '../utils/unlocks.ts'
import { tierImages } from '../assets/assetLoader.ts'

/**
 * Закладка тира — маленький img в углу карточки.
 * Возвращает null для не-персонала.
 */
export function createTierBookmark(staff: Staff): HTMLElement | null {
  const progress = getStaffTierProgress(staff, getState().staffUpgrades)
  const tierCfg = STAFF_TIERS[progress.tier - 1]
  if (!tierCfg) return null

  const src = tierImages[tierCfg.imageKey]
  if (!src) return null

  const img = document.createElement('img')
  img.className = 'staff-tier-bookmark'
  img.src = src
  img.alt = getStaffTierName(staff)
  img.draggable = false
  return img
}

/**
 * Кнопка прокачки квалификации сотрудника.
 * Не рендерится (null), если сотрудник уже на потолке — тогда прокачивать нечего.
 * @param onUpgraded — вызывается после успешной покупки, чтобы перерисовать экран
 */
export function createStaffUpgradeButton(
  staff: Staff,
  onUpgraded: () => void
): HTMLElement | null {
  const state = getState()
  const playerLevel = getUnlockLevel(state.xpMoney, state.endingsSeen)
  const next = getNextUpgrade(staff, state.staffUpgrades, playerLevel)
  if (!next) return null

  const progress = getStaffTierProgress(staff, state.staffUpgrades)

  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'staff-upgrade-btn'

  // Текст кнопки зависит от типа повышения
  if (progress.level >= MAX_TIER_LEVEL && next.nextTier !== progress.tier && progress.tier < MAX_STAFF_TIER) {
    // Переход в новую лигу
    button.append(`Открыть ${getTierNameByNumber(next.nextTier)} лигу · ${formatMoney(next.cost)}`, createCreditIcon())
  } else {
    // Обычное повышение уровня внутри тира
    button.append(`Прокачать ${next.from}★ → ${next.to}★ · ${formatMoney(next.cost)}`, createCreditIcon())
  }

  if (state.money < next.cost) {
    button.disabled = true
    button.title = 'Недостаточно средств'
  }

  button.addEventListener('click', (event) => {
    event.stopPropagation()
    if (upgradeStaff(staff.id)) {
      playSound('buy')
      onUpgraded()
    }
  })

  return button
}

/**
 * Кнопка «Применить жетон повышения» — повышает скорость сотрудника
 * без списания денег. Не рендерится (null), если подходящего жетона нет
 * либо сотрудник уже на максимуме.
 * @param onApplied — вызывается после успешного применения
 */
export function createTokenUpgradeButton(
  staff: Staff,
  onApplied: () => void,
): HTMLElement | null {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'staff-token-btn'

  /** Пересчитывает текст кнопки; false — применять больше нечего */
  const refreshLabel = (): boolean => {
    const state = getState()
    const tokenId = getBestLevelUpToken()
    if (!tokenId) return false

    const config = getTokenConfig(tokenId)
    const stars = config.starCount ?? 1
    const preview = previewStarUpgrade(
      staff,
      state.staffUpgrades,
      stars,
      getUnlockLevel(state.xpMoney, state.endingsSeen),
    )
    if (!preview) return false

    button.textContent = preview.leftover > 0
      ? `Применить жетон · +${preview.spent}★ (останется ${preview.leftover})`
      : `Применить жетон · +${preview.spent}★`
    return true
  }

  if (!refreshLabel()) return null

  button.addEventListener('click', (event) => {
    event.stopPropagation()

    const tokenId = getBestLevelUpToken()
    if (!tokenId) return
    if (!applyLevelUpTokenToStaff(tokenId, staff.id)) return

    playSound('levelUp')
    if (!refreshLabel()) button.remove()
    onApplied()
  })

  return button
}
