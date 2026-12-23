export type SurveyFilters = Record<string, string>;
export type SurveyCounts = Record<string, number>;
export type SurveyOpenAnswer = {
  id: string;
  submitted_at: string;
  other: Record<string, string>;
  suggestion: string;
};
export type SurveyResultsData = {
  total: number;
  matched: number;
  counts: Record<string, SurveyCounts>;
  sources: string[];
  openTotal: number;
  openAnswers: SurveyOpenAnswer[];
};
export type SurveySlice = {
  id: string;
  submitted_at: string;
  city: string;
  state: string;
  source?: string;
  answers?: Record<string, string[]>;
};
export type SurveyPeriod = 'day' | 'week' | 'month';

export const surveyNumber = new Intl.NumberFormat('pt-BR');
export const surveyPercent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const byBrazilDate = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function surveyShare(count: number, sample: number) {
  return sample ? count / sample : 0;
}

export function surveySortedEntries(options: readonly string[], counts: SurveyCounts = {}, ranked = false) {
  const entries = options.map(label => ({ label, count: counts[label] ?? 0 }));
  return ranked ? entries.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR')) : entries;
}

export function surveyHighlights({ counts, matched }: SurveyResultsData) {
  function leading(id: string) {
    const entries = surveySortedEntries(Object.keys(counts[id] || {}), counts[id], true);
    const top = entries[0]?.count;
    return top ? {
      labels: entries.filter(item => item.count === top).map(item => item.label),
      count: top,
    } : null;
  }

  return {
    age: leading('age'),
    books: leading('books'),
    kindle: counts.kindle?.Sim ?? 0,
    referral: Object.entries(counts.referral || {}).reduce(
      (sum, [option, count]) => option.startsWith('Sim,') ? sum + count : sum, 0,
    ),
    available: matched > 0,
  };
}

export function surveyMatches(row: SurveySlice, filters: SurveyFilters) {
  return Object.entries(filters).every(([key, value]) => {
    if (!value) return true;
    if (key === 'city') return row.city.toLowerCase() === value.trim().toLowerCase();
    if (key === 'state') return row.state === value;
    if (key === 'source') return row.source === value;
    return row.answers?.[key]?.includes(value) ?? false;
  });
}

export function surveyCityCounts(rows: SurveySlice[]) {
  const cities = new Map<string, { label: string; count: number }>();
  for (const { city, state } of rows) {
    const label = city.trim().replace(/\s+/g, ' ');
    if (!label) continue;
    const key = (label + '\u0000' + state).toLowerCase();
    const entry = cities.get(key);
    if (entry) entry.count += 1;
    else cities.set(key, { label: state ? label + ' · ' + state : label, count: 1 });
  }
  return Object.fromEntries([...cities.values()].map(({ label, count }) => [label, count]));
}

export function surveySeries(rows: SurveySlice[], period: SurveyPeriod) {
  const buckets = new Map<string, number>();
  for (const row of rows) {
    const parts = Object.fromEntries(byBrazilDate.formatToParts(new Date(row.submitted_at)).map(part => [part.type, part.value]));
    const date = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
    if (period === 'month') date.setUTCDate(1);
    if (period === 'week') date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
    const key = date.toISOString().slice(0, 10);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  if (!buckets.size) return [];
  const days = [...buckets.keys()].sort();
  const first = new Date(days[0] + 'T00:00:00Z');
  const last = new Date(days[days.length - 1] + 'T00:00:00Z');
  const series = [];
  for (const day = first; day <= last;) {
    const key = day.toISOString().slice(0, 10);
    series.push({ date: key, count: buckets.get(key) ?? 0 });
    if (period === 'month') day.setUTCMonth(day.getUTCMonth() + 1);
    else day.setUTCDate(day.getUTCDate() + (period === 'week' ? 7 : 1));
  }
  return series;
}

export function surveySearchText(input: string) {
  return input.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}
