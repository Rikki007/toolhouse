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
  completeStoryCall,
  sendStoryTeam,
  completeReturnedStep,
  completeRustEvidence,
  chooseRustSuspect,
  completeRustSuspectAck,
  completeRustWanted,
  chooseRustSide,
  completeRustOutcome,
  chooseRickBostromKnown,
  chooseRickSimulation,
  completeRickDenyAck,
  chooseRickHolo,
  completeRickCalmHoloAck,
  chooseRickPattern,
  completeRickReveal,
  completeRickMissing,
  completeRickNote,
  completeRickOutcome,
  completeWickTalk,
  completeWickInvite,
  chooseWickHelp,
  completeWickOutcome,
  completeWitcherTalk,
  chooseWitcherPremium,
  completeWitcherOutcomePaid,
  completeWitcherReward,
  completeWitcherOutcomeRefused,
  chooseWalterMeasures,
  chooseWalterOffer,
  completeWalterBarracks,
  completeWalterLab,
  completeWalterReward,
  completeWalterOutcomeRefused,
  completeIsaakStrange,
  completeIsaakTalk,
  chooseIsaakMeasures,
  completeIsaakOutcomeHelp,
  completeIsaakOutcomeFree,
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
      title.textContent = def.lines.searchTitle ?? ''
      modal.appendChild(title)

      const subtitle = document.createElement('p')
      subtitle.className = 'legendary-search-subtitle'
      subtitle.textContent = def.lines.searchSubtitle ?? ''
      modal.appendChild(subtitle)

      const list = document.createElement('div')
      list.className = 'legendary-search-list'

      const confirmBtn = document.createElement('button')
      confirmBtn.type = 'button'
      confirmBtn.className = 'intro-next-btn intro-next-btn-buy legendary-search-confirm'

      /** Обновляет подписи и доступность кнопки отправки */
      const refreshConfirm = (): void => {
        confirmBtn.textContent = `${def.lines.searchConfirmLabel ?? 'Отправить'} (${selected.size}/${required})`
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

  /** Диалог сотрудника — то же окно, что у И.О., но с его портретом и именем */
  const showStaffDialog = (
    def: LegendaryStoryDef,
    options: Omit<Parameters<typeof showActingDialog>[1], 'speakerName' | 'portraitSrc'>,
  ): void => {
    const staff = getStaffById(def.staffId)
    showActingDialog(container, {
      ...options,
      speakerName: staff?.name ?? '',
      portraitSrc: getStaffAvatar(def.staffId),
    })
  }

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
            completeStoryCall(staffId)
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
        const lines: readonly IntroLine[] =
          story.selfJoined && def.lines.selfJoined
            ? [...def.lines.returned, def.lines.selfJoined]
            : def.lines.returned
        showActingDialog(container, {
          lines,
          finalLabel: def.lines.returnedFinishLabel,
          onFinal: () => {
            completeReturnedStep(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return
      }

      case 'rustEvidence':
        showStaffDialog(def, {
          lines: def.lines.evidence ?? [],
          finalLabel: def.lines.evidenceFinishLabel ?? 'Далее',
          onFinal: () => {
            completeRustEvidence(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rustSuspects': {
        const options = def.lines.suspectOptions ?? []
        showStaffDialog(def, {
          lines: def.lines.suspects ?? [],
          finalLabel: def.lines.suspectsFinishLabel ?? 'Выбрать',
          choices: options.map((option) => ({
            label: option.label,
            onSelect: () => {
              chooseRustSuspect(staffId, option.id)
              close()
            },
          })),
          onClose: close,
          deferDuringBoost: true,
        })
        return
      }

      case 'rustSuspectAck': {
        const option = def.lines.suspectOptions?.find((item) => item.id === story.suspect)
        showStaffDialog(def, {
          lines: option ? [option.ack] : [],
          finalLabel: def.lines.suspectAckFinishLabel ?? 'Понятно',
          onFinal: () => {
            completeRustSuspectAck(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return
      }

      case 'rustWanted':
        showActingDialog(container, {
          lines: def.lines.wanted ?? [],
          finalLabel: def.lines.wantedFinishLabel ?? 'Понятно',
          onFinal: () => {
            completeRustWanted(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rustFinalChoice':
        showStaffDialog(def, {
          lines: def.lines.finalChoice ?? [],
          finalLabel: def.lines.helpStaffLabel ?? 'Помочь',
          choices: [
            {
              label: def.lines.helpStaffLabel ?? 'Помочь Расту',
              onSelect: () => {
                chooseRustSide(staffId, 'rust')
                close()
              },
            },
            {
              label: def.lines.helpPoliceLabel ?? 'Помочь правоохранителям',
              onSelect: () => {
                chooseRustSide(staffId, 'police')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rustOutcome': {
        const helpedPolice = story.choice === 'police'
        showActingDialog(container, {
          lines: helpedPolice
            ? (def.lines.outcomePolice ?? [])
            : (def.lines.outcomeStaff ?? []),
          finalLabel: helpedPolice
            ? (def.lines.outcomePoliceLabel ?? 'Понятно')
            : (def.lines.outcomeStaffLabel ?? 'Отлично'),
          onFinal: () => {
            completeRustOutcome(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return
      }

      case 'rickMeeting':
        showStaffDialog(def, {
          lines: def.lines.rickMeeting ?? [],
          finalLabel: def.lines.rickMeetingYesLabel ?? 'Да',
          choices: [
            {
              label: def.lines.rickMeetingYesLabel ?? 'Да',
              onSelect: () => {
                chooseRickBostromKnown(staffId, 'yes')
                close()
              },
            },
            {
              label: def.lines.rickMeetingNoLabel ?? 'Нет',
              onSelect: () => {
                chooseRickBostromKnown(staffId, 'no')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rickBostrom': {
        const known = story.choice === 'yes'
        showStaffDialog(def, {
          lines:
            (known ? def.lines.rickBostromYes : def.lines.rickBostromNo) ?? [],
          finalLabel: def.lines.rickConfirmLabel ?? 'Подтвердить',
          choices: [
            {
              label: def.lines.rickConfirmLabel ?? 'Подтвердить',
              onSelect: () => {
                chooseRickSimulation(staffId, 'confirm')
                close()
              },
            },
            {
              label: def.lines.rickDenyLabel ?? 'Опровергнуть',
              onSelect: () => {
                chooseRickSimulation(staffId, 'deny')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return
      }

      case 'rickDenyAck':
        showStaffDialog(def, {
          lines: def.lines.rickDenyAck ?? [],
          finalLabel: def.lines.rickDenyAckFinishLabel ?? 'Хорошо',
          onFinal: () => {
            completeRickDenyAck(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rickHolo':
        showStaffDialog(def, {
          lines: def.lines.rickHolo ?? [],
          finalLabel: def.lines.rickCalmLabel ?? 'Успокоить',
          choices: [
            {
              label: def.lines.rickCalmLabel ?? 'Успокоить',
              onSelect: () => {
                chooseRickHolo(staffId, 'calm')
                close()
              },
            },
            {
              label: def.lines.rickTruthLabel ?? 'Сказать правду',
              onSelect: () => {
                chooseRickHolo(staffId, 'truth')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rickCalmHoloAck':
        showStaffDialog(def, {
          lines: def.lines.rickCalmHoloAck ?? [],
          finalLabel: def.lines.rickCalmHoloAckFinishLabel ?? 'Хорошо',
          onFinal: () => {
            completeRickCalmHoloAck(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rickPattern':
        showStaffDialog(def, {
          lines: def.lines.rickPattern ?? [],
          finalLabel: def.lines.rickCalmLabel ?? 'Успокоить',
          choices: [
            {
              label: def.lines.rickCalmLabel ?? 'Успокоить',
              onSelect: () => {
                chooseRickPattern(staffId, 'calm')
                close()
              },
            },
            {
              label: def.lines.rickTruthLabel ?? 'Сказать правду',
              onSelect: () => {
                chooseRickPattern(staffId, 'truth')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rickReveal':
        showStaffDialog(def, {
          lines: def.lines.rickReveal ?? [],
          finalLabel: def.lines.rickRevealFinishLabel ?? 'Понятно',
          onFinal: () => {
            completeRickReveal(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rickMissing':
        showActingDialog(container, {
          lines: def.lines.rickMissing ?? [],
          finalLabel: def.lines.rickMissingFinishLabel ?? 'Взять записку',
          onFinal: () => {
            completeRickMissing(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rickNote':
        showActingDialog(container, {
          lines: def.lines.rickNote ?? [],
          speakerName: 'Записка',
          hidePortrait: true,
          finalLabel: def.lines.rickNoteFinishLabel ?? 'Закрыть',
          onFinal: () => {
            completeRickNote(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'rickOutcome':
        showActingDialog(container, {
          lines: def.lines.rickOutcome ?? [],
          finalLabel: def.lines.rickOutcomeFinishLabel ?? 'Отлично',
          onFinal: () => {
            completeRickOutcome(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'wickTalk':
        showStaffDialog(def, {
          lines: def.lines.wickTalk ?? [],
          finalLabel: def.lines.wickTalkFinishLabel ?? 'Хорошо',
          onFinal: () => {
            completeWickTalk(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'wickInvite':
        showActingDialog(container, {
          lines: def.lines.wickInvite ?? [],
          finalLabel: def.lines.wickInviteLabel ?? 'Пригласить',
          onFinal: () => {
            completeWickInvite(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'wickConfession':
        showStaffDialog(def, {
          lines: def.lines.wickConfession ?? [],
          finalLabel: def.lines.wickHelpLabel ?? 'Помочь',
          choices: [
            {
              label: def.lines.wickHelpLabel ?? 'Помочь',
              onSelect: () => {
                chooseWickHelp(staffId, 'help')
                close()
              },
            },
            {
              label: def.lines.wickRefuseLabel ?? 'Отказаться',
              onSelect: () => {
                chooseWickHelp(staffId, 'refuse')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'wickOutcome': {
        const helped = story.choice === 'help'
        showActingDialog(container, {
          lines: helped
            ? (def.lines.wickOutcomeGood ?? [])
            : (def.lines.wickOutcomeBad ?? []),
          finalLabel: def.lines.wickOutcomeLabel ?? 'Понятно',
          onFinal: () => {
            completeWickOutcome(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return
      }

      case 'witcherTalk':
        showStaffDialog(def, {
          lines: def.lines.witcherTalk ?? [],
          finalLabel: def.lines.witcherTalkFinishLabel ?? 'Хорошо',
          onFinal: () => {
            completeWitcherTalk(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'witcherReport':
        showStaffDialog(def, {
          lines: def.lines.witcherReport ?? [],
          finalLabel: def.lines.witcherPayLabel ?? 'Премировать',
          choices: [
            {
              label: def.lines.witcherPayLabel ?? 'Премировать',
              onSelect: () => {
                chooseWitcherPremium(staffId, 'pay')
                close()
              },
            },
            {
              label: def.lines.witcherRefuseLabel ?? 'Отказаться',
              onSelect: () => {
                chooseWitcherPremium(staffId, 'refuse')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'witcherOutcomePaid':
        showActingDialog(container, {
          lines: def.lines.witcherOutcomePaid ?? [],
          finalLabel: def.lines.witcherOutcomePaidLabel ?? 'Отлично',
          onFinal: () => {
            completeWitcherOutcomePaid(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'witcherReward':
        showStaffDialog(def, {
          lines: def.lines.witcherReward ?? [],
          finalLabel: def.lines.witcherRewardLabel ?? 'Выдать 2500',
          onFinal: () => {
            completeWitcherReward(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'witcherOutcomeRefused':
        showActingDialog(container, {
          lines: def.lines.witcherOutcomeRefused ?? [],
          finalLabel: def.lines.witcherOutcomeRefusedLabel ?? 'Понятно',
          onFinal: () => {
            completeWitcherOutcomeRefused(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'walterCandies':
        showActingDialog(container, {
          lines: def.lines.walterCandies ?? [],
          finalLabel: def.lines.walterAllLabel ?? 'Ввести все меры сразу',
          choices: [
            {
              label: def.lines.walterTalkLabel ?? 'Провести беседу с персоналом',
              onSelect: () => {
                chooseWalterMeasures(staffId, 'talk')
                close()
              },
            },
            {
              label: def.lines.walterSecurityLabel ?? 'Усилить охрану склада',
              onSelect: () => {
                chooseWalterMeasures(staffId, 'security')
                close()
              },
            },
            {
              label: def.lines.walterAuthoritiesLabel ?? 'Обратиться к местным властям',
              onSelect: () => {
                chooseWalterMeasures(staffId, 'authorities')
                close()
              },
            },
            {
              label: def.lines.walterAllLabel ?? 'Ввести все меры сразу',
              onSelect: () => {
                chooseWalterMeasures(staffId, 'all')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'walterOffer':
        showStaffDialog(def, {
          lines: def.lines.walterOffer ?? [],
          finalLabel: def.lines.walterAgreeLabel ?? 'Согласиться',
          choices: [
            {
              label: def.lines.walterAgreeLabel ?? 'Согласиться',
              onSelect: () => {
                chooseWalterOffer(staffId, 'agree')
                close()
              },
            },
            {
              label: def.lines.walterRefuseLabel ?? 'Отказаться',
              onSelect: () => {
                chooseWalterOffer(staffId, 'refuse')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'walterBarracks':
        showActingDialog(container, {
          lines: def.lines.walterBarracks ?? [],
          finalLabel: def.lines.walterBarracksFinishLabel ?? 'Понятно',
          onFinal: () => {
            completeWalterBarracks(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'walterLab':
        showActingDialog(container, {
          lines: def.lines.walterLab ?? [],
          finalLabel: def.lines.walterLabFinishLabel ?? 'Отлично',
          onFinal: () => {
            completeWalterLab(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'walterReward':
        showStaffDialog(def, {
          lines: def.lines.walterReward ?? [],
          finalLabel: def.lines.walterRewardLabel ?? 'Вознаградить 5000',
          onFinal: () => {
            completeWalterReward(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'walterOutcomeRefused':
        showActingDialog(container, {
          lines: def.lines.walterOutcomeRefused ?? [],
          finalLabel: def.lines.walterOutcomeRefusedLabel ?? 'Понятно',
          onFinal: () => {
            completeWalterOutcomeRefused(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'isaakStrange':
        showActingDialog(container, {
          lines: def.lines.isaakStrange ?? [],
          finalLabel: def.lines.isaakStrangeFinishLabel ?? 'Понятно',
          onFinal: () => {
            completeIsaakStrange(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'isaakTalk':
        showStaffDialog(def, {
          lines: def.lines.isaakTalk ?? [],
          finalLabel: def.lines.isaakTalkFinishLabel ?? 'Хорошо',
          onFinal: () => {
            completeIsaakTalk(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'isaakMeasures':
        showActingDialog(container, {
          lines: def.lines.isaakMeasures ?? [],
          finalLabel: def.lines.isaakActLabel ?? 'Принять меры',
          choices: [
            {
              label: def.lines.isaakActLabel ?? 'Принять меры',
              onSelect: () => {
                chooseIsaakMeasures(staffId, 'act')
                close()
              },
            },
            {
              label: def.lines.isaakPassLabel ?? 'Пустить на самотёк',
              onSelect: () => {
                chooseIsaakMeasures(staffId, 'pass')
                close()
              },
            },
          ],
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'isaakOutcomeHelp':
        showActingDialog(container, {
          lines: def.lines.isaakOutcomeHelp ?? [],
          finalLabel: def.lines.isaakOutcomeHelpLabel ?? 'Отлично',
          onFinal: () => {
            completeIsaakOutcomeHelp(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'isaakOutcomeFree':
        showActingDialog(container, {
          lines: def.lines.isaakOutcomeFree ?? [],
          finalLabel: def.lines.isaakOutcomeFreeLabel ?? 'Понятно',
          onFinal: () => {
            completeIsaakOutcomeFree(staffId)
            close()
          },
          onClose: close,
          deferDuringBoost: true,
        })
        return

      case 'suspicion':
        showActingDialog(container, {
          lines: def.lines.suspicion ?? [],
          finalLabel: def.lines.freeLabel ?? 'Пустить на самотёк',
          secondaryLabel: def.lines.reprimandLabel ?? 'Сделать выговор',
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
          lines:
            story.choice === 'reprimand'
              ? (def.lines.finaleReprimand ?? [])
              : (def.lines.finaleFree ?? []),
          finalLabel:
            story.choice === 'reprimand'
              ? (def.lines.finaleReprimandLabel ?? 'Понятно')
              : (def.lines.finaleFreeLabel ?? 'Отлично'),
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
