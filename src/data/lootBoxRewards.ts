/** Типы наград лутбокса */
export type LootBoxRewardType = 'money'  | 'staff' | 'rigging' | 'token' | 'none'

/** Награда: деньги */
export interface MoneyReward {
  type: 'money'
  amount: number // сумма денег
}

/** Награда: персонал */
export interface StaffReward {
  type: 'staff'
  id: string // ID из data/staff.ts (picker_01, reachtruck_01 и т.д.)
}

/** Награда: снаряжение (заглушка, пока нет продуманной системы) */
export interface EquipmentItemReward {
  type: 'equipment_item'
  id: string // будущий ID снаряжения
}

/** Награда: снаряжение (rigging) */
export interface RiggingReward {
  type: 'rigging'
  id: string
}

/** Награда: жетон */
export interface TokenReward {
  type: 'token'
  id: string // ID из data/tokens.ts (lootboxTokenGold, accelerationTokenRed и т.д.)
}

/**
 * Награда: пусто. Не выпадает ни из одной таблицы, оставлена как аварийный
 * вариант: на неё опирается отрисовка модалки, если таблица оказалась пустой.
 */
export interface NoneReward {
  type: 'none'
}

/** Все типы наград объединены */
export type LootBoxReward = MoneyReward | StaffReward | RiggingReward | TokenReward | NoneReward

/** Конфигурация выпадения — награда + вероятность (вес) */
export interface LootBoxDropConfig {
  reward: LootBoxReward
  weight: number // чем больше число, тем выше шанс выпадения
  /**
   * Минимальный уровень игрока, с которого награда попадает в пул.
   * Если не задан — считается по весу: редкие вещи (вес ниже порога)
   * открываются позже, обычные доступны с первого уровня.
   */
  minLevel?: number
}

/** Вес, ниже которого награда считается редкой и открывается не сразу */
export const LOOTBOX_RARE_WEIGHT_THRESHOLD = 5

/** Уровень игрока, с которого доступны редкие награды (вес ниже порога) */
export const LOOTBOX_RARE_DROP_MIN_LEVEL = 8

/** Уровень игрока, с которого доступны легендарные сотрудники */
export const LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL = 10

/**
 * Минимальный уровень игрока для конкретной награды.
 * Явный minLevel важнее правила по весу.
 */
export function getDropMinLevel(drop: LootBoxDropConfig): number {
  if (drop.minLevel !== undefined) return drop.minLevel
  return drop.weight < LOOTBOX_RARE_WEIGHT_THRESHOLD ? LOOTBOX_RARE_DROP_MIN_LEVEL : 1
}

/**
 * Единая таблица всех наград с весами.
 * Используется и лутбоксами, и наградами за уровень.
 * Награды с minLevel (и редкие с весом ниже порога) выпадают только
 * с соответствующего уровня игрока — см. getDropMinLevel.
 */
