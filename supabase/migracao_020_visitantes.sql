-- WESFIN - migração 020: visitantes do site público (home e guias).
-- Sem IP bruto, sem e-mail, sem ID de usuário: visitante_hash muda todo dia
-- (hash de IP + navegador + sal do servidor) e só estima únicos do dia.
-- RLS ligado e sem política: só a API, com a chave de serviço, lê e grava.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

create table if not exists public.visitantes_site (
  id             bigint generated always as identity primary key,
  criado_em      timestamptz not null default now(),
  dia            date not null,
  caminho        text not null check (char_length(caminho) between 1 and 160),
  origem_tipo    text not null check (origem_tipo in ('direto', 'busca', 'rede_social', 'campanha', 'site')),
  origem_nome    text not null check (char_length(origem_nome) between 1 and 120),
  referrer_host  text check (char_length(referrer_host) <= 120),
  utm_source     text check (char_length(utm_source) <= 60),
  utm_medium     text check (char_length(utm_medium) <= 60),
  utm_campaign   text check (char_length(utm_campaign) <= 80),
  dispositivo    text check (dispositivo in ('celular', 'computador', 'tablet')),
  navegador      text check (char_length(navegador) <= 40),
  pais           text check (pais ~ '^[A-Z]{2}$'),
  cidade         text check (char_length(cidade) <= 80),
  visitante_hash text not null check (char_length(visitante_hash) = 64)
);
create index if not exists visitantes_site_dia on public.visitantes_site (dia desc, id desc);
create index if not exists visitantes_site_origem on public.visitantes_site (origem_nome, dia desc);
create index if not exists visitantes_site_caminho on public.visitantes_site (caminho, dia desc);
alter table public.visitantes_site enable row level security;

-- Resumo do /admin calculado no banco, sem trazer linha por linha para a API.
create or replace function public.visitantes_resumo()
returns jsonb
language sql stable as $$
with
hoje as (select (now() at time zone 'America/Sao_Paulo')::date as dia),
periodos as (
  select
    jsonb_build_object('visitas', count(*) filter (where v.dia = h.dia),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia = h.dia)) as hoje,
    jsonb_build_object('visitas', count(*) filter (where v.dia >= h.dia - 6),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia >= h.dia - 6)) as ultimos7,
    jsonb_build_object('visitas', count(*) filter (where v.dia >= h.dia - 29),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia >= h.dia - 29)) as ultimos30,
    jsonb_build_object('visitas', count(*), 'visitantes', count(distinct v.visitante_hash)) as total
  from hoje h left join public.visitantes_site v on true
),
ultimos30 as (
  select v.* from public.visitantes_site v, hoje h where v.dia >= h.dia - 29
),
serie as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'dia', d.dia, 'visitas', coalesce(c.visitas, 0), 'visitantes', coalesce(c.visitantes, 0)
  ) order by d.dia), '[]'::jsonb) as dados
  from (select (h.dia - n)::date as dia from hoje h, generate_series(29, 0, -1) n) d
  left join (
    select dia, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by dia
  ) c using (dia)
),
origens as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select origem_nome as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by origem_nome order by visitas desc, nome limit 10
  ) x
),
tipos as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select origem_tipo as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by origem_tipo order by visitas desc, nome limit 10
  ) x
),
paginas as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select caminho as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by caminho order by visitas desc, nome limit 10
  ) x
),
campanhas as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select coalesce(utm_campaign, utm_source) as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes
    from ultimos30 where utm_campaign is not null or utm_source is not null
    group by coalesce(utm_campaign, utm_source) order by visitas desc, nome limit 10
  ) x
),
dispositivos as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select dispositivo as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by dispositivo order by visitas desc, nome limit 10
  ) x
),
navegadores as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select navegador as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by navegador order by visitas desc, nome limit 10
  ) x
),
paises as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select pais as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 where pais is not null group by pais order by visitas desc, nome limit 10
  ) x
),
recentes as (
  select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) as dados from (
    select criado_em, dia, caminho, origem_nome, origem_tipo, dispositivo, navegador, pais, cidade
    from public.visitantes_site order by criado_em desc, id desc limit 20
  ) x
)
select jsonb_build_object(
  'hoje', p.hoje, 'ultimos7', p.ultimos7, 'ultimos30', p.ultimos30, 'total', p.total,
  'serie', s.dados, 'origens', o.dados, 'tiposOrigem', t.dados, 'paginas', pg.dados,
  'campanhas', c.dados, 'dispositivos', d.dados, 'navegadores', n.dados,
  'paises', pa.dados, 'recentes', r.dados
)
from periodos p, serie s, origens o, tipos t, paginas pg, campanhas c,
  dispositivos d, navegadores n, paises pa, recentes r;
$$;
revoke all on function public.visitantes_resumo() from public, anon, authenticated;
