const moneyFormatter = new Intl.NumberFormat('en-UG', {
  style: 'currency',
  currency: 'UGX',
  maximumFractionDigits: 0,
});

const compactFormatter = new Intl.NumberFormat('en-UG', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function formatMoney(value: unknown, currency = 'UGX', compact = false): string {
  const amount = Number(value ?? 0);
  if (!Number.isFinite(amount)) return '—';
  const code = String(currency ?? 'UGX').trim().toUpperCase() || 'UGX';
  if (compact) return `${code} ${compactFormatter.format(amount)}`;
  if (code === 'UGX') return moneyFormatter.format(amount).replace('UGX', 'UGX ').replace(/\s+/g, ' ').trim();
  try {
    return new Intl.NumberFormat('en-UG', { style: 'currency', currency: code }).format(amount);
  } catch {
    return `${code} ${new Intl.NumberFormat('en-UG', { maximumFractionDigits: 2 }).format(amount)}`;
  }
}

export function formatNumber(value: unknown): string {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? new Intl.NumberFormat('en-UG').format(number) : '—';
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}

export function parseDate(value: unknown): Date | null {
  if (!value) return null;
  const text = String(value).trim();
  const mysqlDateTime = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?(Z|[+-]\d{2}:?\d{2})?$/);
  if (mysqlDateTime) {
    const [, yearText, monthText, dayText, hourText, minuteText, secondText = '00', fraction, zone] = mysqlDateTime;
    const year = Number(yearText);
    const month = Number(monthText);
    const day = Number(dayText);
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const second = Number(secondText);
    if (!isValidCalendarDate(year, month, day) || hour > 23 || minute > 59 || second > 59) return null;
    const milliseconds = fraction ? `.${fraction.padEnd(3, '0').slice(0, 3)}` : '';
    const normalizedZone = zone && zone.length === 5 ? `${zone.slice(0, 3)}:${zone.slice(3)}` : zone ?? '';
    const normalized = `${yearText}-${monthText}-${dayText}T${hourText}:${minuteText}:${secondText}${milliseconds}${normalizedZone}`;
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const [year, month, day] = text.split('-').map(Number);
    if (!isValidCalendarDate(year, month, day)) return null;
    const date = new Date(`${text}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: unknown, fallback = '—'): string {
  const text = String(value ?? '').trim();
  const calendarDate = text.match(/^(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?)?$/)?.[1];
  const date = parseDate(calendarDate ?? value);
  if (!date) return fallback;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatDateTime(value: unknown, fallback = '—'): string {
  const date = parseDate(value);
  if (!date) return fallback;
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatMonth(value: unknown, fallback = '—'): string {
  if (!value) return fallback;
  const date = parseDate(`${String(value).slice(0, 7)}-01`);
  if (!date) return fallback;
  return date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function formatTime(value: unknown, fallback = '—'): string {
  if (!value) return fallback;
  const match = String(value).match(/^(\d{2}):(\d{2})/);
  return match ? `${match[1]}:${match[2]}` : fallback;
}

export function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function startOfWeekISO(value: string = todayISO()): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return startOfWeekISO(todayISO());
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

export function addWeeksISO(value: string, weeks: number): string {
  return addDaysISO(startOfWeekISO(value), weeks * 7);
}

export function formatWeekRange(start: string, fallback = '—'): string {
  const from = formatDate(start, fallback);
  const end = formatDate(addDaysISO(start, 6), fallback);
  return from === fallback ? fallback : `${from} – ${end}`;
}

export function addDaysISO(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function daysBetween(start: string, end: string): number {
  const from = Date.parse(`${start}T00:00:00Z`);
  const to = Date.parse(`${end}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return 0;
  return Math.floor((to - from) / 86_400_000) + 1;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export type Tone = 'gold' | 'green' | 'red' | 'amber' | 'blue' | 'slate' | 'purple';

const STATUS_TONES: Record<string, Tone> = {
  active: 'green',
  approved: 'green',
  paid: 'green',
  completed: 'green',
  returned: 'green',
  present: 'green',
  accepted: 'green',
  available: 'green',
  converted: 'purple',
  sent: 'blue',
  'in progress': 'blue',
  issued: 'blue',
  remote: 'blue',
  contract: 'blue',
  new: 'blue',
  pending: 'amber',
  'pending approval': 'amber',
  'part-paid': 'amber',
  reserved: 'amber',
  late: 'amber',
  'on leave': 'amber',
  'on hold': 'amber',
  draft: 'slate',
  planning: 'slate',
  inactive: 'slate',
  expired: 'slate',
  cancelled: 'slate',
  void: 'slate',
  rejected: 'red',
  overdue: 'red',
  absent: 'red',
  blocked: 'red',
  damaged: 'red',
  'needs repair': 'amber',
  'under repair': 'amber',
  retired: 'slate',
  'in use': 'blue',
  critical: 'red',
  high: 'amber',
  medium: 'blue',
  low: 'slate',
};

export function statusTone(status: unknown): Tone {
  return STATUS_TONES[String(status ?? '').toLowerCase()] ?? 'slate';
}

export function titleCase(value: unknown): string {
  return String(value ?? '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function percent(value: unknown): number {
  const number = Number(value ?? 0);
  return Math.max(0, Math.min(100, Math.round(Number.isFinite(number) ? number : 0)));
}
