const WEEKDAY_NAMES_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseIsoDateLocal(isoDate: string): Date {
  const [yStr, mStr, dStr] = isoDate.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function addCalendarDays(isoDate: string, deltaDays: number): string {
  const dt = parseIsoDateLocal(isoDate);
  dt.setDate(dt.getDate() + deltaDays);
  return toIsoDate(dt);
}

export function getDayOfWeekIndex(isoDate: string): number {
  return parseIsoDateLocal(isoDate).getDay();
}

export function getKoreanWeekdayShort(isoDate: string): string {
  return WEEKDAY_NAMES_KO[getDayOfWeekIndex(isoDate)] ?? "";
}

/**
 * Returns the Monday (`YYYY-MM-DD`) of the ISO week containing `isoDate`.
 */
export function getMondayOfWeek(isoDate: string): string {
  const dow = getDayOfWeekIndex(isoDate); // 0=Sun..6=Sat
  const offsetToMonday = dow === 0 ? -6 : 1 - dow;
  return addCalendarDays(isoDate, offsetToMonday);
}

export function formatKoreanDateHeader(isoDate: string): string {
  const dt = parseIsoDateLocal(isoDate);
  const month = dt.getMonth() + 1;
  const day = dt.getDate();
  const dow = WEEKDAY_NAMES_KO[dt.getDay()] ?? "";
  return `${month}월 ${day}일 ${dow}요일`;
}

export function formatShortMonthDay(isoDate: string): string {
  const [, mStr = "", dStr = ""] = isoDate.split("-");
  return `${Number(mStr)}.${dStr}`;
}

export function formatClockTime(
  isoTimestamp: string | null | undefined,
): string | null {
  if (!isoTimestamp) return null;
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return null;
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatDuration(totalSec: number): string {
  const clamped = Math.max(0, Math.round(totalSec));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatDurationCompact(totalSec: number): string {
  const clamped = Math.max(0, Math.round(totalSec));
  if (clamped <= 0) return "0초";
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;

  if (hours > 0) {
    return minutes > 0 ? `${hours}시간 ${minutes}분` : `${hours}시간`;
  }
  if (minutes > 0) {
    return seconds > 0 ? `${minutes}분 ${seconds}초` : `${minutes}분`;
  }
  return `${seconds}초`;
}

export function calculatePaceSecPerKm(
  distanceKm: number,
  durationSec: number,
): number {
  if (distanceKm <= 0 || durationSec <= 0) return 0;
  return Math.max(1, Math.min(3600, Math.round(durationSec / distanceKm)));
}

export function formatPace(paceSecKm: number): string {
  const clamped = Math.max(0, Math.round(paceSecKm));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}'${String(s).padStart(2, "0")}"/km`;
}

export function formatPaceDelta(deltaSecKm: number): string {
  const rounded = Math.round(deltaSecKm);
  if (rounded === 0) return "페이스 동일";
  const abs = Math.abs(rounded);
  const m = Math.floor(abs / 60);
  const s = abs % 60;
  const sign = rounded < 0 ? "-" : "+";
  return `${sign}${m}'${String(s).padStart(2, "0")}"/km`;
}

export interface CalendarCell {
  date: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

/**
 * Generates a Monday-first calendar grid covering the given `year` and `monthIndex0` (0..11).
 */
export function getMonthCalendarGrid(
  year: number,
  monthIndex0: number,
): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex0, 1, 12, 0, 0, 0);
  const lastOfMonth = new Date(year, monthIndex0 + 1, 0, 12, 0, 0, 0);
  const firstIso = toIsoDate(firstOfMonth);
  const lastIso = toIsoDate(lastOfMonth);

  const gridStart = getMondayOfWeek(firstIso);
  const lastDow = getDayOfWeekIndex(lastIso);
  const offsetToSunday = lastDow === 0 ? 0 : 7 - lastDow;
  const gridEnd = addCalendarDays(lastIso, offsetToSunday);

  const cells: CalendarCell[] = [];
  let cursor = gridStart;
  while (cursor <= gridEnd) {
    const dt = parseIsoDateLocal(cursor);
    cells.push({
      date: cursor,
      dayNumber: dt.getDate(),
      inCurrentMonth:
        dt.getFullYear() === year && dt.getMonth() === monthIndex0,
    });
    cursor = addCalendarDays(cursor, 1);
  }
  return cells;
}
