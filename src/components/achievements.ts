import { achievements } from '../data/achievements.ts'
import type { LegendarySet } from '../data/legendarySets.ts'
import { getAchievements, isAchievementUnlocked } from '../state/achievementsStore.ts'
import {
  achievementImages,
  interfaceIconImages,
  pickerImages,
  richDriversImages,
} from '../assets/assetLoader.ts'
import { createModal } from '../utils/modalFactory.ts'
import { playSound } from '../state/audioManager.ts'
import { getStaffById, getRiggingById } from '../utils/itemLookup.ts'
import { getRiggingImage } from '../utils/assets.ts'
import { LEGENDARY_FULL_SET_BONUS, getLegendarySetByKey } from '../utils/legendarySets.ts'

/** Текстовая заглушка вместо картинки */
function createPlaceholder(symbol: string): HTMLElement {
  const placeholder = document.createElement('div')
  placeholder.className = 'achievement-icon-placeholder'
  placeholder.textContent = symbol
  return placeholder
}

/**
 * Картинка ачивки.
 * Сначала — явный маппинг achievementImages (взяты уже загруженные в игру ассеты),
 * для ачивок за легендарный комплект — аватар сотрудника,
 * в конце — иконка интерфейса с тем же ключом.
 */
function getAchievementImageSrc(ach: (typeof achievements)[number]): string | undefined {
  const mapped = achievementImages[ach.imageKey]
  if (mapped) return mapped

  if (ach.legendarySetKey) {
    const set = getLegendarySetByKey(ach.legendarySetKey)
    const staff = set ? getStaffById(set.staffId) : null
    const src = staff?.avatar ? pickerImages[staff.avatar] || richDriversImages[staff.avatar] : ''
    if (src) return src
  }

  if (ach.staffId) {
    const staff = getStaffById(ach.staffId)
    const src = staff?.avatar ? pickerImages[staff.avatar] || richDriversImages[staff.avatar] : ''
    if (src) return src
  }

  return interfaceIconImages[ach.imageKey]
}

/**
 * Иконка ачивки: картинка из ассетов, либо текстовая заглушка,
 * если картинка ещё не добавлена (или не загрузилась).
 */
function createAchievementVisual(
  src: string | undefined,
  alt: string,
  symbol: string,
  imageClass: string
): HTMLElement {
  if (!src) return createPlaceholder(symbol)

  const img = document.createElement('img')
  img.className = imageClass
  img.src = src
  img.alt = alt
  img.draggable = false
  img.onerror = () => img.replaceWith(createPlaceholder(symbol))
  return img
}

/**
 * Ряд предметов легендарного комплекта: каска, одежда и все подходящие терминалы.
 * Картинки те же, что в карточке сотрудника в смене.
 */
function createLegendarySetSlots(set: LegendarySet): HTMLElement {
  const row = document.createElement('div')
  row.className = 'achievement-set-slots'

  for (const riggingId of [set.headdress, set.uniform, ...set.tools]) {
    const rigging = getRiggingById(riggingId)
    if (!rigging) continue

    const slot = document.createElement('div')
    slot.className = 'achievement-set-slot'

    const img = document.createElement('img')
    img.className = 'achievement-set-slot-image'
    img.src = getRiggingImage(rigging.image)
    img.alt = rigging.name
    img.title = rigging.name
    img.draggable = false
    img.onerror = () => img.remove()
    slot.appendChild(img)

    row.appendChild(slot)
  }

  return row
}

/**
 * Показывает модалку с деталями одной ачивки.
 * Оформление повторяет карточку навыка (skill-modal-content):
 * заголовок с кнопкой закрытия и тело с картинкой и описанием.
 * Оверлей вкладывается в оверлей вкладки: он удаляется вместе с ним
 * и гарантированно перекрывает game-bottom-bar.
 */
