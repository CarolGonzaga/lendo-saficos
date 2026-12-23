import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { ageRanges, choiceQuestions, states, surveyPath } from './questions';
import { SurveyContacts, SurveyCrossTab, SurveyExports } from './SurveyAnalysis';
import type { SurveyFilters } from './SurveyAnalysis';
import { surveyDateTime, surveyQuestionLabel } from './reportFormatting';
import { sourceLabel } from './source';
import './survey.css';

type Results = {
  total: number;
  matched: number;
  counts: Record<string, Record<string, number>>;
  sources: string[];
  openTotal: number;
  openAnswers: {
    id: string;
    submitted_at: string;
    other: Record<string, string>;
    suggestion: string;
  }[];
};

const initialFilters: SurveyFilters = {};
const habitFilters = ['books', 'formats', 'languages', 'genres', 'kindle', 'channels', 'spending'];
const number = new Intl.NumberFormat('pt-BR');
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });
const openPageSize = 20;
const rankings = [
  { id: 'genres', title: 'Gêneros favoritos' },
  { id: 'tropes', title: 'Tropes favoritas' },
  { id: 'content', title: 'Conteúdos favoritos' },
];
const charts = [...choiceQuestions, { id: 'state', title: 'Estado', options: states }];

function Bars({ options, counts, total, ranked = false, labelFor = value => value }: {
  options: readonly string[];
  counts?: Record<string, number>;
  total: number;
  ranked?: boolean;
  labelFor?: (value: string) => string;
}) {
  const entries = options.map(label => ({ label, count: counts?.[label] ?? 0 }));
  if (ranked) entries.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));

  return (
    <ul className="survey-bars">
      {entries.map(({ label, count }) => {
        const share = total ? count / total : 0;
        return (
          <li key={label}>
            <div><span>{labelFor(label)}</span><strong>{number.format(count)} · {percent.format(share)}</strong></div>
            <span className="survey-bar-track" aria-hidden="true"><span style={{ width: String(share * 100) + '%' }} /></span>
          </li>
        );
      })}
    </ul>
  );
}

