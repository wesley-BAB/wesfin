-- WESFIN - migração 013: WESIA oferece as categorias existentes depois do "Não".
--   Quando a categoria da frase não existe, a WESIA pergunta se deve criá-la. No Não,
--   em vez de só cancelar, ela mostra as categorias do usuário em botões (e Cancelar).
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

insert into public.robo_respostas (chave, texto, descricao) values
  ('escolher_categoria', 'Tudo bem, não vou criar a categoria. Quer usar uma das suas? Toque em uma delas ou em Cancelar.',
   'Depois do Não a criar a categoria: oferece as categorias existentes (botões)')
on conflict (chave) do nothing;
