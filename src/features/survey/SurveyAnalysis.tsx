import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { choiceQuestions, states } from './questions';
import { sourceLabel } from './source';
import { surveyCsvCell, surveyDateTime, surveyQuestionLabel } from './reportFormatting';
import { surveyNumber, surveyPercent, surveyShare } from './surveyDashboardData';
import type { SurveyFilters } from './surveyDashboardData';

const crossQuestions = [...choiceQuestions, { id: 'state', options: states }];

type Counts = Record<string, Record<string, number>>;
type Contact = { email: string; submitted_at: string; consented_at: string | null; source: string };
type ContactPage = { total: number; contacts: Contact[] };
type ExportResponse = {
  submitted_at: string;
  email: string;
  state: string;
  city: string;
  source: string;
  answers: Record<string, string[]>;
  other: Record<string, string>;
  suggestion: string;
};
type ExportContact = Pick<Contact, 'email' | 'consented_at'>;

function downloadCsv(filename: string, rows: string[][]) {
  const content = rows.map(row => row.map(surveyCsvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const otherQuestions = choiceQuestions.filter(question => question.options.includes('Outros'));

export function SurveyExports() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function download(communicationsOnly: boolean) {
    if (!supabase || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data, error: failure } = await supabase.rpc('audience_survey_export_2027', { communications_only: communicationsOnly });
      if (failure) throw failure;
      if (communicationsOnly) {
        const rows = (data as ExportContact[]).map(item => [item.email, item.consented_at || '']);
        downloadCsv('lendo-saficos-2027-contatos-autorizados.csv', [['E-mail', 'Data e hora da autorização (ISO 8601)'], ...rows]);
      } else {
        const columns = [
          'E-mail', 'Data e hora do envio (ISO 8601)', 'Estado', 'Cidade', 'Canal de origem',
          ...choiceQuestions.map(question => question.title),
          ...otherQuestions.map(question => question.title + ' — Outros'),
          'Sugestão para 2027',
        ];
        const rows = (data as ExportResponse[]).map(item => [
          item.email || '', item.submitted_at, item.state, item.city, item.source ? sourceLabel(item.source) : '',
          ...choiceQuestions.map(question => (item.answers[question.id] || []).join(' | ')),
          ...otherQuestions.map(question => item.other[question.id] || ''),
          item.suggestion,
        ]);
        downloadCsv('lendo-saficos-2027-respostas.csv', [columns, ...rows]);
      }
    } catch {
      setError('Não foi possível exportar o arquivo. Tente novamente.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="survey-export-menu">
      <summary className="survey-button survey-secondary">Exportar <span aria-hidden="true">⌄</span></summary>
      <div className="survey-export-options">
        <button type="button" disabled={busy} onClick={() => void download(false)}>Todas as respostas (CSV)</button>
        <button type="button" disabled={busy} onClick={() => void download(true)}>E-mails autorizados (CSV)</button>
        {busy && <p role="status">Preparando arquivo…</p>}
        {error && <p className="survey-error" role="alert">{error}</p>}
      </div>
    </details>
  );
}

export function SurveyContacts() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ page: number; data: ContactPage | null } | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    const request = new AbortController();
    void supabase.rpc('audience_survey_contacts_2027', { contact_page: page })
      .abortSignal(request.signal).then(({ data, error }) => {
        if (!request.signal.aborted) setResult({ page, data: error ? null : data });
      });
    return () => request.abort();
  }, [page, revision]);

  const [detailEmail, setDetailEmail] = useState('');
  const [detailRows, setDetailRows] = useState<ExportResponse[] | null>();
  const [detailRevision, setDetailRevision] = useState(0);
  const needsDetails = Boolean(detailEmail) && detailRows === undefined;

  useEffect(() => {
    if (!needsDetails || !supabase) return;
    const controller = new AbortController();
    void supabase.rpc('audience_survey_export_2027', { communications_only: false })
      .abortSignal(controller.signal).then(({ data, error }) => {
        if (!controller.signal.aborted) setDetailRows(error ? null : data);
      });
    return () => controller.abort();
  }, [needsDetails, detailRevision]);

  const current = result?.page === page ? result : null;
  const data = current?.data;
  const pages = Math.max(1, Math.ceil((data?.total || 0) / 20));
  const individual = detailRows?.find(item => item.email === detailEmail);

  return (
    <section className="survey-dash-card survey-contacts" aria-labelledby="survey-contacts-title">
      <header className="survey-card-heading"><h3 id="survey-contacts-title">E-mails das participantes</h3>{data && <span className="survey-sample">{surveyNumber.format(data.total)} no total</span>}</header>
      <p className="survey-chart-note">A lista de participantes inclui todos os envios da pesquisa.</p>
      {!current ? <p role="status">Carregando e-mails…</p> : !data ? (
        <>
          <p className="survey-error" role="alert">Não foi possível carregar os e-mails.</p>
          <button className="survey-button survey-secondary" type="button" onClick={() => { setResult(null); setRevision(count => count + 1); }}>Tentar novamente</button>
        </>
      ) : data.contacts.length ? (
        <>
          <div className="survey-table-scroll" role="region" aria-label="Lista de e-mails das participantes" tabIndex={0}>
            <table className="survey-table">
              <thead><tr><th scope="col">E-mail</th><th scope="col">Enviado em (Brasília)</th><th scope="col">Origem</th><th scope="col">Comunicados</th><th scope="col">Resposta</th></tr></thead>
              <tbody>
                {data.contacts.map(item => (
                  <tr key={item.email}>
                    <th scope="row">{item.email}</th>
                    <td><time dateTime={item.submitted_at}>{surveyDateTime.format(new Date(item.submitted_at))}</time></td>
                    <td>{sourceLabel(item.source)}</td>
                    <td>{item.consented_at ? 'Autorizados' : 'Sem autorização'}</td>
                    <td><button className="survey-dash-link" type="button" aria-expanded={detailEmail === item.email} aria-controls="survey-individual-detail" onClick={() => setDetailEmail(currentEmail => currentEmail === item.email ? '' : item.email)}>{detailEmail === item.email ? 'Fechar' : 'Ver resposta'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <nav className="survey-open-pagination" aria-label="Páginas de e-mails">
              <button className="survey-button survey-secondary" type="button" disabled={page <= 1} onClick={() => { setDetailEmail(''); setPage(page - 1); }}>Anterior</button>
              <span>Página {page} de {pages}</span>
              <button className="survey-button survey-secondary" type="button" disabled={page >= pages} onClick={() => { setDetailEmail(''); setPage(page + 1); }}>Próxima</button>
            </nav>
          )}
        </>
      ) : <p>Nenhum e-mail cadastrado.</p>}
      <div id="survey-individual-detail" className="survey-individual-detail" hidden={!detailEmail}>
        {detailEmail && (detailRows === undefined ? <p role="status">Carregando resposta…</p> : detailRows === null ? (
          <div role="alert"><p className="survey-error">Não foi possível carregar a resposta.</p>
            <button className="survey-dash-link" type="button" onClick={() => { setDetailRows(undefined); setDetailRevision(value => value + 1); }}>Tentar novamente</button></div>
        ) : individual ? (
          <>
            <h4>{detailEmail}</h4>
            <dl>
              <div><dt>Estado</dt><dd>{individual.state || 'Sem resposta'}</dd></div>
              <div><dt>Cidade</dt><dd>{individual.city || 'Sem resposta'}</dd></div>
              {choiceQuestions.map(question => (
                <div key={question.id}><dt>{surveyQuestionLabel(question.id)}</dt><dd>{(individual.answers[question.id] || []).join(', ') || 'Sem resposta'}{individual.other[question.id] && <span> · {individual.other[question.id]}</span>}</dd></div>
              ))}
              <div><dt>Sugestão para 2027</dt><dd>{individual.suggestion || 'Sem resposta'}</dd></div>
            </dl>
          </>
        ) : <p>Esta resposta não está disponível.</p>)}
      </div>
    </section>
  );
}

export function SurveyCrossTab({ filters, sample }: { filters: SurveyFilters; sample: number }) {
  const [row, setRow] = useState('age');
  const [column, setColumn] = useState('books');
  const [request, setRequest] = useState<{ row: string; column: string } | null>(null);
  const [result, setResult] = useState<{ request: NonNullable<typeof request>; cells: Counts | null } | null>(null);

  useEffect(() => {
    if (!request || !supabase) return;
    const controller = new AbortController();
    void supabase.rpc('audience_survey_cross_2027', {
      filters, row_question: request.row, column_question: request.column,
    }).abortSignal(controller.signal).then(({ data, error }) => {
      if (!controller.signal.aborted) setResult({ request, cells: error ? null : data });
    });
    return () => controller.abort();
  }, [filters, request]);

  const current = request && result?.request === request ? result : null;
  const cells = current?.cells;
  const rows = crossQuestions.find(question => question.id === current?.request.row)?.options || [];
  const columns = crossQuestions.find(question => question.id === current?.request.column)?.options || [];
  const maximum = Object.values(cells || {}).reduce(
    (max, values) => Math.max(max, ...Object.values(values)), 1,
  );

  return (
    <section className="survey-dash-card survey-cross" aria-labelledby="survey-cross-title">
      <header className="survey-card-heading"><h3 id="survey-cross-title">Cruzar respostas</h3><span className="survey-sample">n = {surveyNumber.format(sample)}</span></header>
      <form className="survey-cross-controls" onSubmit={event => { event.preventDefault(); setRequest({ row, column }); }}>
        <div className="survey-field">
          <label htmlFor="survey-cross-row">Pergunta nas linhas</label>
          <select id="survey-cross-row" value={row} onChange={event => setRow(event.target.value)}>
            {crossQuestions.map(question => <option key={question.id} value={question.id}>{surveyQuestionLabel(question.id)}</option>)}
          </select>
        </div>
        <div className="survey-field">
          <label htmlFor="survey-cross-column">Pergunta nas colunas</label>
          <select id="survey-cross-column" value={column} onChange={event => setColumn(event.target.value)}>
            {crossQuestions.map(question => <option key={question.id} value={question.id}>{surveyQuestionLabel(question.id)}</option>)}
          </select>
        </div>
        <button className="survey-button survey-primary" disabled={row === column} type="submit">Cruzar perguntas</button>
      </form>
      {row === column && <p className="survey-chart-note">Escolha duas perguntas diferentes.</p>}
      {request && (!current ? <p role="status">Calculando cruzamento…</p> : !cells ? (
        <p className="survey-error" role="alert">Não foi possível calcular o cruzamento. Tente novamente.</p>
      ) : Object.keys(cells).length ? (
        <>
          <p className="survey-chart-note">Cada célula mostra quantas participantes marcaram as duas alternativas e o percentual no recorte. Uma participante pode aparecer em várias células.</p>
          <div className="survey-table-scroll" role="region" aria-label="Cruzamento de respostas" tabIndex={0}>
            <table className="survey-table survey-cross-table">
              <caption>{surveyQuestionLabel(current.request.row)} × {surveyQuestionLabel(current.request.column)}</caption>
              <thead><tr><th scope="col">{surveyQuestionLabel(current.request.row)}</th>{columns.map(value => <th key={value} scope="col">{value}</th>)}</tr></thead>
              <tbody>
                {rows.map(value => (
                  <tr key={value}><th scope="row">{value}</th>{columns.map(option => {
                    const count = cells[value]?.[option] || 0;
                    return <td key={option} className="survey-heat-cell" style={{ backgroundColor: count ? 'color-mix(in srgb, #cb8ca8 ' + (20 + 65 * count / maximum) + '%, #fbf7f5)' : undefined }}><strong>{surveyNumber.format(count)}</strong><small>{surveyPercent.format(surveyShare(count, sample))}</small></td>;
                  })}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : <p>Nenhuma combinação de respostas neste recorte.</p>)}
    </section>
  );
}
