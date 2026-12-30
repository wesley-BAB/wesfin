-- WESFIN - migração 021: tempo de permanência ativo nas páginas públicas.
-- visita_id é um UUID anônimo gerado no navegador só para ligar a duração
-- à visita; duracao_segundos é tempo com a aba visível, teto de 1 hora.
-- Sem IP bruto e sem dado pessoal. Pode rodar mais de uma vez.

alter table public.visitantes_site
  add column if not exists visita_id uuid,
  add column if not exists duracao_segundos integer
    check (duracao_segundos is null or duracao_segundos between 0 and 3600);
create unique index if not exists visitantes_site_visita_id
  on public.visitantes_site (visita_id) where visita_id is not null;

create or replace function public.visitantes_resumo()
returns jsonb
language sql stable as $$
with
hoje as (select (now() at time zone 'America/Sao_Paulo')::date as dia),
periodos as (
  select
    jsonb_build_object(
      'visitas', count(*) filter (where v.dia = h.dia),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia = h.dia),
      'visitasComTempo', count(v.duracao_segundos) filter (where v.dia = h.dia),
      'tempoTotalSegundos', coalesce(sum(v.duracao_segundos) filter (where v.dia = h.dia), 0),
      'tempoMedioSegundos', case when count(v.duracao_segundos) filter (where v.dia = h.dia) > 0
        then round(avg(v.duracao_segundos) filter (where v.dia = h.dia))::int end,
      'tempoMedianaSegundos', case when count(v.duracao_segundos) filter (where v.dia = h.dia) > 0
        then round(percentile_cont(0.5) within group (order by v.duracao_segundos) filter (where v.dia = h.dia))::int end
    ) as hoje,
    jsonb_build_object(
      'visitas', count(*) filter (where v.dia >= h.dia - 6),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia >= h.dia - 6),
      'visitasComTempo', count(v.duracao_segundos) filter (where v.dia >= h.dia - 6),
      'tempoTotalSegundos', coalesce(sum(v.duracao_segundos) filter (where v.dia >= h.dia - 6), 0),
      'tempoMedioSegundos', case when count(v.duracao_segundos) filter (where v.dia >= h.dia - 6) > 0
        then round(avg(v.duracao_segundos) filter (where v.dia >= h.dia - 6))::int end,
      'tempoMedianaSegundos', case when count(v.duracao_segundos) filter (where v.dia >= h.dia - 6) > 0
        then round(percentile_cont(0.5) within group (order by v.duracao_segundos) filter (where v.dia >= h.dia - 6))::int end
    ) as ultimos7,
    jsonb_build_object(
      'visitas', count(*) filter (where v.dia >= h.dia - 29),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia >= h.dia - 29),
      'visitasComTempo', count(v.duracao_segundos) filter (where v.dia >= h.dia - 29),
      'tempoTotalSegundos', coalesce(sum(v.duracao_segundos) filter (where v.dia >= h.dia - 29), 0),
      'tempoMedioSegundos', case when count(v.duracao_segundos) filter (where v.dia >= h.dia - 29) > 0
        then round(avg(v.duracao_segundos) filter (where v.dia >= h.dia - 29))::int end,
      'tempoMedianaSegundos', case when count(v.duracao_segundos) filter (where v.dia >= h.dia - 29) > 0
        then round(percentile_cont(0.5) within group (order by v.duracao_segundos) filter (where v.dia >= h.dia - 29))::int end
    ) as ultimos30,
    jsonb_build_object(
      'visitas', count(*) filter (where v.id is not null),
      'visitantes', count(distinct v.visitante_hash) filter (where v.id is not null),
      'visitasComTempo', count(v.duracao_segundos) filter (where v.id is not null),
      'tempoTotalSegundos', coalesce(sum(v.duracao_segundos) filter (where v.id is not null), 0),
      'tempoMedioSegundos', case when count(v.duracao_segundos) filter (where v.id is not null) > 0
        then round(avg(v.duracao_segundos) filter (where v.id is not null))::int end,
      'tempoMedianaSegundos', case when count(v.duracao_segundos) filter (where v.id is not null) > 0
        then round(percentile_cont(0.5) within group (order by v.duracao_segundos) filter (where v.id is not null))::int end
    ) as total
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
    select origem_nome as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by origem_nome order by visitas desc, nome limit 10
  ) x
),
tipos as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select origem_tipo as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by origem_tipo order by visitas desc, nome limit 10
  ) x
),
paginas as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select caminho as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by caminho order by visitas desc, nome limit 10
  ) x
),
campanhas as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select coalesce(utm_campaign, utm_source) as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30 where utm_campaign is not null or utm_source is not null group by coalesce(utm_campaign, utm_source) order by visitas desc, nome limit 10
  ) x
),
dispositivos as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select dispositivo as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by dispositivo order by visitas desc, nome limit 10
  ) x
),
navegadores as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select navegador as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by navegador order by visitas desc, nome limit 10
  ) x
),
paises as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select pais as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30 where pais is not null group by pais order by visitas desc, nome limit 10
  ) x
),
recentes as (
  select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) as dados from (
    select criado_em, dia, caminho, origem_nome, origem_tipo, dispositivo, navegador, pais, cidade,
      duracao_segundos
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