export function SurveyResults({ authorized }: { authorized: boolean | null }) {
  const [draft, setDraft] = useState(initialFilters);
  const [request, setRequest] = useState({ filters: initialFilters, page: 1 });
  const [result, setResult] = useState<Results | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authorized || !supabase) return;
    const controller = new AbortController();
    void supabase.rpc('audience_survey_results_2027', {
      filters: request.filters,
      open_page: request.page,
    }).abortSignal(controller.signal).then(({ data, error: failure }) => {
      if (controller.signal.aborted) return;
      setResult(failure ? null : data);
      setError(failure ? 'Não foi possível carregar os resultados. Tente novamente.' : '');
      setLoading(false);
    });
    return () => controller.abort();
  }, [authorized, request]);

  function load(filters: SurveyFilters, page = 1) {
    setLoading(true);
    setError('');
    setRequest({ filters, page });
  }

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    load({ ...draft, city: draft.city?.trim() || '' });
  }

  const totalPages = Math.max(1, Math.ceil((result?.openTotal || 0) / openPageSize));

  return (
    <section className="survey-results" aria-labelledby="survey-results-title">
      <div className="survey-results-heading">
        <h1 id="survey-results-title">Pesquisa de público 2027</h1>
        {authorized && <a className="survey-button survey-secondary" href={surveyPath}>Ver formulário <span aria-hidden="true">↗</span></a>}
      </div>
      {authorized === null ? <p role="status">Verificando acesso…</p> : !authorized ? <p>Esta área é reservada às administradoras.</p> : (
        <>
          <form className="survey-result-card survey-filters" onSubmit={filter} aria-label="Filtrar resultados">
            <div className="survey-field">
              <label htmlFor="survey-filter-age">Faixa etária</label>
              <select id="survey-filter-age" value={draft.age || ''} onChange={event => setDraft({ ...draft, age: event.target.value })}>
                <option value="">Todas</option>
                {ageRanges.map(age => <option key={age}>{age}</option>)}
              </select>
            </div>
            <div className="survey-field">
              <label htmlFor="survey-filter-state">Estado</label>
              <select id="survey-filter-state" value={draft.state || ''} onChange={event => setDraft({ ...draft, state: event.target.value })}>
                <option value="">Todos</option>
                {states.map(state => <option key={state}>{state}</option>)}
              </select>
            </div>
            <label className="survey-field">Cidade
              <input value={draft.city || ''} maxLength={120} onChange={event => setDraft({ ...draft, city: event.target.value })} />
            </label>
            {habitFilters.map(id => (
              <div className="survey-field" key={id}>
                <label htmlFor={'survey-filter-' + id}>{surveyQuestionLabel(id)}</label>
                <select id={'survey-filter-' + id} value={draft[id] || ''} onChange={event => setDraft({ ...draft, [id]: event.target.value })}>
                  <option value="">Qualquer opção</option>
                  {choiceQuestions.find(question => question.id === id)?.options.map(option => <option key={option}>{option}</option>)}
                </select>
              </div>
            ))}
            {Boolean(result?.sources.length) && (
              <div className="survey-field">
                <label htmlFor="survey-filter-source">Canal de origem</label>
                <select id="survey-filter-source" value={draft.source || ''} onChange={event => setDraft({ ...draft, source: event.target.value })}>
                  <option value="">Todos</option>
                  {result?.sources.map(source => <option key={source} value={source}>{sourceLabel(source)}</option>)}
                </select>
              </div>
            )}
            <div className="survey-filter-actions">
              <button className="survey-button survey-primary" type="submit">Aplicar filtros</button>
              <button className="survey-button survey-secondary" type="button" onClick={() => { setDraft(initialFilters); load(initialFilters); }}>Limpar</button>
            </div>
          </form>

          {loading ? <p role="status">Carregando resultados…</p> : error ? (
            <div><p className="survey-error" role="alert">{error}</p><button className="survey-button survey-secondary" type="button" onClick={() => load(request.filters, request.page)}>Tentar novamente</button></div>
          ) : result && (
            <>
              <dl className="survey-summary">
                <div className="survey-result-card"><dt>Total de respostas recebidas</dt><dd>{number.format(result.total)}</dd></div>
                <div className="survey-result-card"><dt>Respostas nos filtros atuais</dt><dd>{number.format(result.matched)}</dd></div>
              </dl>
              {!result.matched ? <p>Nenhuma resposta encontrada.</p> : (
                <>
                  <SurveyCrossTab filters={request.filters} />
                  <p className="survey-chart-note">As porcentagens usam o total de participantes no recorte atual. Em perguntas de múltipla escolha, a soma pode passar de 100%.</p>
                  <div className="survey-rankings">
                    {rankings.map(({ id, title }) => (
                      <section className="survey-result-card" key={id}>
                        <h2>{title}</h2>
                        <Bars options={charts.find(chart => chart.id === id)!.options} counts={result.counts[id]} total={result.matched} ranked />
                      </section>
                    ))}
                  </div>
                  <section className="survey-result-card survey-all-charts">
                    <h2>Resultados por pergunta</h2>
                    {charts.filter(chart => !rankings.some(ranking => ranking.id === chart.id)).map(({ id, title, options }) => (
                      <details key={id}>
                        <summary>{title}</summary>
                        <Bars options={options} counts={result.counts[id]} total={result.matched} />
                      </details>
                    ))}
                    <details>
                      <summary>Canal de origem</summary>
                      <Bars options={Object.keys(result.counts.source || {})} counts={result.counts.source} total={result.matched} labelFor={sourceLabel} />
                    </details>
                  </section>
                  <section className="survey-result-card survey-open-answers">
                    <h2>Respostas abertas</h2>
                    {result.openAnswers.length > 0 && <p className="survey-chart-note">Horário de Brasília</p>}
                    {result.openAnswers.length ? (
                      <ul>
                        {result.openAnswers.map(item => (
                          <li key={item.id}>
                            <time dateTime={item.submitted_at}>{surveyDateTime.format(new Date(item.submitted_at))}</time>
                            <dl>
                              {item.suggestion && <div><dt>Sugestão para 2027</dt><dd>{item.suggestion}</dd></div>}
                              {Object.entries(item.other).map(([id, value]) => (
                                <div key={id}><dt>{charts.find(chart => chart.id === id)?.title}</dt><dd>{value}</dd></div>
                              ))}
                            </dl>
                          </li>
                        ))}
                      </ul>
                    ) : <p>Nenhuma resposta aberta neste recorte.</p>}
                    {totalPages > 1 && (
                      <nav className="survey-open-pagination" aria-label="Páginas de respostas abertas">
                        <button className="survey-button survey-secondary" type="button" disabled={request.page <= 1} onClick={() => load(request.filters, request.page - 1)}>Anterior</button>
                        <span>Página {request.page} de {totalPages}</span>
                        <button className="survey-button survey-secondary" type="button" disabled={request.page >= totalPages} onClick={() => load(request.filters, request.page + 1)}>Próxima</button>
                      </nav>
                    )}
                  </section>
                </>
              )}
            </>
          )}
          <SurveyContacts />
          <SurveyExports />
        </>
      )}
    </section>
  );
}
