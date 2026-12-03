// Birthdays are stored as "MM-DD" (no year). Dates here use the viewer's local time.
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Same rules as server/src/auth.ts: a real month/day (Feb 29 allowed), or null. */
export function normalizeBirthday(raw: unknown) {
  const m = /^(\d{2})-(\d{2})$/.exec(String(raw ?? ''))
  if (!m) return null
  const daysIn = DAYS_IN[Number(m[1]) - 1]
  return daysIn && Number(m[2]) >= 1 && Number(m[2]) <= daysIn ? m[0] : null
}
export const daysInMonth = (month: number) => DAYS_IN[month - 1] ?? 31
export const toMMDD = (month: number, day: number) => `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
export const mmddFromDate = (d: Date) => toMMDD(d.getMonth() + 1, d.getDate())

/** "March 4" */
export function formatBirthday(mmdd: string) {
  const [m, d] = mmdd.split('-').map(Number)
  return `${MONTHS[m - 1]} ${d}`
}

/** Days until the next birthday (0 = today). Feb 29 birthdays fall on Feb 28 in other years. */
export function daysUntil(mmdd: string, from = new Date()) {
  const [m, d] = mmdd.split('-').map(Number)
  const today = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  for (const y of [today.getFullYear(), today.getFullYear() + 1]) {
    let next = new Date(y, m - 1, d)
    if (next.getMonth() !== m - 1) next = new Date(y, 1, 28)
    if (next >= today) return Math.round((next.getTime() - today.getTime()) / 86400_000)
  }
  return 365
}
export const isBirthdayToday = (mmdd: string | null | undefined) => !!mmdd && daysUntil(mmdd) === 0

/** "today", "tomorrow", "in 5 days" */
export function whenLabel(days: number) {
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`
}
