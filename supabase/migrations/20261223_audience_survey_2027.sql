begin;

create schema if not exists audience_survey_private;
revoke all on schema audience_survey_private from public;
grant usage on schema audience_survey_private to anon, authenticated;

create table audience_survey_private.participants_2027 (
  email text primary key,
  response_id uuid not null unique
);

create table audience_survey_private.communication_opt_ins_2027 (
  email text primary key references audience_survey_private.participants_2027(email) on delete cascade,
  consented_at timestamptz not null default now()
);

create table public.audience_survey_responses_2027 (
  id uuid primary key default gen_random_uuid(),
  submitted_at timestamptz not null default now(),
  source text not null default '',
  state text not null,
  city text not null,
  answers jsonb not null,
  other jsonb not null,
  suggestion text not null
);

alter table audience_survey_private.participants_2027
  add foreign key (response_id) references public.audience_survey_responses_2027(id)
  on delete cascade deferrable initially deferred;

alter table audience_survey_private.participants_2027 enable row level security;
alter table audience_survey_private.communication_opt_ins_2027 enable row level security;
alter table public.audience_survey_responses_2027 enable row level security;
revoke all on audience_survey_private.participants_2027,
  audience_survey_private.communication_opt_ins_2027, public.audience_survey_responses_2027
  from public, anon, authenticated;
grant select on public.audience_survey_responses_2027,
  audience_survey_private.participants_2027,
  audience_survey_private.communication_opt_ins_2027 to authenticated;

create policy "Only administrators read survey responses"
  on public.audience_survey_responses_2027 for select to authenticated
  using ((select public.blog_is_owner()));

create policy "Only administrators read survey participant emails"
  on audience_survey_private.participants_2027 for select to authenticated
  using ((select public.blog_is_owner()));

create policy "Only administrators read survey communication opt-ins"
  on audience_survey_private.communication_opt_ins_2027 for select to authenticated
  using ((select public.blog_is_owner()));

-- The anonymous action can only perform this validated, atomic submission.
-- Participants and opt-ins stay outside the exposed API schemas.
create function audience_survey_private.submit_2027(submission jsonb)
returns text
language plpgsql security definer set search_path = ''
as $submit$
declare
  email_address text := lower(btrim(submission->>'email'));
  region text := coalesce(btrim(submission->>'state'), '');
  town text := coalesce(btrim(submission->>'city'), '');
  suggestion_text text := coalesce(btrim(submission->>'suggestion'), '');
  traffic_source text := lower(btrim(coalesce(submission->>'source', '')));
  response_id uuid := gen_random_uuid();
  raw_answers jsonb := submission->'answers';
  raw_other jsonb := coalesce(submission->'other', '{}'::jsonb);
  clean_answers jsonb := '{}'::jsonb;
  clean_other jsonb := '{}'::jsonb;
  selected jsonb;
  other_text text;
  question record;
