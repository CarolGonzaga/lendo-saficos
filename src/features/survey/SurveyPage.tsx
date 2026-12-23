import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { emailPattern, otherOption, states, surveyHost, surveySteps } from './questions';
import { surveySource } from './source';
import './survey.css';

type Answers = Record<string, string[]>;
const intro = 'Estamos planejando o Lendo Sáficos para 2027 e queremos conhecer melhor seus gostos, hábitos de leitura e o que você gostaria de ver por aqui!';
const privacy = 'Usaremos suas respostas para entender os hábitos da comunidade e planejar o conteúdo e os projetos do Lendo Sáficos em 2027. Também registramos o canal de origem quando ele vem indicado no link. Seu e-mail serve para evitar respostas duplicadas. Só usaremos esse endereço para enviar novidades se você autorizar abaixo.';

export default function SurveyPage() {
  const [step, setStep] = useState(-1);
  const [answers, setAnswers] = useState<Answers>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sendError, setSendError] = useState('');
  const [busy, setBusy] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLElement>(null);
  const sending = useRef(false);
  const active = surveySteps[step];
  const last = step === surveySteps.length - 1;
  const home = window.location.hostname === surveyHost ? 'https://www.lendosaficos.com.br/' : '/';

  useEffect(() => {
    if (step < 0) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step]);

  function clearError(id: string) {
    setErrors(previous => ({ ...previous, [id]: '' }));
    setSendError('');
  }

  function write(id: string, value: string) {
    setTexts(previous => ({ ...previous, [id]: value }));
    clearError(id);
  }

  function select(id: string, option: string, multiple: boolean, limit?: number) {
    setAnswers(previous => {
      const values = previous[id] || [];
      if (!multiple) return { ...previous, [id]: option ? [option] : [] };
      if (values.includes(option)) return { ...previous, [id]: values.filter(value => value !== option) };
      if (limit && values.length >= limit) return previous;
      return { ...previous, [id]: [...values, option] };
    });
    clearError(id);
  }

  function go(next: number) {
    setErrors({});
    setSendError('');
    setStep(next);
    if (next < 0) window.scrollTo({ top: 0, behavior: 'instant' });
  }

  async function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active || sending.current) return;

    const issues: Record<string, string> = {};
    for (const question of active.questions) {
      const values = answers[question.id] || [];
      if (question.id === 'email' && !emailPattern.test((texts.email || '').trim())) {
        issues.email = 'Informe um endereço de e-mail válido.';
      } else if ('options' in question && question.required && !values.length) {
        issues[question.id] = 'Selecione uma opção para continuar.';
      }
    }
    setErrors(issues);
    const [first] = Object.keys(issues);
    if (first) {
      panel.current?.querySelector<HTMLElement>('#survey-' + first + ' :is(input, select, textarea)')?.focus();
      return;
    }

    if (!last) {
      go(step + 1);
      return;
    }

    sending.current = true;
    setBusy(true);
    setSendError('');
    try {
      if (!supabase) throw new Error('Serviço indisponível');
      const other = Object.fromEntries(Object.entries(answers)
        .filter(([id, values]) => values.includes(otherOption) && texts[id + '-other']?.trim())
        .map(([id]) => [id, texts[id + '-other'].trim()]));
      const { data, error } = await supabase.rpc('submit_audience_survey_2027', {
        submission: {
          email: texts.email.trim(),
          state: texts.state || '',
          city: texts.city?.trim() || '',
          suggestion: texts.suggestion?.trim() || '',
          source: surveySource(window.location.search),
          answers,
          other,
          consent,
        },
      });
      if (error) throw error;
      if (data === 'duplicate') {
        setStep(0);
        setErrors({ email: 'Este e-mail já respondeu à pesquisa. Revise o endereço informado.' });
        return;
      }
      if (data !== 'accepted') throw new Error('Resposta inesperada');
      setAnswers({});
      setTexts({});
      setConsent(false);
      setStep(surveySteps.length);
    } catch {
      setSendError('Não foi possível enviar suas respostas agora. Tente novamente.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="survey-site">
      <header className="survey-header">
        <a href={home} aria-label="Lendo Sáficos, página inicial"><img src="/site-assets/lendo-saficos-logo.png" alt="Lendo Sáficos" width="112" /></a>
        <a className="survey-home-link" href={home}><span aria-hidden="true">←</span> Voltar ao site</a>
      </header>
      <main className="survey-main" ref={panel}>
        {!active ? (
          <section className="survey-hero" aria-labelledby="survey-title">
            <div className="survey-hero-copy" key={step}>
              <p className="survey-kicker">Pesquisa de público 2027</p>
              <h1 id="survey-title" tabIndex={-1} ref={heading}>{step < 0 ? 'Me conta um pouco sobre você? 💜' : 'Obrigada por fazer parte disso! 💜'}</h1>
              <p className="survey-lead">{step < 0 ? intro : 'Suas respostas vão nos ajudar a construir um Lendo Sáficos cada vez mais conectado com a nossa comunidade. Nos vemos em 2027!'}</p>
              {step < 0 ? (
                <>
                  <button className="survey-button survey-primary" type="button" onClick={() => go(0)}>Participar da pesquisa <span aria-hidden="true">→</span></button>
                  <p className="survey-time"><span aria-hidden="true">◷</span> Cerca de 3 minutos</p>
                </>
              ) : <a className="survey-button survey-primary" href={home}>Voltar ao Lendo Sáficos <span aria-hidden="true">→</span></a>}
            </div>
            <div className="survey-hero-art" aria-hidden="true">
              <div className="survey-art-cover">
                <img src="/site-assets/lendo-saficos-logo.png" alt="" />
              </div>
              <span className="survey-sparkle survey-sparkle-top">✦</span>
              <span className="survey-sparkle survey-sparkle-bottom">✧</span>
            </div>
          </section>
        ) : (
          <div className="survey-flow">
            <aside className="survey-progress-card" aria-label="Progresso da pesquisa">
              <p className="survey-kicker">Pesquisa de público 2027</p>
              <div className="survey-progress-label" id="survey-progress-label">Etapa {step + 1} de {surveySteps.length}</div>
              <progress aria-labelledby="survey-progress-label" value={step + 1} max={surveySteps.length} />
              <ol className="survey-step-list">
                {surveySteps.map((item, index) => (
                  <li key={item.title} aria-current={step === index ? 'step' : undefined}>
                    {index < step ? (
                      <button type="button" disabled={busy} onClick={() => go(index)}><span aria-hidden="true">✓</span>{item.title}</button>
                    ) : (
                      <span><span aria-hidden="true">{index + 1}</span>{item.title}</span>
                    )}
                  </li>
                ))}
              </ol>
            </aside>
            <form className="survey-form" onSubmit={event => void advance(event)} noValidate>
              <div className="survey-form-content" key={step}>
                <h1 tabIndex={-1} ref={heading}>{active.title}</h1>
                <fieldset className="survey-stage" disabled={busy}>
                  <legend className="survey-sr-only">{active.title}</legend>
                  {active.questions.map(question => {
                    const { id, title, required } = question;
                    const error = errors[id];
                    const description = error ? id + '-error' : undefined;
                    const selected = answers[id] || [];
                    const limit = 'options' in question ? question.limit : undefined;
                    return (
                      <fieldset className="survey-question" id={'survey-' + id} key={id} aria-describedby={[limit ? id + '-limit' : '', description].filter(Boolean).join(' ') || undefined}>
                        <legend>{title}{required && <span className="survey-required"><span aria-hidden="true"> *</span><span className="survey-sr-only"> (obrigatória)</span></span>}</legend>
                        {!required && <p className="survey-hint">Opcional</p>}
                        {'options' in question ? (
                          <>
                            {limit && <p className="survey-hint survey-limit" id={id + '-limit'}>Escolha até {limit} opções <span aria-live="polite">{selected.length} de {limit}</span></p>}
                            <div className="survey-options">
                              {question.options.map(option => (
                                <label className="survey-option" key={option}>
                                  <input type={question.multiple ? 'checkbox' : 'radio'} name={id} checked={selected.includes(option)} aria-invalid={error ? true : undefined} aria-describedby={description} disabled={Boolean(limit && selected.length >= limit && !selected.includes(option))}
                                    onChange={() => select(id, option, Boolean(question.multiple), limit)} />
                                  <span>{option}</span>
                                </label>
                              ))}
                            </div>
                            {!required && !question.multiple && selected.length > 0 && <button className="survey-clear" type="button" onClick={() => select(id, '', false)}>Limpar escolha</button>}
                            {selected.includes(otherOption) && (
                              <label className="survey-field survey-other">
                                Qual outra opção?
                                <input type="text" maxLength={200} value={texts[id + '-other'] || ''} onChange={event => write(id + '-other', event.target.value)} />
                              </label>
                            )}
                          </>
                        ) : question.field === 'email' ? (
                          <input className="survey-input" type="email" aria-label={title} aria-invalid={error ? true : undefined} aria-describedby={description} required maxLength={254} autoComplete="email" placeholder="seuemail@exemplo.com" value={texts.email || ''} onChange={event => write('email', event.target.value)} />
                        ) : question.field === 'location' ? (
                          <div className="survey-location">
                            <div className="survey-field">
                              <label htmlFor="survey-state-input">Estado</label>
                              <select id="survey-state-input" autoComplete="address-level1" value={texts.state || ''} onChange={event => write('state', event.target.value)}>
                                <option value="">Selecione o estado</option>
                                {states.map(state => <option key={state}>{state}</option>)}
                              </select>
                            </div>
                            <label className="survey-field">Cidade
                              <input autoComplete="address-level2" maxLength={120} value={texts.city || ''} onChange={event => write('city', event.target.value)} />
                            </label>
                          </div>
                        ) : (
                          <textarea className="survey-input" aria-label={title} rows={5} maxLength={4000} value={texts.suggestion || ''} onChange={event => write('suggestion', event.target.value)} />
                        )}
                        {error && <p className="survey-error" id={description} role="alert">{error}</p>}
                      </fieldset>
                    );
                  })}
                  {last && (
                    <section className="survey-privacy" aria-labelledby="survey-privacy-title">
                      <h2 id="survey-privacy-title">Privacidade e comunicação</h2>
                      <p>{privacy}</p>
                      <label className="survey-option">
                        <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
                        <span>Aceito receber novidades, indicações literárias e informações sobre os projetos do Lendo Sáficos por e-mail.</span>
                      </label>
                    </section>
                  )}
                </fieldset>
              </div>
              <footer className="survey-actions">
                {sendError && <p className="survey-error" role="alert">{sendError}</p>}
                <div>
                  <button className="survey-button survey-secondary" type="button" disabled={busy} onClick={() => go(step - 1)}><span aria-hidden="true">←</span> Voltar</button>
                  <button className="survey-button survey-primary" disabled={busy} type="submit">{busy ? 'Enviando…' : last ? 'Enviar minhas respostas' : 'Continuar'} <span aria-hidden="true">→</span></button>
                </div>
              </footer>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
