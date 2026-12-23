import { useMemo, useState } from 'react';
import { surveyNumber, surveyPercent, surveySeries, surveyShare, surveySortedEntries } from './surveyDashboardData';
import type { SurveyCounts, SurveyPeriod, SurveySlice } from './surveyDashboardData';

type ChartKind = 'bars' | 'columns' | 'donut';
const colors = ['#a1245b', '#cb8ca8', '#59162f', '#b27592', '#ead1dd'];

function formatSample(sample: number) {
  return 'n = ' + surveyNumber.format(sample);
}

export function SurveyChart({ title, options, counts, sample, kind = 'bars', ranked = false, top = false, labelFor = label => label }: {
  title: string;
  options: readonly string[];
  counts?: SurveyCounts;
  sample: number;
  kind?: ChartKind;
  ranked?: boolean;
  top?: boolean;
  labelFor?: (label: string) => string;
}) {
  const [expanded, setExpanded] = useState(false);
  const ordered = surveySortedEntries(options, counts, ranked);
  const limited = top && ordered.length > 5;
  const visible = limited && !expanded ? ordered.filter(entry => entry.count > 0).slice(0, 5) : ordered;
  const recorded = ordered.reduce((sum, entry) => sum + entry.count, 0);
  const maximum = ordered.reduce((max, entry) => Math.max(max, entry.count), 1);
  let start = 0;
  const wedges = ordered.map(({ count }, index) => {
    const end = start + surveyShare(count, sample) * 100;
    const wedge = colors[index % colors.length] + ' ' + start + '% ' + end + '%';
    start = end;
    return wedge;
  });

  return (
    <section className="survey-dash-card survey-chart">
      <header className="survey-card-heading"><h3>{title}</h3><span className="survey-sample" aria-label={'Amostra de ' + sample}>{formatSample(sample)}</span></header>
      {!sample ? <p className="survey-chart-note">Nenhuma resposta no recorte.</p> : !visible.length ? (
        <p className="survey-chart-note">Nenhuma opção recebeu votos.</p>
      ) : (
        <>
          {recorded === 0 && <p className="survey-chart-note">Nenhuma participante respondeu a esta pergunta.</p>}
          {kind === 'donut' && recorded > 0 && (
            <div className="survey-donut" aria-hidden="true" style={{ background: 'conic-gradient(' + [...wedges, '#f1e1e8 ' + start + '% 100%'].join(', ') + ')' }}>
              <span>{surveyNumber.format(recorded)}<small>responderam</small></span>
            </div>
          )}
          <ul className={kind === 'columns' ? 'survey-columns' : 'survey-chart-list'}>
            {visible.map(({ label, count }, index) => (
              <li key={label}>
                {kind === 'columns' && <span className="survey-column-track" aria-hidden="true"><i style={{ height: 100 * count / maximum + '%' }} /></span>}
                <div>
                  {kind === 'donut' && <i className="survey-chart-dot" aria-hidden="true" style={{ background: colors[index % colors.length] }} />}
                  <span>{labelFor(label)}</span><strong>{surveyNumber.format(count)} · {surveyPercent.format(surveyShare(count, sample))}</strong>
                </div>
                {kind === 'bars' && <span className="survey-bar-track" aria-hidden="true"><i style={{ width: surveyShare(count, sample) * 100 + '%' }} /></span>}
              </li>
            ))}
            {kind === 'donut' && sample > recorded && (
              <li><div><i className="survey-chart-dot survey-muted-dot" aria-hidden="true" /><span>Sem resposta</span><strong>{surveyNumber.format(sample - recorded)} · {surveyPercent.format(surveyShare(sample - recorded, sample))}</strong></div></li>
            )}
          </ul>
        </>
      )}
      {sample > 0 && limited && (
        <button className="survey-dash-link" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Mostrar apenas as 5 primeiras' : 'Ver todas as alternativas'}</button>
      )}
    </section>
  );
}

const dayLabel = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const monthLabel = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const fullLabel = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'UTC' });

export function SurveyTrend({ rows, sample }: { rows: SurveySlice[]; sample: number }) {
  const [period, setPeriod] = useState<SurveyPeriod>('week');
  const series = useMemo(() => surveySeries(rows, period), [rows, period]);
  const top = Math.max(1, ...series.map(point => point.count));
  const height = 140;
  const width = 640;
  const x = (index: number) => 6 + (width - 12) * (series.length === 1 ? .5 : index / (series.length - 1));
  const y = (count: number) => 10 + height * (1 - count / top);
  const ticks = [...new Set([top, Math.floor(top / 2), 0])];
  const points = series.map((point, index) => x(index) + ',' + y(point.count)).join(' ');

  return (
    <section className="survey-dash-card survey-trend">
      <header className="survey-card-heading">
        <div><h3>Evolução das respostas</h3><span className="survey-sample">{formatSample(sample)} · horário de Brasília</span></div>
        <div className="survey-field survey-period-field">
          <label className="survey-sr-only" htmlFor="survey-period">Período da evolução</label>
          <select id="survey-period" value={period} onChange={event => setPeriod(event.target.value as SurveyPeriod)}>
            <option value="day">Por dia</option><option value="week">Por semana</option><option value="month">Por mês</option>
          </select>
        </div>
      </header>
      {!series.length ? <p className="survey-chart-note">Nenhum envio no recorte.</p> : (
        <>
          <div className="survey-trend-plot">
            <div className="survey-trend-axis" aria-hidden="true">
              {ticks.map(tick => <span key={tick} style={{ top: y(tick) / 161 * 100 + '%' }}>{surveyNumber.format(tick)}</span>)}
            </div>
            <svg className="survey-trend-line" viewBox={'0 0 ' + width + ' 161'} preserveAspectRatio="none" role="img" aria-label={'Evolução das respostas. Pico de ' + top + ' no período. Os dados estão na tabela abaixo.'}>
              {ticks.map(tick => <line key={tick} x1="6" x2="634" y1={y(tick)} y2={y(tick)} />)}
              <polyline points={points} />
              {series.length <= 25 && series.map((point, index) => <circle key={point.date} cx={x(index)} cy={y(point.count)} r={series.length === 1 ? 5 : 3} />)}
            </svg>
          </div>
          <div className="survey-trend-dates" aria-hidden="true">
            {[...new Set([series[0].date, series[series.length - 1].date])].map(date => <span key={date}>{(period === 'month' ? monthLabel : dayLabel).format(new Date(date + 'T00:00:00Z'))}</span>)}
          </div>
          <details className="survey-trend-values">
            <summary>Ver dados por período</summary>
            {period === 'week' && <p className="survey-chart-note">As datas indicam a segunda-feira de cada semana.</p>}
            <div className="survey-table-scroll" role="region" tabIndex={0} aria-label="Dados de evolução das respostas">
              <table className="survey-table">
                <thead><tr><th scope="col">Período</th><th scope="col">Respostas</th><th scope="col">% do recorte</th></tr></thead>
                <tbody>{series.map(({ date, count }) => (
                  <tr key={date}><th scope="row">{(period === 'month' ? monthLabel : fullLabel).format(new Date(date + 'T00:00:00Z'))}</th><td>{surveyNumber.format(count)}</td><td>{surveyPercent.format(surveyShare(count, sample))}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
