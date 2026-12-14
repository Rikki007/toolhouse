/** Временное падение производительности сотрудника */
export interface StaffDebuff {
  /** Множитель к KPI: 0.5 — вдвое меньше обычного */
  factor: number
  /** Когда эффект заканчивается (Unix-время, мс) */
  until: number
}

/** Падение производительности: staffId → эффект */
export type StaffDebuffs = Record<string, StaffDebuff>
