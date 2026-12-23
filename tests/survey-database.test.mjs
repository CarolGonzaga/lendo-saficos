import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { choiceQuestions } from '../src/features/survey/questions.ts';
import { sourceLabel, surveySource } from '../src/features/survey/source.ts';
import { surveyCsvCell } from '../src/features/survey/reportFormatting.ts';

test('survey CSV quotes free text and neutralizes spreadsheet formulas', () => {
  assert.equal(surveyCsvCell('Uma, "resposta"\ncom linhas'), '"Uma, ""resposta""\ncom linhas"');
  assert.equal(surveyCsvCell('  =1+2'), "\"'  =1+2\"");
  assert.equal(surveyCsvCell('2027-03-01T15:03:00.000Z'), '"2027-03-01T15:03:00.000Z"');
});

test('survey reads and normalizes campaign sources without storing the URL', () => {
  assert.equal(surveySource('?utm_source=Twitter&utm_campaign=pesquisa'), 'x');
  assert.equal(surveySource('?origem=WhatsApp'), 'whatsapp');
  assert.equal(surveySource('?source=TikTok'), 'tiktok');
  assert.equal(surveySource('?utm_source=nome%40exemplo.com'), '');
  assert.equal(surveySource('?utm_campaign=pesquisa'), '');
  assert.equal(sourceLabel('instagram'), 'Instagram');
});

test('survey validates answers, accepts anonymous submissions and protects results', async () => {
  const pg = new PGlite();
  const query = async (sql, params = []) => (await pg.query(sql, params)).rows;
  const submit = async submission => (await query(
    'select public.submit_audience_survey_2027($1::jsonb) as status',
    [JSON.stringify(submission)],
  ))[0].status;
  const results = async (filters = {}) => (await query(
    'select public.audience_survey_results_2027($1::jsonb) as results', [JSON.stringify(filters)],
  ))[0].results;
  const contacts = async () => (await query('select public.audience_survey_contacts_2027() as data'))[0].data;
  const csvRows = async only => (await query('select public.audience_survey_export_2027($1) as data', [only]))[0].data;
  const cross = async (filters = {}, row = 'genres') => (await query(
    'select public.audience_survey_cross_2027($1::jsonb, $2, $3) as data',
    [JSON.stringify(filters), row, 'formats'],
  ))[0].data;

  try {
    await pg.exec(`
      create role anon;
      create role authenticated;
      create function public.blog_is_owner() returns boolean language sql stable as
        $$ select current_setting('test.survey_admin', true) = 'yes' $$;
    `);
    await pg.exec(await readFile('supabase/migrations/20261223_audience_survey_2027.sql', 'utf8'));

    const answers = Object.fromEntries(choiceQuestions
      .filter(question => question.required)
      .map(question => [question.id, [question.options[0]]]));
    const entry = {
      email: 'Pessoa+Pesquisa@Example.com',
      state: 'São Paulo',
      city: 'Campinas',
      source: 'Instagram',
      answers: {
        ...answers, languages: ['Outros'], formats: ['E-book', 'Audiobook'],
        spending: ['Até R$ 50'], genres: [answers.genres[0], 'Drama'],
      },
      other: { languages: 'Francês', genres: 'Resposta oculta' },
      suggestion: 'Mais leituras coletivas.',
      consent: true,
    };

    await pg.exec('set role anon');
    await assert.rejects(submit({ ...entry, email: 'invalido@' }), { code: '22023' });
    await assert.rejects(submit({ ...entry, answers: { ...answers, genres: [] } }), { code: '22023' });
    await assert.rejects(submit({ ...entry, answers: { ...answers, genres: ['Drama', 'Drama'] } }), { code: '22023' });
    await assert.rejects(submit({ ...entry, answers: { ...answers, genres: ['Drama', 'Terror', 'Outros', 'Não ficção'] } }), { code: '22023' });
    assert.equal(await submit(entry), 'accepted');
    assert.equal(await submit({ ...entry, email: ' pessoa+pesquisa@example.com ', consent: false }), 'duplicate');
    assert.equal(await submit({ email: 'sem-consentimento@example.com', answers, source: 'pessoa@example.com' }), 'accepted');
    await assert.rejects(results(), { code: '42501' });
    await assert.rejects(contacts(), { code: '42501' });
    await assert.rejects(csvRows(false), { code: '42501' });
    await assert.rejects(csvRows(true), { code: '42501' });
    await assert.rejects(cross(), { code: '42501' });
    await assert.rejects(query('select * from public.audience_survey_responses_2027'), { code: '42501' });
    await assert.rejects(query('select * from audience_survey_private.participants_2027'), { code: '42501' });

    await pg.exec("reset role; set role authenticated; set test.survey_admin = 'no'");
    assert.deepEqual(await query('select * from public.audience_survey_responses_2027'), []);
    assert.deepEqual(await query('select * from audience_survey_private.participants_2027'), []);
    await assert.rejects(results(), { code: '42501' });
    await assert.rejects(contacts(), { code: '42501' });
    await assert.rejects(csvRows(false), { code: '42501' });
    await assert.rejects(csvRows(true), { code: '42501' });
    await assert.rejects(cross(), { code: '42501' });

    await pg.exec("set test.survey_admin = 'yes'");
    const filters = {
      age: answers.age[0], state: 'São Paulo', city: ' campinas ', source: 'instagram',
      books: answers.books[0], channels: 'Instagram', formats: 'E-book', spending: 'Até R$ 50',
    };
    const filtered = await results(filters);
    assert.equal(filtered.total, 2);
    assert.equal(filtered.matched, 1);
    assert.equal(filtered.counts.languages.Outros, 1);
    assert.equal(filtered.counts.state['São Paulo'], 1);
    assert.equal(filtered.counts.source.instagram, 1);
    assert.deepEqual(filtered.sources, ['instagram']);
    assert.equal(filtered.openTotal, 1);
    assert.deepEqual(filtered.openAnswers[0].other, { languages: 'Francês' });
    assert.equal(filtered.openAnswers[0].suggestion, entry.suggestion);
    assert.equal((await results({ ...filters, age: '50 ou mais' })).matched, 0);
    assert.deepEqual(await cross(filters), {
      [answers.genres[0]]: { 'E-book': 1, Audiobook: 1 },
      Drama: { 'E-book': 1, Audiobook: 1 },
    });
    assert.deepEqual(await cross({ ...filters, source: 'whatsapp' }), {});
    assert.deepEqual(await cross({}, 'state'), { 'São Paulo': { 'E-book': 1, Audiobook: 1 } });
    const list = await contacts();
    assert.equal(list.total, 2);
    const optedIn = list.contacts.find(contact => contact.email === 'pessoa+pesquisa@example.com');
    assert.equal(optedIn.source, 'instagram');
    assert.ok(Date.parse(optedIn.submitted_at));
    assert.ok(Date.parse(optedIn.consented_at));
    const allResponses = await csvRows(false);
    assert.equal(allResponses.length, 2);
    assert.equal(allResponses.find(response => response.email === 'sem-consentimento@example.com').source, '');
    const optedInRows = await csvRows(true);
    assert.equal(optedInRows.length, 1);
    assert.equal(optedInRows[0].email, 'pessoa+pesquisa@example.com');
    assert.ok(Date.parse(optedInRows[0].consented_at));

    await pg.exec('reset role');
    assert.deepEqual(await query('select email from audience_survey_private.communication_opt_ins_2027'), [
      { email: 'pessoa+pesquisa@example.com' },
    ]);
  } finally {
    await pg.close();
  }
});
