-- WESFIN - migração 007: WESIA mais esperta.
--   * novo significado "ignorar": pronomes e palavras a mais tirados da frase ("eu", "meu", "registra"...)
--   * mais verbos de tipo ("pagar", "comprei", "vendi"...)
--   * textos da correção por palavra parecida ("Você quis dizer...?") e do aviso de que aprendeu
-- Palavras aprendidas no chat entram em robo_palavras como as outras (dá para desativar no /admin).
-- Rode no SQL Editor do Supabase. Pode rodar mais de uma vez.

alter table public.robo_palavras drop constraint if exists robo_palavras_significado_check;
alter table public.robo_palavras add constraint robo_palavras_significado_check check (significado in (
  'tipo_saida', 'tipo_entrada', 'tipo_investimento',
  'mensal', 'pendente', 'ontem', 'anteontem', 'hoje',
  'sim', 'nao',
  'ajuda', 'saldo',
  'ignorar'));

insert into public.robo_palavras (significado, palavra)
select s, unnest(p) from (values
  ('tipo_saida',   array['gastar', 'pagar', 'comprei', 'compra']),
  ('tipo_entrada', array['receber', 'vendi']),
  ('ignorar',      array['eu', 'me', 'mim', 'meu', 'minha', 'meus', 'minhas', 'voce', 'vc', 'ele', 'ela', 'eles', 'elas', 'a gente',
                         'acabei', 'agora', 'ai', 'ne', 'entao', 'ja', 'so', 'foi', 'oi', 'ola', 'por favor', 'pfv', 'pf', 'wesia',
                         'registra', 'registre', 'registrar', 'lanca', 'lance', 'lancar', 'anota', 'anote', 'anotar',
                         'coloca', 'coloque', 'colocar', 'bota', 'botar'])
) as t(s, p)
on conflict (significado, palavra) do nothing;

insert into public.robo_respostas (chave, texto, descricao) values
  ('pergunta_correcao', 'Não conheço todas essas palavras. Você quis dizer "{frase}"?', 'Palavra parecida com uma conhecida; {frase} = a mensagem corrigida'),
  ('aprendi', 'Aprendi! Da próxima vez entendo {palavras}.', 'Depois do Sim na correção; {palavras} = as palavras aprendidas')
on conflict (chave) do nothing;
