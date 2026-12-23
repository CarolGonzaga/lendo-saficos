import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { surveyDateTime, surveyQuestionLabel } from './reportFormatting';
import { surveyNumber, surveySearchText } from './surveyDashboardData';
import type { SurveyFilters, SurveyOpenAnswer, SurveyResultsData } from './surveyDashboardData';

const pageSize = 20;

export function SurveyOpenAnswers({ filters, firstPage, total }: { filters: SurveyFilters; firstPage: SurveyOpenAnswer[]; total: number }) {
  const [draft, setDraft] = useState('');
  const [request, setRequest] = useState({ page: 1, search: '' });
  const [loaded, setLoaded] = useState<{ request: typeof request; responses: SurveyOpenAnswer[] | null } | null>(null);

  useEffect(() => {
    if (!supabase || (!request.search && request.page === 1)) return;
    const client = supabase;
    const controller = new AbortController();
    async function load() {
      const findText = surveySearchText(request.search);
      const fetchPage = async (page: number) => {
        const { data, error } = await client.rpc('audience_survey_results_2027', { filters, open_page: page }).abortSignal(controller.signal);
        if (error) throw error;
        return (data as SurveyResultsData).openAnswers;
      };
      try {
        if (!findText) {
          const responses = await fetchPage(request.page);
          if (!controller.signal.aborted) setLoaded({ request, responses });
          return;
        }
        const responses: SurveyOpenAnswer[] = [];
        const pageCount = Math.ceil(total / pageSize);
        for (let page = 1; page <= pageCount; page += 1) {
          const answers = page === 1 ? firstPage : await fetchPage(page);
          if (controller.signal.aborted) return;
          for (const answer of answers) {
            const text = [answer.suggestion, ...Object.values(answer.other)].join(' ');
            if (surveySearchText(text).includes(findText)) responses.push(answer);
          }
        }
        setLoaded({ request, responses });
      } catch {
        if (!controller.signal.aborted) setLoaded({ request, responses: null });
      }
    }
    void load();
    return () => controller.abort();
  }, [filters, firstPage, request, total]);

  const initial = !request.search && request.page === 1;
  const current = initial ? firstPage : loaded?.request === request ? loaded.responses : undefined;
  const [searchPage, setSearchPage] = useState(1);
  const page = request.search ? searchPage : request.page;
  const shown = request.search ? current?.slice((page - 1) * pageSize, page * pageSize) : current;
  const count = request.search ? current?.length || 0 : total;
  const pages = Math.max(1, Math.ceil(count / pageSize));

  function search(value: string) {
    setSearchPage(1);
    setRequest({ search: value.trim(), page: 1 });
  }

  function paginate(next: number) {
    if (request.search) setSearchPage(next);
    else setRequest({ search: '', page: next });
  }

  return (
    <section className="survey-dash-card survey-open-answers" aria-labelledby="survey-open-title">
      <header className="survey-card-heading"><h3 id="survey-open-title">Respostas abertas</h3><span className="survey-sample">{surveyNumber.format(total)} no recorte</span></header>
      {total > 0 && (
        <form className="survey-search" onSubmit={event => { event.preventDefault(); search(draft); }}>
          <label className="survey-field">Buscar em sugestões e respostas «Outros»
            <input type="search" value={draft} onChange={event => setDraft(event.target.value)} />
          </label>
          <button type="submit" className="survey-button survey-secondary">Buscar</button>
          {request.search && <button type="button" className="survey-dash-link" onClick={() => { setDraft(''); search(''); }}>Limpar busca</button>}
        </form>
      )}
      {current === undefined ? <p role="status">Carregando respostas abertas…</p> : current === null ? (
        <div role="alert"><p className="survey-error">Não foi possível carregar as respostas abertas.</p><button className="survey-dash-link" type="button" onClick={() => setRequest({ ...request })}>Tentar novamente</button></div>
      ) : !shown?.length ? <p className="survey-chart-note">{request.search ? 'Nenhum texto corresponde à busca.' : 'Nenhuma resposta aberta neste recorte.'}</p> : (
        <>
          <p className="survey-chart-note">{request.search ? surveyNumber.format(count) + (count === 1 ? ' resultado' : ' resultados') + ' na busca · ' : ''}Horário de Brasília</p>
          <ul>
            {shown.map(item => (
              <li key={item.id}>
                <time dateTime={item.submitted_at}>{surveyDateTime.format(new Date(item.submitted_at))}</time>
                <dl>
                  {item.suggestion && <div><dt>Sugestão para 2027</dt><dd>{item.suggestion}</dd></div>}
                  {Object.entries(item.other).map(([id, text]) => <div key={id}><dt>{surveyQuestionLabel(id)} · Outros</dt><dd>{text}</dd></div>)}
                </dl>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav className="survey-open-pagination" aria-label="Páginas de respostas abertas">
              <button className="survey-button survey-secondary" type="button" disabled={page <= 1} onClick={() => paginate(page - 1)}>Anterior</button>
              <span>Página {page} de {pages}</span>
              <button className="survey-button survey-secondary" type="button" disabled={page >= pages} onClick={() => paginate(page + 1)}>Próxima</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
