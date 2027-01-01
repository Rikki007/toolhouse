import type { ActingBranch, ActingBranchId, ActingTokenParam } from '../types/index.ts'

/** Доля пассивного дохода в оффлайне без прокачки «Производительности»: 40% */
export const ACTING_PERFORMANCE_BASE_RATE = 0.4

/** Прибавка к доле оффлайна за уровень «Производительности»: +2% */
export const ACTING_PERFORMANCE_STEP = 0.02

/** Потолок доли оффлайна: 100% — оффлайн не должен быть выгоднее онлайна */
export const ACTING_PERFORMANCE_MAX_RATE = 1

/** Базовое время накопления оффлайн-дохода: 1 час */
export const ACTING_DURATION_BASE_MS = 60 * 60 * 1000

/** Прибавка ко времени накопления за уровень «Продолжительности»: +6 минут */
export const ACTING_DURATION_STEP_MS = 6 * 60 * 1000

/** Потолок накопления оффлайн-дохода: 6 часов */
export const ACTING_DURATION_MAX_MS = 6 * 60 * 60 * 1000

/**
 * Базовое количество розыгрышей жетона за час оффлайна (без прокачки «Частоты»).
 * Один розыгрыш — это шанс получить жетон, а не гарантированная награда.
 */
export const ACTING_TOKEN_FREQUENCY_BASE = 1

/** Максимум розыгрышей жетона за час оффлайна */
export const ACTING_TOKEN_FREQUENCY_MAX = 6

/** Базовая вероятность выпадения жетона при розыгрыше, % */
export const ACTING_TOKEN_CHANCE_BASE = 25

/** Прибавка к вероятности выпадения жетона за уровень «Вероятности», % */
export const ACTING_TOKEN_CHANCE_STEP = 2.5

/** Максимальная вероятность выпадения жетона, % */
export const ACTING_TOKEN_CHANCE_MAX = 75

/**
 * Распределение цветов выпавшего жетона по уровню «Ценности», %.
 * Индекс массива — уровень параметра (0 — базовое распределение).
 * Порядок значений: [красный, зелёный, золотой].
 */
export const ACTING_TOKEN_DISTRIBUTION: Array<[number, number, number]> = [
  [60, 30, 10],
  [59, 30, 11],
  [58, 31, 11],
  [57, 31, 12],
  [56, 31, 13],
  [55, 32, 13],
  [54, 32, 14],
  [53, 32, 15],
  [52, 33, 15],
  [51, 33, 16],
  [50, 33, 17],
  [49, 34, 17],
  [48, 34, 18],
  [47, 34, 19],
  [46, 35, 19],
  [45, 35, 20],
]

/**
 * Шанс, что жетон, выпавший у И.О., окажется королевским, %.
 * Розыгрыш сначала решает, дать ли жетон, затем с этой вероятностью
 * вместо обычного жетона (по типу и цвету) выпадает королевский.
 */
export const ACTING_ROYAL_TOKEN_CHANCE = 5

/** Максимальные уровни трёх параметров навыка «Сбор жетонов» */
export const ACTING_TOKEN_MAX_LEVELS: Record<ActingTokenParam, number> = {
  frequency: ACTING_TOKEN_FREQUENCY_MAX - ACTING_TOKEN_FREQUENCY_BASE,
  chance: (ACTING_TOKEN_CHANCE_MAX - ACTING_TOKEN_CHANCE_BASE) / ACTING_TOKEN_CHANCE_STEP,
  value: ACTING_TOKEN_DISTRIBUTION.length - 1,
}

/** Множитель дохода ускорения без прокачки: ×2 */
export const ACTING_BOOST_MULTIPLIER_BASE = 2

/** Прибавка к множителю ускорения за уровень «Ускорения»: +0.2 */
export const ACTING_BOOST_MULTIPLIER_STEP = 0.2

/** Потолок множителя ускорения: ×4 */
export const ACTING_BOOST_MULTIPLIER_MAX = 4

