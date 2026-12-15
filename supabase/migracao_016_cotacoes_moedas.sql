-- WESFIN - migração 016: mais moedas no câmbio da WESIA (fase 4).
--   "cotação do bitcoin", "libra hoje", "100 pesos argentinos": a WESIA busca o par na
--   AwesomeAPI (pública, sem chave) e guarda a última cotação de cada moeda na tabela cotacoes.
--   A tela Câmbio continua só com dólar e euro.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

alter table public.cotacoes drop constraint if exists cotacoes_moeda_check;
alter table public.cotacoes add constraint cotacoes_moeda_check check (moeda in (
  'USD', 'EUR', 'GBP', 'ARS', 'BTC', 'ETH', 'JPY', 'CAD', 'CHF', 'AUD', 'CNY'));
-- Bitcoin passa de R$ 100 mil e o peso argentino tem 8 casas: amplia a precisão.
alter table public.cotacoes alter column compra type numeric(18, 8);
alter table public.cotacoes alter column venda type numeric(18, 8);
alter table public.cotacoes alter column maxima type numeric(18, 8);
alter table public.cotacoes alter column minima type numeric(18, 8);
