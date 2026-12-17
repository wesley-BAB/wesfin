-- WESFIN - migração 018: previsão e alertas na WESIA.
--   Perguntas novas no chat, respondidas com contas feitas sobre os lançamentos (sem LLM):
--     previsao      "como vou fechar o mês?"
--     gasto_diario  "quanto posso gastar por dia?"
--     posso_gastar  "posso gastar 200 hoje?" (começo da frase; o valor vem depois)
--     fatura_alta   "minha fatura está alta?"
--     meta_ritmo    "vou bater minha meta?"
--     alertas       "alertas"
--   As frases ficam em robo_palavras (globais) e podem ser editadas no /admin.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

alter table public.robo_palavras drop constraint if exists robo_palavras_significado_check;
alter table public.robo_palavras add constraint robo_palavras_significado_check check (significado in (
  'tipo_saida', 'tipo_entrada', 'tipo_investimento', 'mensal', 'pendente', 'ontem', 'anteontem',
  'hoje', 'sim', 'nao', 'ajuda', 'saldo', 'ignorar', 'relatorio', 'listar', 'periodo_ano',
  'ano_passado', 'mes_atual', 'mes_passado', 'mes_01', 'mes_02', 'mes_03', 'mes_04', 'mes_05',
  'mes_06', 'mes_07', 'mes_08', 'mes_09', 'mes_10', 'mes_11', 'mes_12',
  'cartao', 'parcelas', 'fatura', 'metas', 'cotacao',
  'previsao', 'gasto_diario', 'posso_gastar', 'fatura_alta', 'meta_ritmo', 'alertas'));

insert into public.robo_palavras (significado, palavra)
select s, unnest(p) from (values
  ('previsao', array['como vou fechar o mes', 'como vai fechar o mes', 'como fecho o mes', 'como termina o mes', 'previsao', 'previsao do mes', 'fechamento do mes', 'vou fechar no azul', 'vou fechar no vermelho']),
  ('gasto_diario', array['quanto posso gastar por dia', 'quanto posso gastar hoje', 'quanto posso gastar', 'quanto da pra gastar por dia', 'quanto da para gastar por dia', 'gasto diario', 'limite diario', 'quanto posso gastar por dia ate o fim do mes']),
  ('posso_gastar', array['posso gastar', 'da pra gastar', 'da para gastar', 'consigo gastar', 'posso comprar']),
  ('fatura_alta', array['minha fatura esta alta', 'minha fatura ta alta', 'a fatura esta alta', 'a fatura ta alta', 'fatura esta alta', 'fatura alta', 'como esta minha fatura', 'como esta a fatura', 'minhas faturas estao altas']),
  ('meta_ritmo', array['vou bater minha meta', 'vou bater a meta', 'vou bater minhas metas', 'vou bater as metas', 'vou atingir minha meta', 'vou conseguir bater a meta', 'quando bato minha meta', 'ritmo das metas', 'previsao das metas']),
  ('alertas', array['alertas', 'alerta', 'avisos', 'tem algum alerta', 'algum alerta', 'meus alertas'])
) as t(s, p)
on conflict do nothing;