begin
  if traffic_source !~ '^[a-z0-9][a-z0-9_.-]{0,49}$' then
    traffic_source := '';
  end if;

  if email_address is null or length(email_address) > 254
    or email_address !~ $email$^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$$email$
    or jsonb_typeof(raw_answers) is distinct from 'object'
    or jsonb_typeof(raw_other) is distinct from 'object'
    or length(town) > 120 or length(suggestion_text) > 4000
    or (region <> '' and not (region = any(array['Acre', 'Alagoas', 'Amapá', 'Amazonas', 'Bahia', 'Ceará', 'Distrito Federal', 'Espírito Santo', 'Goiás', 'Maranhão', 'Mato Grosso', 'Mato Grosso do Sul', 'Minas Gerais', 'Pará', 'Paraíba', 'Paraná', 'Pernambuco', 'Piauí', 'Rio de Janeiro', 'Rio Grande do Norte', 'Rio Grande do Sul', 'Rondônia', 'Roraima', 'Santa Catarina', 'São Paulo', 'Sergipe', 'Tocantins', 'Moro fora do Brasil']))) then
    raise exception 'Invalid survey submission' using errcode = '22023';
  end if;

  for question in
    select * from (values
      ('age', array['Menos de 18', '18 a 24', '25 a 29', '30 a 39', '40 a 49', '50 ou mais'], 1, 1),
      ('books', array['Menos de 1', '1 a 2', '3 a 5', '6 a 10', 'Mais de 10'], 1, 1),
      ('formats', array['Livro físico', 'E-book', 'Audiobook'], 0, 3),
      ('languages', array['Português', 'Inglês', 'Espanhol', 'Outros'], 0, 4),
      ('genres', array['Romance contemporâneo', 'Comédia romântica', 'Fantasia e romantasia', 'Suspense e mistério', 'Terror', 'Ficção científica e distopia', 'Drama', 'Romance de época', 'Dark romance', 'Não ficção', 'Outros'], 1, 3),
      ('tropes', array['De inimigas a amantes', 'De amigas a amantes', 'Segunda chance', 'Namoro falso', 'Diferença de idade', 'Romance lento', 'Amor proibido', 'Romance no trabalho', 'Maternidade', 'Sentimentos secretos', 'Colegas de apartamento/quarto', 'Relacionamentos mal resolvidos', 'Opostos se atraem', 'Outros'], 1, 5),
      ('kindle', array['Sim', 'Não', 'Assino ocasionalmente'], 0, 1),
      ('influences', array['Sinopse', 'Capa', 'Tropes', 'Preço e promoções', 'Indicações e resenhas', 'Trechos do livro', 'Disponibilidade no Kindle Unlimited', 'Autora', 'Popularidade nas redes sociais'], 1, 3),
      ('spending', array['Não costumo comprar', 'Até R$ 50', 'De R$ 51 a R$ 100', 'De R$ 101 a R$ 200', 'Mais de R$ 200', 'Prefiro não responder'], 0, 1),
      ('channels', array['Instagram', 'X (Twitter)', 'TikTok', 'WhatsApp', 'Blog'], 1, 5),
      ('content', array['Indicações de livros por tropes', 'Indicações de livros por gênero', 'Lançamentos literários', 'Promoções e ofertas', 'Resenhas e opiniões', 'Listas temáticas', 'Memes e humor', 'Notícias do universo literário', 'Entrevistas com autoras', 'Trechos de livros', 'Filmes e séries sáficas', 'Outros'], 1, 5),
      ('referral', array['Sim, várias vezes!', 'Sim, algumas vezes', 'Sim, uma vez', 'Ainda não'], 1, 1),
      ('projects', array['Leituras coletivas online', 'Clube do livro presencial', 'Maratonas literárias', 'Encontros com autoras', 'Comunidades de leitura', 'Desafios literários', 'Outros'], 0, 7)
    ) as definition(key, options, minimum, maximum)
  loop
    selected := coalesce(raw_answers->question.key, '[]'::jsonb);
    if jsonb_typeof(selected) <> 'array' then
      raise exception 'Invalid survey answer' using errcode = '22023';
    end if;
    if jsonb_array_length(selected) not between question.minimum and question.maximum
      or exists (
        select 1
        from jsonb_array_elements(selected) as item(value)
        where jsonb_typeof(item.value) <> 'string'
          or not ((item.value #>> '{}') = any(question.options))
      )
      or jsonb_array_length(selected) <> (select count(distinct value) from jsonb_array_elements(selected)) then
      raise exception 'Invalid survey answer' using errcode = '22023';
    end if;

    clean_answers := clean_answers || jsonb_build_object(question.key, selected);
    if selected ? 'Outros' and jsonb_typeof(raw_other->question.key) = 'string' then
      other_text := btrim(raw_other->>question.key);
      if length(other_text) > 200 then
        raise exception 'Invalid survey answer' using errcode = '22023';
      end if;
      if other_text <> '' then
        clean_other := clean_other || jsonb_build_object(question.key, other_text);
      end if;
    end if;
  end loop;

  insert into audience_survey_private.participants_2027(email, response_id)
    values (email_address, response_id) on conflict (email) do nothing;
  if not found then
    return 'duplicate';
  end if;

  insert into public.audience_survey_responses_2027(id, state, city, source, answers, other, suggestion)
    values (response_id, region, town, traffic_source, clean_answers, clean_other, suggestion_text);

  if submission->'consent' = 'true'::jsonb then
    insert into audience_survey_private.communication_opt_ins_2027(email) values (email_address);
  end if;
  return 'accepted';
end;
$submit$;

revoke all on function audience_survey_private.submit_2027(jsonb) from public, anon, authenticated;
grant execute on function audience_survey_private.submit_2027(jsonb) to anon, authenticated;

create function public.submit_audience_survey_2027(submission jsonb)
returns text
language sql security invoker set search_path = ''
as $$ select audience_survey_private.submit_2027(submission) $$;

revoke all on function public.submit_audience_survey_2027(jsonb) from public, anon, authenticated;
grant execute on function public.submit_audience_survey_2027(jsonb) to anon, authenticated;

create function audience_survey_private.filtered_2027(filters jsonb)
returns setof public.audience_survey_responses_2027
language sql stable security invoker set search_path = ''
as $$
  select response.*
  from public.audience_survey_responses_2027 as response
  where not exists (
    select 1
    from jsonb_each_text(coalesce(filters, '{}'::jsonb)) as filter(key, value)
    where filter.value <> ''
      and not coalesce(case filter.key
        when 'state' then response.state = filter.value
        when 'city' then lower(response.city) = lower(btrim(filter.value))
        when 'source' then response.source = filter.value
        else (response.answers->filter.key) ? filter.value
      end, false)
  )
$$;

revoke all on function audience_survey_private.filtered_2027(jsonb) from public, anon, authenticated;
grant execute on function audience_survey_private.filtered_2027(jsonb) to authenticated;

create function public.audience_survey_results_2027(filters jsonb default '{}', open_page integer default 1)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if public.blog_is_owner() is not true then
    raise exception 'Survey administrator access required' using errcode = '42501';
  end if;

  return (
    with matched as materialized (
      select * from audience_survey_private.filtered_2027(filters)
    ),
    counts as (
      select question.key, selected.value, count(*) as count
      from matched
      cross join lateral jsonb_each(answers) as question
      cross join lateral jsonb_array_elements_text(question.value) as selected
      group by question.key, selected.value
      union all
      select 'state', state, count(*) from matched where state <> '' group by state
      union all
      select 'source', source, count(*) from matched group by source
    ),
    charts as (
      select key, jsonb_object_agg(value, count) as options from counts group by key
    ),
    open_answers as (
      select id, submitted_at, other, suggestion from matched where other <> '{}'::jsonb or suggestion <> ''
    ),
    open_slice as (
      select id, submitted_at, other, suggestion from open_answers
      order by submitted_at desc, id desc limit 20 offset ((greatest(open_page, 1)::bigint - 1) * 20)
    )
    select jsonb_build_object(
      'total', (select count(*) from public.audience_survey_responses_2027),
      'matched', (select count(*) from matched),
      'counts', coalesce((select jsonb_object_agg(key, options) from charts), '{}'::jsonb),
      'sources', (select coalesce(jsonb_agg(source order by source), '[]'::jsonb)
        from (select distinct source from public.audience_survey_responses_2027 where source <> '') as sources),
      'openTotal', (select count(*) from open_answers),
      'openAnswers', coalesce((select jsonb_agg(to_jsonb(open_slice) order by submitted_at desc, id desc) from open_slice), '[]'::jsonb)
    )
  );
end;
$$;

create function public.audience_survey_cross_2027(filters jsonb, row_question text, column_question text)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if public.blog_is_owner() is not true then
    raise exception 'Survey administrator access required' using errcode = '42501';
  end if;

  return (
    with pairs as (
      select row_option.value as row_value, col_option.value as column_value, count(*) as count
      from audience_survey_private.filtered_2027(filters) as response
      cross join lateral jsonb_array_elements_text(case when row_question = 'state'
        then jsonb_build_array(nullif(response.state, '')) else response.answers->row_question end) as row_option
      cross join lateral jsonb_array_elements_text(case when column_question = 'state'
        then jsonb_build_array(nullif(response.state, '')) else response.answers->column_question end) as col_option
      where row_option.value is not null and col_option.value is not null
      group by row_option.value, col_option.value
    ),
    cells as (
      select row_value, jsonb_object_agg(column_value, count) as counts from pairs group by row_value
    )
    select coalesce(jsonb_object_agg(row_value, counts), '{}'::jsonb) from cells
  );
end;
$$;

create function public.audience_survey_contacts_2027(contact_page integer default 1)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if public.blog_is_owner() is not true then
    raise exception 'Survey administrator access required' using errcode = '42501';
  end if;

  return (
    with contact_slice as (
      select participant.email, response.submitted_at, response.source, opt_in.consented_at
      from audience_survey_private.participants_2027 as participant
      join public.audience_survey_responses_2027 as response on response.id = participant.response_id
      left join audience_survey_private.communication_opt_ins_2027 as opt_in on opt_in.email = participant.email
      order by response.submitted_at desc, response.id desc
      limit 20 offset ((greatest(contact_page, 1)::bigint - 1) * 20)
    )
    select jsonb_build_object(
      'total', (select count(*) from audience_survey_private.participants_2027),
      'contacts', coalesce((select jsonb_agg(to_jsonb(contact_slice)) from contact_slice), '[]'::jsonb)
    )
  );
end;
$$;

create function public.audience_survey_export_2027(communications_only boolean)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if public.blog_is_owner() is not true then
    raise exception 'Survey administrator access required' using errcode = '42501';
  end if;

  if communications_only then
    return (
      select coalesce(jsonb_agg(jsonb_build_object('email', email, 'consented_at', consented_at)
        order by consented_at, email), '[]'::jsonb)
      from audience_survey_private.communication_opt_ins_2027
    );
  end if;

  return (
    select coalesce(jsonb_agg(to_jsonb(response) || jsonb_build_object('email', participant.email)
      order by response.submitted_at, response.id), '[]'::jsonb)
    from public.audience_survey_responses_2027 as response
    left join audience_survey_private.participants_2027 as participant on participant.response_id = response.id
  );
end;
$$;

revoke all on function public.audience_survey_results_2027(jsonb, integer),
  public.audience_survey_cross_2027(jsonb, text, text), public.audience_survey_contacts_2027(integer),
  public.audience_survey_export_2027(boolean) from public, anon, authenticated;
grant execute on function public.audience_survey_results_2027(jsonb, integer),
  public.audience_survey_cross_2027(jsonb, text, text), public.audience_survey_contacts_2027(integer),
  public.audience_survey_export_2027(boolean) to authenticated;

commit;