/** Максимальный уровень каждого навыка */
export const ACTING_MAX_BRANCH_LEVELS: Record<ActingBranchId, number> = {
  // (100% - 40%) / 2% = 30 уровней
  performance: 30,
  // (6 ч - 1 ч) / 6 мин = 50 уровней
  duration: 50,
  // «Сбор жетонов» прокачивается тремя параметрами — сумма их максимумов
  tokens:
    ACTING_TOKEN_MAX_LEVELS.frequency +
    ACTING_TOKEN_MAX_LEVELS.chance +
    ACTING_TOKEN_MAX_LEVELS.value,
  // (×4 - ×2) / 0.2 = 10 уровней
  boost: (ACTING_BOOST_MULTIPLIER_MAX - ACTING_BOOST_MULTIPLIER_BASE) / ACTING_BOOST_MULTIPLIER_STEP,
}

/**
 * Максимальный уровень И.О.: один уровень даёт одно очко навыков,
 * поэтому потолок — сумма максимумов всех навыков плюс первый уровень.
 * Опыт выше этого уровня копить смысла нет: прокачивать больше нечего.
 */
export const ACTING_MAX_LEVEL: number =
  1 +
  ACTING_MAX_BRANCH_LEVELS.performance +
  ACTING_MAX_BRANCH_LEVELS.duration +
  ACTING_MAX_BRANCH_LEVELS.tokens +
  ACTING_MAX_BRANCH_LEVELS.boost

/**
 * Фиксированная цена первого уровня навыка (хаускоины).
 * Не зависит от пассивного дохода: игрок может менять состав смен и доход,
 * а цена навыков должна оставаться стабильной.
 */
export const ACTING_SKILL_COST_BASE = 45_000

/** Во сколько раз дорожает каждый следующий уровень до первого порога */
export const ACTING_SKILL_COST_MULTIPLIER = 1.3

/** Номер уровня, до которого (включительно) действует первый шаг роста */
export const ACTING_SKILL_COST_FIRST_STEP_LEVEL = 25

/** Во сколько раз дорожает каждый следующий уровень между порогами */
export const ACTING_SKILL_COST_MID_MULTIPLIER = 1.2

/** Номер уровня, до которого (включительно) действует второй шаг роста */
export const ACTING_SKILL_COST_MID_STEP_LEVEL = 40

/** Множитель роста цены после второго порога */
export const ACTING_SKILL_LATE_COST_MULTIPLIER = 1.1

/** Личные данные И.О. для карточки профиля */
export const ACTING_MANAGER_PROFILE = {
  name: 'Анастасия',
  role: 'Исполняющая обязанности управляющего складом',
  /** Краткое описание опыта и квалификации */
  bio: 'В складской логистике уже 7 лет. Два высших образования: логистика и управление персоналом.',
  /** Фраза персонажа в карточке профиля */
  quote: 'Пока Вас нет, склад под моим присмотром.',
}

/** Три навыка дерева развития И.О. */
export const ACTING_BRANCHES: ActingBranch[] = [
  {
    id: 'performance',
    label: 'Производительность',
    iconKey: 'departments',
    color: 'blue',
    description:
      'Какая доля пассивного дохода начисляется в оффлайне. Без прокачки — 40%, каждый уровень добавляет 2%. На 100% оффлайн-доход сравнивается с онлайн-доходом.',
  },
  {
    id: 'duration',
    label: 'Продолжительность',
    iconKey: 'acceleration',
    color: 'green',
    description:
      'Сколько времени оффлайн-доход продолжает копиться без игрока. Без прокачки — 1 час, каждый уровень добавляет 6 минут. Максимум — 6 часов.',
  },
  {
    id: 'tokens',
    label: 'Сбор жетонов',
    iconKey: 'lootboxTokenGold',
    color: 'purple',
    description:
      'Жетоны добываются розыгрышами. «Частота» — сколько розыгрышей происходит за час оффлайна, «Вероятность» — шанс, что розыгрыш даст жетон, «Ценность» — распределение выпавших жетонов по цветам. Тип жетона случаен: лутбокс, ускорение или улучшение персонала. Реже вместо обычного жетона выпадает королевский.',
  },
  {
    id: 'boost',
    label: 'Ускорение',
    iconKey: 'boost',
    color: 'orange',
    description:
      'Насколько усиливается доход во время ускорения склада. Без прокачки — ×2, каждый уровень добавляет ×0.2. Максимум — ×4: ускорение действует на пассивный доход и на доход от кликов.',
  },
]
