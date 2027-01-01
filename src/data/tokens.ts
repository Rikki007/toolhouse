import type { TokenConfig } from '../types/index.ts'

/** Конфиги всех жетонов */
export const TOKENS: TokenConfig[] = [
  // Токены лутбоксов
  {
    id: 'lootboxTokenGold',
    label: 'Жетон лутбокса',
    description: 'Открывает 3 лутбокса',
    imageKey: 'lootboxTokenGold',
    kind: 'lootbox',
    color: 'gold',
    lootboxCount: 3,
  },
  {
    id: 'lootboxTokenGreen',
    label: 'Жетон лутбокса',
    description: 'Открывает 2 лутбокса',
    imageKey: 'lootboxTokenGreen',
    kind: 'lootbox',
    color: 'green',
    lootboxCount: 2,
  },
  {
    id: 'lootboxTokenRed',
    label: 'Жетон лутбокса',
    description: 'Открывает 1 лутбокс',
    imageKey: 'lootboxTokenRed',
    kind: 'lootbox',
    color: 'red',
    lootboxCount: 1,
  },
  // Токены ускорения
  {
    id: 'accelerationTokenGold',
    label: 'Жетон ускорения',
    description: '+90 секунд ускорения',
    imageKey: 'accelerationTokenGold',
    kind: 'acceleration',
    color: 'gold',
    boostDurationMs: 90_000,
  },
  {
    id: 'accelerationTokenGreen',
    label: 'Жетон ускорения',
    description: '+60 секунд ускорения',
    imageKey: 'accelerationTokenGreen',
    kind: 'acceleration',
    color: 'green',
    boostDurationMs: 60_000,
  },
  {
    id: 'accelerationTokenRed',
    label: 'Жетон ускорения',
    description: '+30 секунд ускорения',
    imageKey: 'accelerationTokenRed',
    kind: 'acceleration',
    color: 'red',
    boostDurationMs: 30_000,
  },
  // Токены прокачки скорости сотрудников
  {
    id: 'levelUpTokenGold',
    label: 'Жетон повышения уровня',
    description: '+3 звезды повышения',
    imageKey: 'levelUpTokenGold',
    kind: 'levelUp',
    color: 'gold',
    starCount: 3,
  },
  {
    id: 'levelUpTokenGreen',
    label: 'Жетон повышения уровня',
    description: '+2 звезды повышения',
    imageKey: 'levelUpTokenGreen',
    kind: 'levelUp',
    color: 'green',
    starCount: 2,
  },
  {
    id: 'levelUpTokenRed',
    label: 'Жетон повышения уровня',
    description: '+1 звезда повышения',
    imageKey: 'levelUpTokenRed',
    kind: 'levelUp',
    color: 'red',
    starCount: 1,
  },
  // Королевский жетон: единственный в своём роде, из лутбокса или розыгрыша И.О.
  {
    id: 'royalToken',
    label: 'Королевский жетон',
    description: '+50% опыта текущего уровня И.О.',
    imageKey: 'royalToken',
    kind: 'actingXp',
    color: 'gold',
    actingXpPercent: 50,
  },
]
