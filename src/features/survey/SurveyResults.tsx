import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { ageRanges, choiceQuestions, states, surveyPath } from './questions';
import { SurveyContacts, SurveyCrossTab, SurveyExports } from './SurveyAnalysis';
import { SurveyChart, SurveyTrend } from './SurveyCharts';
import { SurveyOpenAnswers } from './SurveyOpenAnswers';
import { surveyQuestionLabel } from './reportFormatting';
import { sourceLabel } from './source';
import { surveyCityCounts, surveyHighlights, surveyMatches, surveyNumber, surveyPercent, surveyShare } from './surveyDashboardData';
import type { SurveyFilters, SurveyResultsData, SurveySlice } from './surveyDashboardData';
import './survey.css';
import './dashboard.css';

const tabs = [
  { id: 'overview', title: 'Visão geral' },
  { id: 'profile', title: 'Perfil do público' },
  { id: 'reading', title: 'Hábitos de leitura' },
  { id: 'community', title: 'Lendo Sáficos' },
  { id: 'planning', title: 'Planejamento 2027' },
  { id: 'cross', title: 'Cruzamento de dados' },
  { id: 'individual', title: 'Respostas individuais' },
] as const;
type Tab = typeof tabs[number]['id'];
const initialFilters: SurveyFilters = {};
const noRows: SurveySlice[] = [];
const sliceSize = 500;

const habitFilters = ['books', 'formats', 'languages', 'genres', 'kindle', 'channels', 'spending'];
const filterList = [
  { id: 'age', options: ageRanges },
  { id: 'state', options: states },
  { id: 'city', options: null },
  ...habitFilters.map(id => choiceQuestions.find(question => question.id === id)!),
  { id: 'source', options: [] },
];

function filterLabel(key: string) {
  if (key === 'city') return 'Cidade';
  if (key === 'source') return 'Canal de origem';
  return surveyQuestionLabel(key);
}

function sliceColumns(filters: SurveyFilters) {
  const keys = Object.keys(filters);
  const answerFilters = keys.some(key => key !== 'city' && key !== 'state' && key !== 'source');
  return 'id,submitted_at,state,city' + (keys.includes('source') ? ',source' : '') + (answerFilters ? ',answers' : '');
}

