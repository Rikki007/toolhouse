import type { IntroLine } from '../data/intro.ts'
import type { LegendaryStoryDef } from '../types/index.ts'
import { showActingDialog } from '../utils/actingDialog.ts'
import { createModal, hasOpenModal } from '../utils/modalFactory.ts'
import { getAllStaffIds } from '../state/inventoryStore.ts'
import { getStaffById } from '../utils/itemLookup.ts'
import { pickerImages, richDriversImages } from '../assets/assetLoader.ts'
import { playSound } from '../state/audioManager.ts'
import {
  getStoryState,
  getActiveStoryDef,
  isStoryDue,
  syncLegendaryStories,
  pruneExpiredStaffDebuffs,
  openStorySearchStep,
  sendStoryTeam,
  applyStoryPerformanceDrop,
  setStoryChoice,
  finishStory,
  scheduleStoryNews,
} from '../state/legendaryStoryStore.ts'

/** Как часто наблюдатель проверяет, пора ли показать следующее окно истории */
const OBSERVER_TICK = 1000

/** Аватарка сотрудника для списка отряда */
function getStaffAvatar(staffId: string): string {
  const staff = getStaffById(staffId)
  if (!staff?.avatar) return ''
  return pickerImages[staff.avatar] || richDriversImages[staff.avatar] || ''
}

/**
 * Окно выбора отряда для выезда.
 * Нужно отправить ровно столько человек, сколько просят
 * (если сотрудников меньше — всех, кто есть).
 */
function openStorySearchModal(
  container: HTMLElement,
  def: LegendaryStoryDef,
  onClosed: () => void,
): void {
  const staffIds = getAllStaffIds()
  const required = Math.min(def.teamSize, staffIds.length)
  const selected = new Set<string>()

  createModal(container, {
    overlayClass: 'legendary-search-overlay',
    closeOnOverlayClick: false,
    onClose: onClosed,
    deferDuringBoost: true,
    openSound: 'message',
    renderContent: (close) => {
      const modal = document.createElement('div')
      modal.className = 'legendary-search-modal'

      const title = document.createElement('h3')
      title.className = 'legendary-search-title'
      title.textContent = def.lines.searchTitle
      modal.appendChild(title)

      const subtitle = document.createElement('p')
      subtitle.className = 'legendary-search-subtitle'
      subtitle.textContent = def.lines.searchSubtitle
      modal.appendChild(subtitle)

      const list = document.createElement('div')
      list.className = 'legendary-search-list'

      const confirmBtn = document.createElement('button')
      confirmBtn.type = 'button'
      confirmBtn.className = 'intro-next-btn intro-next-btn-buy legendary-search-confirm'

      /** Обновляет подписи и доступность кнопки отправки */
      const refreshConfirm = (): void => {
        confirmBtn.textContent = `${def.lines.searchConfirmLabel} (${selected.size}/${required})`
        confirmBtn.disabled = selected.size !== required
      }

      for (const staffId of staffIds) {
        const staff = getStaffById(staffId)
        if (!staff) continue

        const item = document.createElement('button')
        item.type = 'button'
        item.className = 'legendary-search-item'

        const avatarSrc = getStaffAvatar(staffId)
        if (avatarSrc) {
          const avatar = document.createElement('img')
          avatar.className = 'legendary-search-avatar'
          avatar.src = avatarSrc
          avatar.alt = ''
          avatar.draggable = false
          item.appendChild(avatar)
        }

        const text = document.createElement('span')
        text.className = 'legendary-search-text'

        const name = document.createElement('span')
        name.className = 'legendary-search-name'
        name.textContent = staff.name
        text.appendChild(name)

        const role = document.createElement('span')
        role.className = 'legendary-search-role'
        role.textContent = staff.position
        text.appendChild(role)

        item.appendChild(text)

        const mark = document.createElement('span')
        mark.className = 'legendary-search-mark'
        mark.textContent = '✓'
        item.appendChild(mark)

        item.addEventListener('click', () => {
          playSound('click')
          if (selected.has(staffId)) {
            selected.delete(staffId)
          } else if (selected.size < required) {
            selected.add(staffId)
          }
          item.classList.toggle('legendary-search-item-selected', selected.has(staffId))
          refreshConfirm()
        })

        list.appendChild(item)
      }

      modal.appendChild(list)

      const actions = document.createElement('div')
      actions.className = 'legendary-search-actions'
      confirmBtn.addEventListener('click', () => {
        if (selected.size !== required) return
        playSound('click')
        sendStoryTeam(def.staffId, [...selected])
        close()
      })
      actions.appendChild(confirmBtn)
      modal.appendChild(actions)

      refreshConfirm()
      return modal
    },
  })
}

/**
 * Наблюдатель сюжетов легендарных сотрудников.
 * Раз в секунду двигает все истории по времени и показывает очередное окно И.О.,
 * если оно уже назрело и на экране нет других модалок.
 * @returns функция отписки
 */
export function startLegendaryStoryObserver(container: HTMLElement): () => void {
  let showing = false

  /** Окна И.О. по текущей стадии истории сотрудника */
  const showStoryDialog = (def: LegendaryStoryDef): void => {
    const story = getStoryState(def.staffId)
    if (!story) {
      showing = false
      return
    }

    const { staffId } = def
    const close = (): void => {
      showing = false
    }

    switch (story.stage) {
      case 'call':
        showActingDialog(container, {
          lines: def.lines.call,
          finalLabel: def.lines.callFinishLabel,
          onFinal: () => {
            openStorySearchStep(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'search':
        openStorySearchModal(container, def, close)
        return

      case 'returned': {
        const lines: readonly IntroLine[] = story.selfJoined
          ? [...def.lines.returned, def.lines.selfJoined]
          : def.lines.returned
        showActingDialog(container, {
          lines,
          finalLabel: def.lines.returnedFinishLabel,
          onFinal: () => {
            applyStoryPerformanceDrop(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return
      }

      case 'suspicion':
        showActingDialog(container, {
          lines: def.lines.suspicion,
          finalLabel: def.lines.freeLabel,
          secondaryLabel: def.lines.reprimandLabel,
          onFinal: () => {
            setStoryChoice(staffId, 'free')
            close()
          },
          onSecondary: () => {
            setStoryChoice(staffId, 'reprimand')
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'finale':
        showActingDialog(container, {
          lines: story.choice === 'reprimand' ? def.lines.finaleReprimand : def.lines.finaleFree,
          finalLabel:
            story.choice === 'reprimand'
              ? def.lines.finaleReprimandLabel
              : def.lines.finaleFreeLabel,
          onFinal: () => {
            finishStory(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'sold':
        showActingDialog(container, {
          lines: def.lines.sold,
          finalLabel: def.lines.soldFinishLabel,
          onFinal: () => {
            scheduleStoryNews(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      default:
        close()
    }
  }

  const tick = (): void => {
    syncLegendaryStories()
    pruneExpiredStaffDebuffs()

    if (showing) return
    // Не накладываем окно истории поверх магазина, инвентаря и других модалок
    if (hasOpenModal(container)) return

    const due = getActiveStoryDef()
    if (!due) return
    // Истории идут по одной: показываем окно только активной истории
    if (!isStoryDue(due.staffId)) return

    showing = true
    showStoryDialog(due)
  }

  const intervalId = setInterval(tick, OBSERVER_TICK)

  return () => clearInterval(intervalId)
}