function showAchievementDetail(host: HTMLElement, ach: (typeof achievements)[number]): void {
  createModal(host, {
    overlayClass: 'achievement-detail-overlay',
    renderContent: (onClose) => {
      const modal = document.createElement('div')
      modal.className = 'achievement-detail-modal skill-modal-content'

      // Заголовок
      const header = document.createElement('div')
      header.className = 'skill-modal-header'

      const headerTitle = document.createElement('h3')
      headerTitle.textContent = 'Достижение'
      header.appendChild(headerTitle)

      const closeBtn = document.createElement('button')
      closeBtn.type = 'button'
      closeBtn.className = 'skill-modal-close achievement-detail-close'
      closeBtn.textContent = '×'
      closeBtn.addEventListener('click', () => {
        playSound('click')
        onClose()
      })
      header.appendChild(closeBtn)
      modal.appendChild(header)

      // Тело карточки
      const body = document.createElement('div')
      body.className = 'skill-modal-body'

      body.appendChild(
        createAchievementVisual(
          getAchievementImageSrc(ach),
          ach.title,
          '🏆',
          'achievement-detail-image'
        )
      )

      // Название
      const name = document.createElement('div')
      name.className = 'achievement-detail-name'
      name.textContent = ach.title
      body.appendChild(name)

      // Описание
      const desc = document.createElement('div')
      desc.className = 'achievement-detail-desc'
      desc.textContent = ach.description
      body.appendChild(desc)

      // Легендарный комплект: снаряжение набора и бонус к KPI
      if (ach.legendarySetKey) {
        const set = getLegendarySetByKey(ach.legendarySetKey)
        if (set) {
          body.appendChild(createLegendarySetSlots(set))

          const stats = document.createElement('div')
          stats.className = 'skill-modal-stats'
          const bonus = document.createElement('div')

          const bonusLabel = document.createElement('span')
          bonusLabel.className = 'skill-modal-label'
          bonusLabel.textContent = 'Бонус к KPI в комплекте'
          bonus.appendChild(bonusLabel)

          const bonusValue = document.createElement('span')
          bonusValue.className = 'skill-modal-value'
          bonusValue.textContent = `×${LEGENDARY_FULL_SET_BONUS}`
          bonus.appendChild(bonusValue)

          stats.appendChild(bonus)
          body.appendChild(stats)
        }
      }

      modal.appendChild(body)
      return modal
    },
  })
}

/**
 * Рендерит сетку иконок достижений.
 * Закрытые ачивки — приглушённые и не кликабельные,
 * открытые — цветные, по клику открывается карточка с описанием.
 * Заголовок вкладки рисует game-modal-header, поэтому здесь его нет.
 */
export function renderAchievementsModal(): HTMLElement & { cleanup: () => void } {
  const modal = document.createElement('div')
  modal.className = 'achievements-modal'

  const unlocked = Object.values(getAchievements()).filter((s) => s === 'unlocked').length
  const total = achievements.length

  const info = document.createElement('div')
  info.className = 'achievements-info'
  info.textContent = total > 0 ? `${unlocked} / ${total}` : 'Пока нет достижений'
  modal.appendChild(info)

  if (total === 0) {
    const empty = document.createElement('div')
    empty.className = 'achievements-empty'
    empty.textContent = 'Достижения будут добавлены в будущих обновлениях'
    modal.appendChild(empty)
  } else {
    const grid = document.createElement('div')
    grid.className = 'achievements-grid'

    for (const ach of achievements) {
      const unlockedState = isAchievementUnlocked(ach.id)

      const icon = document.createElement('div')
      icon.className = 'achievement-icon'
      if (unlockedState) {
        icon.classList.add('achievement-icon-unlocked')
        icon.title = ach.title
      }

      // Закрытые ачивки показывают силуэт картинки: CSS приглушает весь контейнер
      icon.appendChild(
        createAchievementVisual(
          getAchievementImageSrc(ach),
          unlockedState ? ach.title : '???',
          unlockedState ? '🏆' : '🔒',
          'achievement-icon-image'
        )
      )

      if (unlockedState) {
        icon.addEventListener('click', () => {
          playSound('click')
          // Оверлей вкладки — общий родитель для модалки вкладок и карточки ачивки
          const host = (icon.closest('.game-modal-overlay') as HTMLElement | null) ?? modal
          showAchievementDetail(host, ach)
        })
      }

      grid.appendChild(icon)
    }

    modal.appendChild(grid)
  }

  const result = modal as unknown as HTMLElement & { cleanup: () => void }
  result.cleanup = () => {}
  return result
}