function SurveyOverview({ data }: { data: SurveyResultsData }) {
  const { age, books, kindle, referral, available } = surveyHighlights(data);
  const participants = (count: number) => surveyNumber.format(count) + (count === 1 ? ' participante' : ' participantes');
  const indicators = [
    { label: 'Total de participantes', value: surveyNumber.format(data.total), hint: 'Pesquisa completa' },
    { label: 'Respostas no recorte', value: surveyNumber.format(data.matched), hint: 'Filtros atuais' },
    { label: 'Faixa etária predominante', value: age?.labels.join(' / ') || '—', hint: age ? participants(age.count) + (age.labels.length > 1 ? ' por faixa' : '') : '' },
    { label: 'Frequência de leitura predominante', value: books?.labels.join(' / ') || '—', hint: books ? 'Livros por mês' : '' },
    { label: 'Assinam Kindle Unlimited', value: available ? surveyPercent.format(surveyShare(kindle, data.matched)) : '—', hint: available ? participants(kindle) : '' },
    { label: 'Leram ou compraram por indicação do LS', value: available ? surveyPercent.format(surveyShare(referral, data.matched)) : '—', hint: available ? participants(referral) : '' },
  ];
  return (
    <dl className="survey-kpis">
      {indicators.map(({ label, value, hint }) => (
        <div className="survey-dash-card" key={label}>
          <dt>{label}</dt><dd>{value}{hint && <small>{hint}</small>}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SurveyResults({ authorized }: { authorized: boolean | null }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [draft, setDraft] = useState(initialFilters);
  const [request, setRequest] = useState({ filters: initialFilters });
  const [aggregate, setAggregate] = useState<{ request: typeof request; data: SurveyResultsData | null } | null>(null);
  const [slice, setSlice] = useState<{ request: typeof request; rows: SurveySlice[] | null } | null>(null);
  const [sources, setSources] = useState<string[]>([]);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const filterToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!authorized || !supabase) return;
    const controller = new AbortController();
    void supabase.rpc('audience_survey_results_2027', {
      filters: request.filters,
      open_page: 1,
    }).abortSignal(controller.signal).then(({ data, error }) => {
      if (controller.signal.aborted) return;
      const result = error ? null : data as SurveyResultsData;
      setAggregate({ request, data: result });
      if (result) setSources(result.sources);
    });
    return () => controller.abort();
  }, [authorized, request]);

  const current = aggregate?.request === request ? aggregate : null;
  const data = current?.data;
  const matched = data?.matched ?? 0;

  useEffect(() => {
    if (!authorized || !supabase || !matched) return;
    const client = supabase;
    const controller = new AbortController();
    async function load() {
      const rows: SurveySlice[] = [];
      let after = '';
      try {
        for (;;) {
          const query = client.from('audience_survey_responses_2027')
            .select(sliceColumns(request.filters)).order('id').limit(sliceSize).abortSignal(controller.signal);
          const { data, error } = await (after ? query.gt('id', after) : query);
          if (controller.signal.aborted) return;
          if (error) throw error;
          const batch = data as unknown as SurveySlice[];
          if (!batch.length) break;
          for (const row of batch) if (surveyMatches(row, request.filters)) rows.push(row);
          after = batch[batch.length - 1].id;
        }
        setSlice({ request, rows: rows.length === matched ? rows : null });
      } catch {
        if (!controller.signal.aborted) setSlice({ request, rows: null });
      }
    }
    void load();
    return () => controller.abort();
  }, [authorized, matched, request]);

  const rows = matched ? slice?.request === request ? slice.rows : undefined : noRows;
  const cities = useMemo(() => surveyCityCounts(rows || []), [rows]);

  function apply(filters: SurveyFilters) {
    const values = Object.fromEntries(Object.entries(filters)
      .map(([key, value]) => [key, value.trim()])
      .filter(([, value]) => value));
    setDraft(values);
    setRequest({ filters: values });
  }

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    apply(draft);
    setFiltersOpen(false);
    filterToggle.current?.focus();
  }

  function removeFilter(key: string) {
    const remaining = { ...request.filters };
    delete remaining[key];
    apply(remaining);
    filterToggle.current?.focus();
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, id: Tab) {
    const index = tabs.findIndex(item => item.id === id);
    let next: Tab;
    if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length].id;
    else if (event.key === 'ArrowLeft') next = tabs[(index + tabs.length - 1) % tabs.length].id;
    else if (event.key === 'Home') next = tabs[0].id;
    else if (event.key === 'End') next = tabs[tabs.length - 1].id;
    else return;
    event.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  function chart(id: string, kind: 'bars' | 'columns' | 'donut' = 'bars', top = false, ranked = false) {
    const question = choiceQuestions.find(question => question.id === id);
    if (!data || !question) return null;
    return <SurveyChart key={id} title={surveyQuestionLabel(id)} options={question.options} counts={data.counts[id]} sample={data.matched} kind={kind} ranked={ranked} top={top} />;
  }

  function renderExtra(kind: 'trend' | 'cities') {
    const title = kind === 'trend' ? 'Evolução das respostas' : 'Cidades';
    if (rows === undefined) return <section className="survey-dash-card"><h3>{title}</h3><p role="status">Carregando dados…</p></section>;
    if (rows === null) return (
      <section className="survey-dash-card"><h3>{title}</h3>
        <p className="survey-error" role="alert">Não foi possível confirmar os dados deste recorte.</p>
        <button type="button" className="survey-dash-link" onClick={() => {
          setSlice(null);
          setRequest({ filters: request.filters });
        }}>Atualizar resultados</button>
      </section>
    );
    return kind === 'trend' ? <SurveyTrend rows={rows} sample={matched} />
      : <SurveyChart title="Cidades" options={Object.keys(cities)} counts={cities} sample={matched} ranked top />;
  }

  const activeFilters = Object.entries(request.filters);
  const filterSignature = JSON.stringify(request.filters);

  return (
    <section className="survey-results survey-dashboard" aria-labelledby="survey-results-title">
      <header className="survey-results-heading">
        <h1 id="survey-results-title">Pesquisa de público 2027</h1>
        {authorized && <div className="survey-dashboard-actions">
          <a className="survey-button survey-secondary" href={surveyPath}>Ver formulário <span aria-hidden="true">↗</span></a>
          <SurveyExports />
        </div>}
      </header>
      {authorized === null ? <p role="status">Verificando acesso…</p> : !authorized ? <p>Esta área é reservada às administradoras.</p> : (
        <>
          <div className="survey-tabs" role="tablist" aria-label="Seções dos resultados">
            {tabs.map(({ id, title }) => (
              <button type="button" role="tab" key={id} id={'survey-tab-' + id} aria-selected={id === tab}
                aria-controls="survey-tab-panel" tabIndex={id === tab ? 0 : -1}
                ref={element => { tabRefs.current[id] = element; }} onClick={() => setTab(id)} onKeyDown={event => moveTab(event, id)}>
                {title}
              </button>
            ))}
          </div>
          <div className="survey-filter-bar">
            <button ref={filterToggle} className="survey-button survey-secondary" type="button" aria-expanded={filtersOpen} aria-controls="survey-filter-panel" onClick={() => setFiltersOpen(open => !open)}>
              {filtersOpen ? 'Recolher filtros' : 'Filtros'}{activeFilters.length > 0 && <span>({activeFilters.length})</span>}
            </button>
            {activeFilters.length > 0 && <ul className="survey-filter-chips" aria-label="Filtros aplicados">
              {activeFilters.map(([key, value]) => {
                const label = filterLabel(key) + ' · ' + (key === 'source' ? sourceLabel(value) : value);
                return <li key={key}><button type="button" onClick={() => removeFilter(key)} aria-label={'Remover filtro: ' + label}>{label}<span aria-hidden="true">×</span></button></li>;
              })}
            </ul>}
          </div>
          <div className="survey-dashboard-layout" data-filters={filtersOpen ? 'open' : 'closed'}>
            <aside id="survey-filter-panel" className="survey-dash-card survey-filter-panel" hidden={!filtersOpen}>
              <h2>Filtrar resultados</h2>
              <form onSubmit={submitFilters}>
                {filterList.map(({ id, options }) => {
                  const choices = id === 'source' ? sources : options;
                  if (id === 'source' && !sources.length) return null;
                  const inputId = 'survey-filter-' + id;
                  return <div key={id} className="survey-field"><label htmlFor={inputId}>{filterLabel(id)}</label>
                    {choices ? <select id={inputId} value={draft[id] || ''} onChange={event => setDraft({ ...draft, [id]: event.target.value })}>
                      <option value="">Qualquer opção</option>
                      {choices.map(value => <option key={value} value={value}>{id === 'source' ? sourceLabel(value) : value}</option>)}
                    </select> : <input id={inputId} value={draft[id] || ''} maxLength={120} onChange={event => setDraft({ ...draft, [id]: event.target.value })} />}
                  </div>;
                })}
                <div className="survey-filter-actions">
                  <button className="survey-button survey-primary" type="submit">Aplicar filtros</button>
                  <button className="survey-button survey-secondary" type="button" onClick={() => apply(initialFilters)}>Limpar filtros</button>
                </div>
              </form>
            </aside>
            <div className="survey-tab-panel" id="survey-tab-panel" role="tabpanel" aria-labelledby={'survey-tab-' + tab} tabIndex={0}>
              <header className="survey-panel-heading">
                <h2>{tabs.find(item => item.id === tab)?.title}</h2>
                {data && <span className="survey-sample">{surveyNumber.format(data.matched)} {data.matched === 1 ? 'resposta' : 'respostas'} no recorte</span>}
              </header>
              {tab === 'individual' && <SurveyContacts />}
              {!current ? <p role="status">Carregando resultados…</p> : !data ? (
                <div className="survey-dash-card" role="alert"><p className="survey-error">Não foi possível carregar os resultados.</p>
                  <button type="button" className="survey-dash-link" onClick={() => setRequest({ filters: request.filters })}>Tentar novamente</button>
                </div>
              ) : (
                <>
                  {tab !== 'individual' && <>
                    {!data.matched ? <p className="survey-chart-note">Nenhuma resposta no recorte atual.</p> : <p className="survey-chart-note">
                      Os percentuais usam o total de respostas do recorte. Em perguntas de múltipla escolha, a soma pode ultrapassar 100%.
                      {data.matched < 5 && ' O recorte tem menos de cinco respostas.'}
                    </p>}
                  </>}
                  {tab === 'overview' && <>
                    <SurveyOverview data={data} />
                    {renderExtra('trend')}
                    <div className="survey-chart-grid">
                      {chart('genres', 'bars', true, true)}{chart('tropes', 'bars', true, true)}
                      {chart('content', 'bars', true, true)}{chart('projects', 'bars', true, true)}
                    </div>
                  </>}
                  {tab === 'profile' && <div className="survey-chart-grid">
                    {chart('age', 'columns')}
                    <SurveyChart title="Estados" options={states} counts={data.counts.state} sample={data.matched} ranked top />
                    {renderExtra('cities')}
                  </div>}
                  {tab === 'reading' && <div className="survey-chart-grid">
                    {chart('books', 'columns')}{chart('spending', 'columns')}{chart('kindle', 'donut')}
                    {chart('formats', 'bars', false, true)}{chart('languages', 'bars', false, true)}
                    {chart('genres', 'bars', true, true)}{chart('tropes', 'bars', true, true)}{chart('influences', 'bars', true, true)}
                  </div>}
                  {tab === 'community' && <div className="survey-chart-grid">
                    {chart('channels', 'bars', true, true)}{chart('referral', 'donut')}{chart('content', 'bars', true, true)}
                    <SurveyChart title="Canal de origem" options={Object.keys(data.counts.source || {})} counts={data.counts.source} sample={data.matched} ranked top labelFor={sourceLabel} />
                  </div>}
                  {tab === 'planning' && <>
                    {chart('projects', 'bars', true, true)}
                    <SurveyOpenAnswers key={filterSignature} filters={request.filters} firstPage={data.openAnswers} total={data.openTotal} />
                  </>}
                  {tab === 'cross' && <SurveyCrossTab filters={request.filters} sample={data.matched} />}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
