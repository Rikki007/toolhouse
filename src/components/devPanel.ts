import type { BranchChoiceKey, SkillBranchChoices } from '../types/index.ts'
import { BRANCH_GATES, branchAtLevel } from '../data/skillUnlocks.ts'
import { isLightPath, REGIME_SKILLS } from '../data/skillAnalysis.ts'
import type { EndingCourse } from '../data/skillAnalysis.ts'
import { levelFromXp, xpForLevel } from '../data/playerLevels.ts'
import { getState, updateState } from '../state/state.ts'
import { playSound } from '../state/audioManager.ts'
import { openEndingModal } from './skillAnalysis.ts'
import type { ModalHandle } from '../utils/modalFactory.ts'

/** Ось, к которой относится отдел */
type AxisGroup = 'business' | 'regime'

/** Открытая из панели концовка — закрываем предыдущую, чтобы окна не наслаивались */
let currentEnding: ModalHandle | null = null

/** К какой оси относится отдел */
function axisGroupOf(skillId: string): AxisGroup {
  return (REGIME_SKILLS as string[]).includes(skillId) ? 'regime' : 'business'
}

/** Нужно ли брать «мягкий» путь для очередного выбора отдела под заданный курс */
function wantsLightPath(group: AxisGroup, course: EndingCourse, index: number): boolean {
  switch (course) {
    case 'honestLiberal':
      return true
    case 'honestAuth':
      return group === 'business'
    case 'schemesLiberal':
      return group === 'regime'
    case 'schemesAuth':
      return false
    case 'balanced':
      // Чередование даёт ровно половину мягких и половину жёстких на каждой оси
      return index % 2 === 0
  }
}

/**
 * Собирает выборы веток по всем гейтам под заданный курс.
 * balanced даёт поровну решений на обеих осях — getEndingCourse вернёт «золотой путь».
 */
function buildBranchChoices(course: EndingCourse): SkillBranchChoices {
  const choices: SkillBranchChoices = {}
  const counters: Record<AxisGroup, number> = { business: 0, regime: 0 }

  for (const gate of BRANCH_GATES) {
    for (const skillId of gate.skillIds) {
      const options = branchAtLevel(skillId, gate.tier) ?? []
      const light = options.find((option) => isLightPath(option.path))
      const hard = options.find((option) => !isLightPath(option.path))

      const group = axisGroupOf(skillId)
      const wantLight = wantsLightPath(group, course, counters[group]++)
      const pick = wantLight ? light ?? hard : hard ?? light

      if (pick) choices[`${skillId}-${gate.tier}` as BranchChoiceKey] = pick.path
    }
  }

  return choices
}

/**
 * Уровень, до которого поднимаем игрока для теста.
 * Не опускаем текущий уровень: иначе пропадут уже полученные награды.
 */
function targetLevel(minLevel: number): number {
  return Math.max(levelFromXp(getState().xpMoney), minLevel)
}

/** Общие поля стейта, которые подавляют окна наград за уровни */
function levelFields(level: number) {
  return {
    xpMoney: Math.max(getState().xpMoney, xpForLevel(level)),
    lastPlayerLevel: level,
    lastRewardedLevel: level,
    seenPlayerLevel: level,
  }
}

/**
 * Готовит состояние для окна анализа указанного уровня:
 * закрывает развилки этого и предыдущих гейтов, прячет уже показанные окна.
 * Окно откроет наблюдатель startSkillAnalysisWatcher.
 */
function applyAnalysisTier(tier: number): void {
  const gate = BRANCH_GATES.find((item) => item.tier === tier)
  if (!gate) return

  const allChoices = buildBranchChoices('honestLiberal')
  const choices: SkillBranchChoices = {}
  const shown: number[] = []

  for (const item of BRANCH_GATES) {
    if (item.tier > tier) continue
    for (const skillId of item.skillIds) {
      const key = `${skillId}-${item.tier}` as BranchChoiceKey
      const path = allChoices[key]
      if (path) choices[key] = path
    }
    if (item.tier < tier) shown.push(item.tier)
  }

  updateState({
    branchChoices: choices,
    analysisShown: shown,
    endingAvailable: false,
    endingHintSeen: false,
    ...levelFields(targetLevel(gate.triggerLevel)),
  })
}

/** Заполняет все развилки под курс и открывает окно концовки */
function applyEnding(container: HTMLElement, course: EndingCourse): void {
  const finalTrigger = BRANCH_GATES.reduce((max, gate) => Math.max(max, gate.triggerLevel), 1)

  updateState({
    branchChoices: buildBranchChoices(course),
    analysisShown: BRANCH_GATES.map((gate) => gate.tier),
    endingAvailable: true,
    endingHintSeen: true,
    ...levelFields(targetLevel(finalTrigger)),
  })

  currentEnding?.close()
  // Тестовые концовки не отмечаются открытыми и не запускают outro/сброс прогресса
  currentEnding = openEndingModal(container, { skipOutro: true })
}

/** Возвращает стейт к состоянию без тестовых выборов */
function resetTestState(): void {
  currentEnding?.close()
  currentEnding = null
  updateState({
    branchChoices: {},
    analysisShown: [],
    endingAvailable: false,
    endingHintSeen: false,
  })
}

/**
 * Панель для ручного теста окон анализа развилок и концовок.
 * Монтируется только в dev-сборке или при ?dev в URL.
 */
export function renderDevPanel(container: HTMLElement): HTMLElement {
  const panel = document.createElement('div')
  panel.className = 'dev-panel'

  const toggle = document.createElement('button')
  toggle.type = 'button'
  toggle.className = 'dev-panel-toggle'
  toggle.textContent = 'DEV'
  panel.appendChild(toggle)

  const body = document.createElement('div')
  body.className = 'dev-panel-body'
  body.hidden = true
  panel.appendChild(body)

  toggle.addEventListener('click', () => {
    body.hidden = !body.hidden
    panel.classList.toggle('dev-panel-open', !body.hidden)
  })

  const makeButton = (text: string, onClick: () => void, modifier?: string): HTMLButtonElement => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = modifier ? `dev-panel-btn ${modifier}` : 'dev-panel-btn'
    btn.textContent = text
    btn.addEventListener('click', () => {
      playSound('click')
      onClick()
    })
    return btn
  }

  const addSection = (title: string, buttons: HTMLButtonElement[], stacked = false): void => {
    const section = document.createElement('div')
    section.className = 'dev-panel-section'

    const label = document.createElement('div')
    label.className = 'dev-panel-label'
    label.textContent = title
    section.appendChild(label)

    const row = document.createElement('div')
    row.className = stacked ? 'dev-panel-row dev-panel-row-stack' : 'dev-panel-row'
    for (const btn of buttons) row.appendChild(btn)
    section.appendChild(row)

    body.appendChild(section)
  }

  addSection(
    'Окно анализа развилок',
    BRANCH_GATES.map((gate) =>
      makeButton(`${gate.tier} ур.`, () => applyAnalysisTier(gate.tier)),
    ),
  )

  addSection(
    'Концовка',
    [
      makeButton('Честный · Либерализм', () => applyEnding(container, 'honestLiberal')),
      makeButton('Честный · Тоталитаризм', () => applyEnding(container, 'honestAuth')),
      makeButton('Схемы · Либерализм', () => applyEnding(container, 'schemesLiberal')),
      makeButton('Схемы · Тоталитаризм', () => applyEnding(container, 'schemesAuth')),
      makeButton('Золотой путь', () => applyEnding(container, 'balanced')),
    ],
    true,
  )

  addSection('Состояние', [makeButton('Сбросить выборы', resetTestState)])

  return panel
}
