-- WESFIN - migração 011: câmbio (dólar e euro).
--   * cotacoes: última cotação de cada moeda (AwesomeAPI, pública e sem chave), guardada no banco.
--     A API do WESFIN só consulta de novo depois de 5 minutos e, se a fonte cair,
--     responde com a última cotação salva.
--   * WESIA: comando "dólar" / "euro" / "cotação" (mensagem inteira) mostra as cotações.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

create table if not exists public.cotacoes (
  moeda          text primary key check (moeda in ('USD', 'EUR')),
  compra         numeric(12, 4) not null,   -- bid: quanto pagam pela moeda (moeda -> real)
  venda          numeric(12, 4) not null,   -- ask: quanto custa comprar a moeda (real -> moeda)
  variacao       numeric(8, 4) not null,    -- % no dia
  maxima         numeric(12, 4),
  minima         numeric(12, 4),
  cotado_em      timestamptz not null,      -- horário da cotação na fonte
  atualizado_em  timestamptz not null default now()
);
alter table public.cotacoes enable row level security;

alter table public.robo_palavras drop constraint if exists robo_palavras_significado_check;
alter table public.robo_palavras add constraint robo_palavras_significado_check check (significado in (
  'tipo_saida', 'tipo_entrada', 'tipo_investimento', 'mensal', 'pendente', 'ontem', 'anteontem',
  'hoje', 'sim', 'nao', 'ajuda', 'saldo', 'ignorar', 'relatorio', 'listar', 'periodo_ano',
  'ano_passado', 'mes_atual', 'mes_passado', 'mes_01', 'mes_02', 'mes_03', 'mes_04', 'mes_05',
  'mes_06', 'mes_07', 'mes_08', 'mes_09', 'mes_10', 'mes_11', 'mes_12',
  'cartao', 'parcelas', 'fatura', 'metas', 'cotacao'));

insert into public.robo_palavras (significado, palavra)
select s, unnest(p) from (values
  ('cotacao', array['dolar', 'euro', 'cotacao', 'cotacoes', 'cambio', 'dolar hoje', 'euro hoje'])
) as t(s, p)
on conflict (significado, palavra) do nothing;