export const LOOTBOX_DROPS: LootBoxDropConfig[] = [
  // --- Персонал сборщики: обычные ---
  { reward: { type: 'staff', id: 'picker_19' }, weight: 5 },
  { reward: { type: 'staff', id: 'picker_28' }, weight: 5 },
  { reward: { type: 'staff', id: 'picker_29' }, weight: 5 },
  { reward: { type: 'staff', id: 'picker_30' }, weight: 5 },

  // --- Персонал сборщики: легендарные (500000, 10★) ---
  { reward: { type: 'staff', id: 'picker_23' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_24' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_25' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_26' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_27' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_31' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_32' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_33' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_34' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_35' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_36' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_37' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'picker_38' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },

  // --- Персонал водители: легендарные (500000, 10★) ---
  { reward: { type: 'staff', id: 'reachtruck_18' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_19' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_20' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_21' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_22' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_23' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_24' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_25' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_26' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_27' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_28' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_29' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_30' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_31' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_32' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },
  { reward: { type: 'staff', id: 'reachtruck_33' }, weight: 3, minLevel: LOOTBOX_LEGENDARY_STAFF_MIN_LEVEL },

  // --- Снаряжение: веса по редкости (слабое падает чаще, сильное — реже) ---
  // Каски: factor 1.25–1.3 обычные, 1.5 — золотая
  { reward: { type: 'rigging', id: 'helmet_01' }, weight: 8 },
  { reward: { type: 'rigging', id: 'helmet_02' }, weight: 8 },
  { reward: { type: 'rigging', id: 'helmet_03' }, weight: 7 },
  { reward: { type: 'rigging', id: 'helmet_04' }, weight: 5 },
  { reward: { type: 'rigging', id: 'helmet_05' }, weight: 5 },
  { reward: { type: 'rigging', id: 'helmet_06' }, weight: 2 },
  { reward: { type: 'rigging', id: 'helmet_07' }, weight: 4 },
  { reward: { type: 'rigging', id: 'helmet_08' }, weight: 5 },
  { reward: { type: 'rigging', id: 'helmet_09' }, weight: 5 },
  { reward: { type: 'rigging', id: 'helmet_10' }, weight: 4 },
  { reward: { type: 'rigging', id: 'helmet_12' }, weight: 4 },
  { reward: { type: 'rigging', id: 'helmet_13' }, weight: 5 },

  // Одежда: жилеты слабые (частые), куртки крепкие, золотая — редкая
  { reward: { type: 'rigging', id: 'closes_01' }, weight: 8 },
  { reward: { type: 'rigging', id: 'closes_02' }, weight: 8 },
  { reward: { type: 'rigging', id: 'closes_03' }, weight: 7 },
  { reward: { type: 'rigging', id: 'closes_04' }, weight: 2 },
  { reward: { type: 'rigging', id: 'closes_05' }, weight: 4 },
  { reward: { type: 'rigging', id: 'closes_07' }, weight: 4 },
  { reward: { type: 'rigging', id: 'closes_08' }, weight: 8 },
  { reward: { type: 'rigging', id: 'closes_09' }, weight: 7 },
  { reward: { type: 'rigging', id: 'closes_10' }, weight: 6 },
  { reward: { type: 'rigging', id: 'closes_11' }, weight: 5 },
  { reward: { type: 'rigging', id: 'closes_12' }, weight: 5 },

  // Терминалы: самые дорогие и сильные предметы — падают реже всего
  { reward: { type: 'rigging', id: 'ted_01' }, weight: 8 },
  { reward: { type: 'rigging', id: 'ted_02' }, weight: 8},
  { reward: { type: 'rigging', id: 'ted_03' }, weight: 7 },
  { reward: { type: 'rigging', id: 'ted_04' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_05' }, weight: 6 },
  { reward: { type: 'rigging', id: 'ted_06' }, weight: 4 },
  { reward: { type: 'rigging', id: 'ted_07' }, weight: 5 },
  { reward: { type: 'rigging', id: 'ted_08' }, weight: 2 },
  { reward: { type: 'rigging', id: 'ted_09' }, weight: 8 },
  { reward: { type: 'rigging', id: 'ted_10' }, weight: 8 },
  { reward: { type: 'rigging', id: 'ted_11' }, weight: 8 },

  // --- Персонажное снаряжение (лутбокс) ---
  // Шлемы персонажей
  { reward: { type: 'rigging', id: 'helmet_isaak' }, weight: 1 },
  { reward: { type: 'rigging', id: 'helmet_gordon' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_john117' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_witcher' }, weight: 1 },
  { reward: { type: 'rigging', id: 'helmet_kratos' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_predator' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_terminator' }, weight: 1 },
  { reward: { type: 'rigging', id: 'helmet_shepard' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_stalker' }, weight: 1 },
  { reward: { type: 'rigging', id: 'helmet_doom' }, weight: 1 },
  { reward: { type: 'rigging', id: 'helmet_santa' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_verstappen' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_avatar' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_rembo' }, weight: 1 },
  { reward: { type: 'rigging', id: 'helmet_butcher' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_vader' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_prophet' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_subziro' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_scorpion' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_soldierBoy' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_srHartman' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_rick' }, weight: 1 },
  { reward: { type: 'rigging', id: 'helmet_rust' }, weight: 1 },
  { reward: { type: 'rigging', id: 'helmet_sparrow' }, weight: 1 },
  { reward: { type: 'rigging', id: 'helmet_arthas' }, weight: 3 },
  { reward: { type: 'rigging', id: 'helmet_white' }, weight: 1 },

  // Куртки персонажей
  { reward: { type: 'rigging', id: 'closes_isaak' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_gordon' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_john117' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_witcher' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_kratos' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_predator' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_terminator' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_shepard' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_stalker' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_doom' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_santa' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_verstappen' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_avatar' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_rembo' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_butcher' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_vader' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_prophet' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_subziro' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_scorpion' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_soldierBoy' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_homelander' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_trevor' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_srHartman' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_rick' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_rust' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_sparrow' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_arthas' }, weight: 3 },
  { reward: { type: 'rigging', id: 'closes_white' }, weight: 1 },
  { reward: { type: 'rigging', id: 'closes_wick' }, weight: 1 },

  // Терминалы персонажей (редкие)
  { reward: { type: 'rigging', id: 'ted_isaak' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_gordon' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_john117' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_witcher' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_kratos' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_predator' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_terminator' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_shepard' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_stalker_omega' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_stalker_taiga' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_stalker_veles' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_stalker_otklik' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_doom' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_santa' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_verstappen' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_avatar' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_rembo' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_butcher' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_vader' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_prophet' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_subziro' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_scorpion' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_soldierBoy' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_trevor' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_rick' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_rust' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_sparrow' }, weight: 1 },
  { reward: { type: 'rigging', id: 'ted_arthas' }, weight: 3 },
  { reward: { type: 'rigging', id: 'ted_wick' }, weight: 1 },

  // --- Жетоны ---
  { reward: { type: 'token', id: 'lootboxTokenGold' }, weight: 4 },
  { reward: { type: 'token', id: 'lootboxTokenGreen' }, weight: 7 },
  { reward: { type: 'token', id: 'lootboxTokenRed' }, weight: 8 },
  { reward: { type: 'token', id: 'accelerationTokenGold' }, weight: 4 },
  { reward: { type: 'token', id: 'accelerationTokenGreen' }, weight: 7 },
  { reward: { type: 'token', id: 'accelerationTokenRed' }, weight: 8 },
  { reward: { type: 'token', id: 'levelUpTokenGold' }, weight: 4 },
  { reward: { type: 'token', id: 'levelUpTokenGreen' }, weight: 7 },
  { reward: { type: 'token', id: 'levelUpTokenRed' }, weight: 8 },
  // Королевский жетон: также добывается розыгрышами И.О.
  { reward: { type: 'token', id: 'royalToken' }, weight: 5 },

]

/** Выбрать награду из таблицы по весам */
function pickWeightedDrop(
  drops: LootBoxDropConfig[],
  playerLevel: number,
  excludedStaffIds?: readonly string[],
): LootBoxReward {
  const excluded = new Set(excludedStaffIds ?? [])
  // Сотрудники, навсегда покинувшие склад, больше не выпадают
  const baseDrops = drops.filter(
    (drop) => !(drop.reward.type === 'staff' && excluded.has(drop.reward.id)),
  )

  // В пул попадают только награды, доступные на текущем уровне игрока
  const available = baseDrops.filter((drop) => getDropMinLevel(drop) <= playerLevel)
  const pool =
    available.length > 0 ? available : baseDrops.filter((drop) => getDropMinLevel(drop) <= 1)

  // Считаем общий вес
  const totalWeight = pool.reduce((sum, drop) => sum + drop.weight, 0)

  // Выбираем случайное число
  let random = Math.random() * totalWeight

  // Проходим по списку и находим, в какой диапазон попало число
  for (const drop of pool) {
    random -= drop.weight
    if (random <= 0) {
      return drop.reward
    }
  }

  // На всякий случай возвращаем последнюю награду
  return pool[pool.length - 1].reward
}

/**
 * Получить случайную награду лутбокса на основе весов.
 * @param playerLevel — уровень игрока: легендарные сотрудники и редкие вещи
 * открываются только с определённого уровня.
 * @param excludedStaffIds — сотрудники, которые больше не должны выпадать
 */
export function getRandomLootBoxReward(
  playerLevel: number,
  excludedStaffIds?: readonly string[],
): LootBoxReward {
  return pickWeightedDrop(LOOTBOX_DROPS, playerLevel, excludedStaffIds)
}

/** Получить случайную награду за уровень (учитывает уровень игрока) */
export function getRandomLevelReward(
  playerLevel: number,
  excludedStaffIds?: readonly string[],
): LootBoxReward {
  return pickWeightedDrop(LOOTBOX_DROPS, playerLevel, excludedStaffIds)
}
