-- WESFIN - migração 008: consultas da WESIA.
--   "gerar relatório de dezembro"  -> entradas, gastos e investimentos do mês (+ maiores gastos)
--   "relatório anual"              -> o ano atual até o mês atual, com uma linha por mês
--   "mostrar entradas de dezembro" -> lista das entradas do mês
-- Palavras (comandos, períodos e meses) em robo_palavras e títulos em robo_respostas:
-- dá para treinar tudo pelo /admin.
-- Rode no SQL Editor do Supabase. Pode rodar mais de uma vez.

alter table public.robo_palavras drop constraint if exists robo_palavras_significado_check;
alter table public.robo_palavras add constraint robo_palavras_significado_check check (significado in (
  'tipo_saida', 'tipo_entrada', 'tipo_investimento', 'mensal', 'pendente', 'ontem', 'anteontem', 
  'hoje', 'sim', 'nao', 'ajuda', 'saldo', 'ignorar', 'relatorio', 'listar', 'periodo_ano', 
  'ano_passado', 'mes_atual', 'mes_passado', 'mes_01', 'mes_02', 'mes_03', 'mes_04', 'mes_05', 
  'mes_06', 'mes_07', 'mes_08', 'mes_09', 'mes_10', 'mes_11', 'mes_12'));

insert into public.robo_palavras (significado, palavra)
select s, unnest(p) from (values
  ('relatorio', array['relatorio', 'relatorios', 'resumo', 'balanco', 'extrato', 'fechamento']),
  ('listar', array['mostrar', 'mostra', 'mostre', 'listar', 'lista', 'liste', 'ver', 'veja', 'quais', 'exibir', 'exibe', 'consultar', 'consulta']),
  ('periodo_ano', array['anual', 'ano', 'este ano', 'esse ano', 'ano todo']),
  ('ano_passado', array['ano passado', 'ultimo ano']),
  ('mes_atual', array['este mes', 'esse mes', 'mes atual', 'mensal']),
  ('mes_passado', array['mes passado', 'ultimo mes']),
  ('mes_01', array['janeiro', 'jan']),
  ('mes_02', array['fevereiro', 'fev']),
  ('mes_03', array['marco', 'mar']),
  ('mes_04', array['abril', 'abr']),
  ('mes_05', array['maio', 'mai']),
  ('mes_06', array['junho', 'jun']),
  ('mes_07', array['julho', 'jul']),
  ('mes_08', array['agosto', 'ago']),
  ('mes_09', array['setembro', 'set']),
  ('mes_10', array['outubro', 'out']),
  ('mes_11', array['novembro', 'nov']),
  ('mes_12', array['dezembro', 'dez']),
  ('tipo_saida', array['gastos', 'despesas']),
  ('tipo_entrada', array['receitas', 'ganhos'])
) as t(s, p)
on conflict (significado, palavra) do nothing;

insert into public.robo_respostas (chave, texto, descricao) values
  ('relatorio_titulo', 'Relatório de {periodo}', 'Título do relatório ("gerar relatório de dezembro", "relatório anual"); {periodo} = mês ou ano'),
  ('lista_titulo', '{tipo} de {periodo}', 'Título da lista ("mostrar entradas de dezembro"); {tipo} = Entradas/Gastos/Investimentos/Lançamentos'),
  ('consulta_vazia', 'Nenhum lançamento em {periodo}.', 'Relatório ou lista sem nenhum lançamento no período')
on conflict (chave) do nothing;
