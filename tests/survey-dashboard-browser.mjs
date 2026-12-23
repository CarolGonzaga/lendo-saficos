import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { build } from 'vite';
import { ADMIN_ID, startBlogFixture } from './fixtures/blog-server.mjs';
import { choiceQuestions } from '../src/features/survey/questions.ts';

const out = await mkdtemp(join(tmpdir(), 'ls-survey-dashboard-'));
const origin = 'http://survey.test';
const fixturePort = 54328;
let fixture;
let browser;

try {
  await build({
    logLevel: 'error',
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(origin),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('fixture-anon'),
    },
    build: { outDir: out, emptyOutDir: false },
  });
  fixture = await startBlogFixture(fixturePort);
  await fixture.pg.exec(await readFile('supabase/migrations/20261223_audience_survey_2027.sql', 'utf8'));
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(12_000);
  const errors = [];
  let sliceCalls = 0;
  let failNextResults = false;
  page.on('pageerror', error => errors.push(error.message));

  const withAdmin = (sql, values) => fixture.pg.transaction(async tx => {
    await tx.exec("set local role authenticated; select set_config('request.jwt.claim.sub','" + ADMIN_ID + "',true)");
    return (await tx.query(sql, values)).rows;
  });
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (path.startsWith('/rest/v1/rpc/audience_survey_')) {
      const name = path.split('/').pop();
      if (name === 'audience_survey_results_2027' && failNextResults) {
        failNextResults = false;
        return route.fulfill({ status: 500, json: { message: 'Temporary test failure' } });
      }
      const body = request.postDataJSON();
      const queries = {
        audience_survey_results_2027: ['$1::jsonb,$2', [JSON.stringify(body.filters), body.open_page]],
        audience_survey_cross_2027: ['$1::jsonb,$2,$3', [JSON.stringify(body.filters), body.row_question, body.column_question]],
        audience_survey_contacts_2027: ['$1', [body.contact_page]],
        audience_survey_export_2027: ['$1', [body.communications_only]],
      };
      assert.ok(Object.hasOwn(queries, name));
      const [args, values] = queries[name];
      const [row] = await withAdmin('select public.' + name + '(' + args + ') as data', values);
      return route.fulfill({ json: row.data });
    }
    if (path === '/rest/v1/audience_survey_responses_2027') {
      sliceCalls += 1;
      const fields = url.searchParams.get('select').split(',');
      assert.ok(fields.every(field => ['id', 'submitted_at', 'state', 'city', 'source', 'answers'].includes(field)));
      const after = url.searchParams.get('id')?.slice(3) ?? '';
      const batch = await withAdmin(
        'select ' + fields.join(',') + " from public.audience_survey_responses_2027 where $1::text = '' or id::text > $1 order by id limit $2",
        [after, Number(url.searchParams.get('limit'))],
      );
      return route.fulfill({ json: batch });
    }
    if (path.startsWith('/rest/') || path.startsWith('/auth/')) {
      const res = await fetch('http://127.0.0.1:' + fixturePort + path + url.search, {
        method: request.method(), headers: request.headers(), body: request.postData() ?? undefined,
      });
      return route.fulfill({ status: res.status, contentType: 'application/json', body: await res.text() });
    }
    return route.fulfill({ path: join(out, path.split('/').pop().includes('.') ? path : 'index.html') });
  });

  const role = (type, name) => page.getByRole(type, { name, exact: true });
  const button = name => role('button', name).click();
  const tab = name => role('tab', name).click();
  const chart = name => page.locator('.survey-chart').filter({ has: role('heading', name) });
  const recorte = value => expect(page.locator('.survey-kpis > div').filter({ hasText: 'Respostas no recorte' }).locator('dd')).toHaveText(value + 'Filtros atuais');
  const overflow = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const screen = process.env.SURVEY_TEST_SCREENSHOTS;
  const capture = async name => {
    if (screen) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.screenshot({ path: join(screen, name), fullPage: true });
    }
  };

  await page.goto(origin + '/admin/pesquisa-2027');
  await page.getByLabel('E-mail', { exact: true }).fill('admin@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('test-password');
  await button('Entrar');
  await expect(page.getByText('Nenhuma resposta no recorte atual.', { exact: true })).toBeVisible();
  await recorte(0);

  const required = Object.fromEntries(choiceQuestions.filter(question => question.required)
    .map(question => [question.id, [question.options[0]]]));
  const payloads = [{
    email: 'participante-teste@example.com', state: 'São Paulo', city: 'Campinas', source: 'instagram',
    answers: {
      ...required, age: ['25 a 29'], books: ['3 a 5'], spending: ['Até R$ 50'], kindle: ['Sim'],
      formats: ['E-book', 'Audiobook'], genres: ['Drama', 'Terror'], languages: ['Inglês'], projects: ['Clube do livro presencial'],
    },
    suggestion: 'Círculo de ficção científica', consent: true,
  }, ...Array.from({ length: 505 }, (_, index) => ({
    email: 'teste-' + index + '@example.com', state: 'Bahia', city: 'Salvador', source: 'tiktok',
    answers: {
      ...required, age: ['40 a 49'], books: ['1 a 2'], spending: ['Mais de R$ 200'],
      formats: ['Livro físico'], channels: ['TikTok'], referral: ['Ainda não'],
    },
    suggestion: index < 24 ? 'Sugestão de teste ' + index : '',
  }))];
  await fixture.pg.query('select public.submit_audience_survey_2027(value) from jsonb_array_elements($1::jsonb)', [JSON.stringify(payloads)]);
  await fixture.pg.exec("update public.audience_survey_responses_2027 set submitted_at = case when source='instagram' then '2026-12-23T20:00Z'::timestamptz else '2027-01-11T10:00Z'::timestamptz end");

  failNextResults = true;
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Não foi possível carregar os resultados.');
  await button('Tentar novamente');
  await recorte(506);
  await expect(page.locator('.survey-trend svg')).toBeVisible();
  assert.ok(sliceCalls >= 3);
  await role('combobox', 'Período da evolução').selectOption('month');
  const trendDetails = page.getByText('Ver dados por período', { exact: true });
  await trendDetails.click();
  await expect(page.getByRole('table').getByRole('row').filter({ hasText: 'jan.' }).getByRole('cell').first()).toHaveText('505');
  await trendDetails.click();
  await overflow();
  await capture('survey-dashboard-desktop.png');

  const filters = [
    ['Faixa etária', '25 a 29'], ['Estado', 'São Paulo'], ['Cidade', 'Campinas'],
    ['Livros por mês', '3 a 5'], ['Formatos de leitura', 'E-book'], ['Idiomas de leitura', 'Inglês'],
    ['Gêneros favoritos', 'Drama'], ['Assinatura do Kindle Unlimited', 'Sim'],
    ['Plataformas onde acompanha o LS', 'Instagram'], ['Faixa de gasto mensal', 'Até R$ 50'], ['Canal de origem', 'instagram'],
  ];
  for (const [label, value] of filters) {
    await button('Filtros');
    if (label === 'Cidade') await role('textbox', label).fill(value);
    else await role('combobox', label).selectOption(value);
    await button('Aplicar filtros');
    await recorte(1);
    await page.locator('.survey-filter-chips button').click();
    await recorte(506);
  }

  await button('Filtros');
  await role('combobox', 'Faixa etária').selectOption('25 a 29');
  await role('combobox', 'Canal de origem').selectOption('instagram');
  await button('Aplicar filtros');
  await recorte(1);
  const kpi = label => page.locator('.survey-kpis > div').filter({ hasText: label });
  await expect(kpi('Assinam Kindle Unlimited')).toContainText('100%');
  await expect(kpi('Leram ou compraram por indicação do LS')).toContainText('100%');
  await role('tab', 'Visão geral').press('ArrowRight');
  await expect(role('tab', 'Perfil do público')).toHaveAttribute('aria-selected', 'true');
  await expect(chart('Cidades')).toContainText('Campinas · São Paulo');
  await tab('Hábitos de leitura');
  await expect(chart('Formatos de leitura')).toContainText('1 · 100%');
  await tab('Lendo Sáficos');
  await expect(chart('Canal de origem')).toContainText('Instagram');
  await tab('Cruzamento de dados');
  await button('Cruzar perguntas');
  await expect(page.getByRole('row').filter({ hasText: '25 a 29' }).getByRole('cell').nth(2)).toContainText('100%');
  await tab('Planejamento 2027');
  await expect(page.getByText('Círculo de ficção científica', { exact: true })).toBeVisible();
  await tab('Visão geral');
  await recorte(1);
  await button('Filtros (2)');
  await role('textbox', 'Cidade').fill('Cidade que não existe');
  await button('Aplicar filtros');
  await recorte(0);
  await expect(page.getByText('Nenhuma resposta no recorte atual.', { exact: true })).toBeVisible();
  await button('Filtros (3)');
  await button('Limpar filtros');
  await button('Recolher filtros');

  await tab('Planejamento 2027');
  await role('searchbox', 'Buscar em sugestões e respostas «Outros»').fill('ficcao cientifica');
  await button('Buscar');
  await expect(page.getByText('Círculo de ficção científica', { exact: true })).toBeVisible();
  await expect(page.getByText('1 resultado na busca · Horário de Brasília', { exact: true })).toBeVisible();
  await button('Limpar busca');
  await role('navigation', 'Páginas de respostas abertas').getByRole('button', { name: 'Próxima' }).click();
  await expect(page.getByText('Página 2 de 2', { exact: true })).toBeVisible();

  await tab('Respostas individuais');
  await page.getByRole('row').filter({ hasText: '@example.com' }).first().getByRole('button', { name: 'Ver resposta' }).click();
  await expect(page.locator('#survey-individual-detail')).toContainText('Salvador');
  await role('navigation', 'Páginas de e-mails').getByRole('button', { name: 'Próxima' }).click();
  await expect(page.getByText('Página 2 de 26', { exact: true })).toBeVisible();
  await page.locator('.survey-export-menu > summary').click();
  const download = async name => {
    const pending = page.waitForEvent('download');
    await button(name);
    return readFile(await (await pending).path(), 'utf8');
  };
  const all = await download('Todas as respostas (CSV)');
  const consent = await download('E-mails autorizados (CSV)');
  assert.equal(all.split('\r\n').length, 507);
  assert.ok(all.includes('Círculo de ficção científica'));
  assert.ok(consent.includes('participante-teste@example.com') && !consent.includes('teste-1@example.com'));
  await page.locator('.survey-export-menu > summary').click();

  await tab('Visão geral');
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await overflow();
    await role('tab', 'Visão geral').press('End');
    await expect(role('tab', 'Respostas individuais')).toHaveAttribute('aria-selected', 'true');
    await overflow();
    await tab('Cruzamento de dados');
    await button('Cruzar perguntas');
    await expect(role('region', 'Cruzamento de respostas')).toBeVisible();
    await overflow();
    await tab('Visão geral');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.survey-trend svg')).toBeVisible();
  await capture('survey-dashboard-mobile.png');
  assert.deepEqual(errors, []);
  console.log('PASS survey dashboard: 7 tabs, keyboard, 11 filters, 0/1/506 responses, metrics, trends, cross-tab, search, contacts, both CSVs and responsive layout.');
} finally {
  await browser?.close();
  await fixture?.close();
  await rm(out, { recursive: true, force: true });
}
