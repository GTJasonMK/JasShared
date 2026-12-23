import { isCalendarDate, readContentDate } from "./content-common";

const DIARY_FILE_NAME_PATTERN = /^(\d{4}-\d{2}-\d{2})(?:-(\d{2})-(\d{2}))?(?:-(.+))?$/;

export interface DiaryNameInference {
  date: string;
  time: string;
  title: string;
}

export interface DiaryEntrySummaryLike {
  id: string;
  title: string;
  date: string;
  time: string;
  summary: string;
  tags: string[];
  mood?: string;
  weather?: string;
  location?: string;
}

export interface DiaryDaySummary {
  slug: string;
  title: string;
  date: string;
  summary: string;
  tags: string[];
  entryCount: number;
  mood?: string;
  weather?: string;
  location?: string;
}

function titleFromSlug(value: string): string {
  return value.replace(/[-_]+/g, " ").trim();
}

export function inferDiaryFromFileName(fileNameNoExt: string): DiaryNameInference | null {
  const match = fileNameNoExt.match(DIARY_FILE_NAME_PATTERN);
  if (!match) return null;

  const [, date, hour, minute, titleSlug] = match;
  if (!isCalendarDate(date)) return null;
  return {
    date,
    time: normalizeDiaryTime(hour && minute ? `${hour}:${minute}` : ""),
    title: titleSlug ? titleFromSlug(titleSlug) : date,
  };
}

export function resolveDiaryDate(metaDate?: string, inferredDate?: string): string {
  return readContentDate(metaDate) ?? readContentDate(inferredDate) ?? "";
}

export function normalizeDiaryTime(value: unknown): string {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error("time 必须为有效的 HH:MM 时间。");
  return value;
}

function sortDiaryEntriesByTimeAsc(a: DiaryEntrySummaryLike, b: DiaryEntrySummaryLike): number {
  if (a.time === b.time) return a.id.localeCompare(b.id);
  return a.time.localeCompare(b.time);
}

function summarizeDiaryDay(date: string, sortedEntries: readonly DiaryEntrySummaryLike[]): DiaryDaySummary {
  const latestEntry = sortedEntries[sortedEntries.length - 1];
  const reverseEntries = [...sortedEntries].reverse();

  return {
    slug: date,
    title: sortedEntries.length === 1 ? sortedEntries[0].title : `${date} 考研日志`,
    date,
    summary: latestEntry.summary || sortedEntries.map((entry) => entry.summary).find(Boolean) || "",
    tags: Array.from(new Set(sortedEntries.flatMap((entry) => entry.tags))).sort(),
    entryCount: sortedEntries.length,
    mood: latestEntry.mood || reverseEntries.map((entry) => entry.mood).find(Boolean),
    weather: latestEntry.weather || reverseEntries.map((entry) => entry.weather).find(Boolean),
    location: latestEntry.location || reverseEntries.map((entry) => entry.location).find(Boolean),
  };
}

export function groupDiaryEntries<T extends DiaryEntrySummaryLike & { error?: string }>(entries: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const group = groups.get(entry.date);
    if (group) group.push(entry); else groups.set(entry.date, [entry]);
  }
  return [...groups.entries()].map(([date, records]) => {
    const sorted = [...records].sort(sortDiaryEntriesByTimeAsc);
    return { ...summarizeDiaryDay(date, sorted), entries: sorted, error: [...new Set(sorted.map((entry) => entry.error).filter(Boolean))].join("\n") || undefined };
  }).sort((a, b) => b.date.localeCompare(a.date));
}
