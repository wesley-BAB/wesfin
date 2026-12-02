-- WESFIN - migração 006: textos do registro guiado da WESIA (botões tipo → valor → categoria).
-- Rode no SQL Editor do Supabase. Pode rodar mais de uma vez.
insert into robo_respostas (chave, texto, descricao) values
  ('guia_nao_entendi', 'Não consegui entender tudo. Vamos por partes?', 'Registro guiado: quando a mensagem não é entendida'),
  ('guia_tipo', 'O que você quer registrar?', 'Registro guiado: pergunta do tipo (botões Gasto/Entrada/Investimento)'),
  ('guia_valor', 'Qual o valor? Digite só o número, ex.: 50 ou 32,90', 'Registro guiado: pergunta do valor'),
  ('guia_valor_invalido', 'Não entendi o valor. Digite só o número, ex.: 50 ou 32,90', 'Registro guiado: valor digitado não entendido'),
  ('guia_categoria', 'Em qual categoria? Toque em uma ou digite o nome de uma nova.', 'Registro guiado: pergunta da categoria (botões)'),
  ('guia_fim', 'Quer fazer outro lançamento?', 'Depois de registrar: botões Novo lançamento / Encerrar')
on conflict (chave) do nothing;
