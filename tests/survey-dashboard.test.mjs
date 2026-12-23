import assert from 'node:assert/strict';
import { test } from 'node:test';
import { surveyCityCounts, surveyHighlights, surveyMatches, surveySearchText, surveySeries, surveyShare, surveySortedEntries } from '../src/features/survey/surveyDashboardData.ts';

test('dashboard indicators use the filtered sample and preserve ties and optional answers', () => {
  const highlights = surveyHighlights({
    matched: 5,
    counts: {
      age: { '25 a 29': 2, '30 a 39': 2 },
      books: { '1 a 2': 1, '3 a 5': 3 },
      kindle: { Sim: 2, 'Assino ocasionalmente': 1 },
      referral: { 'Sim, várias vezes!': 2, 'Sim, uma vez': 1, 'Ainda não': 2 },
    },
  });
  assert.deepEqual(highlights.age, { labels: ['25 a 29', '30 a 39'], count: 2 });
  assert.equal(highlights.books.labels[0], '3 a 5');
  assert.equal(surveyShare(highlights.kindle, 5), .4);
  assert.equal(surveyShare(highlights.referral, 5), .6);
  assert.equal(surveyHighlights({ matched: 0, counts: {} }).available, false);
  assert.equal(surveyShare(0, 0), 0);
  assert.deepEqual(surveySortedEntries(['Outros', 'Drama', 'Terror'], { Drama: 1, Terror: 2 }, true)
    .map(entry => [entry.label, entry.count]), [['Terror', 2], ['Drama', 1], ['Outros', 0]]);
});

test('trends include zero-count buckets and use the same time zone as the admin', () => {
  const rows = ['2026-12-24T02:30:00Z', '2026-12-25T03:00:00Z', '2027-01-05T03:00:00Z']
    .map(submitted_at => ({ submitted_at }));
  assert.deepEqual(surveySeries(rows.slice(0, 2), 'day'), [
    { date: '2026-12-23', count: 1 }, { date: '2026-12-24', count: 0 }, { date: '2026-12-25', count: 1 },
  ]);
  assert.deepEqual(surveySeries(rows, 'week'), [
    { date: '2026-12-21', count: 2 }, { date: '2026-12-28', count: 0 }, { date: '2027-01-04', count: 1 },
  ]);
  assert.deepEqual(surveySeries(rows, 'month'), [
    { date: '2026-12-01', count: 2 }, { date: '2027-01-01', count: 1 },
  ]);
  assert.deepEqual(surveySeries([], 'day'), []);
});

test('dashboard metadata respects all active filters and distinguishes same-name cities', () => {
  const first = { city: 'Palmas', state: 'Paraná', source: 'instagram', answers: { genres: ['Drama', 'Terror'], spending: ['Até R$ 50'] } };
  const second = { city: 'Palmas', state: 'Tocantins', source: 'tiktok', answers: { genres: ['Terror'] } };
  const filters = { city: ' palmas ', genres: 'Terror', state: 'Paraná', source: 'instagram', spending: 'Até R$ 50' };
  assert.equal(surveyMatches(first, filters), true);
  assert.equal(surveyMatches(second, filters), false);
  assert.equal(surveyMatches(first, { ...filters, city: 'Palma' }), false);
  assert.equal(surveyMatches(first, { ...filters, spending: '' }), true);
  assert.deepEqual(surveyCityCounts([
    first, second, { ...first, city: 'PALMAS' }, { ...first, city: '' },
  ]), { 'Palmas · Paraná': 2, 'Palmas · Tocantins': 1 });
  assert.equal(surveySearchText('  FICÇÃO científica '), 'ficcao cientifica');
});
