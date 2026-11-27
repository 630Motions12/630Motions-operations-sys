const DAY_MS = 86_400_000;

export const isoDate = (date: Date): string => date.toISOString().slice(0, 10);

export function startOfWeek(value?: string | Date | null): string {
  const date = value instanceof Date ? new Date(value.getTime()) : value ? new Date(`${value}T00:00:00Z`) : new Date();
  if (Number.isNaN(date.getTime())) return startOfWeek();
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return isoDate(date);
}

export function endOfWeek(start: string): string {
  return isoDate(new Date(Date.parse(`${start}T00:00:00Z`) + 6 * DAY_MS));
}

export function currentWeekStart(): string {
  return startOfWeek(new Date());
}

export function workingWeekDates(start: string): string[] {
  return Array.from({ length: 5 }, (_, index) => isoDate(new Date(Date.parse(`${start}T00:00:00Z`) + index * DAY_MS)));
}
