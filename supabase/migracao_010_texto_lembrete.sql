-- WESFIN - migração 010: o texto do lembrete (009) foi gravado com "\n" literal em vez de quebra de linha.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

update public.robo_respostas
set texto = replace(texto, chr(92) || 'n', chr(10))
where chave = 'lembrete_inicio';
