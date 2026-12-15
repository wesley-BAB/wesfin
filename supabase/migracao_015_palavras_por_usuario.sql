-- WESFIN - migração 015: vocabulário por usuário (fase 3).
--   * robo_palavras.usuario_id: null = vale para todos (global); preenchido = só para aquele
--     usuário. A WESIA mescla as globais com as do usuário da conversa.
--   * Palavra confirmada no chat ("Você quis dizer...?" -> Sim) passa a entrar só para quem
--     confirmou. Quando 3+ usuários aprendem a mesma palavra com o mesmo significado, o /admin
--     sugere promover para global (sempre com aprovação manual).
--   * Unicidade: a mesma palavra/significado uma vez por dono; NULLS NOT DISTINCT faz a global
--     contar como um dono só (sem isso, duas globais iguais passariam).
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

alter table public.robo_palavras add column if not exists usuario_id uuid references public.usuarios(id) on delete cascade;

alter table public.robo_palavras drop constraint if exists robo_palavras_significado_palavra_key;
alter table public.robo_palavras drop constraint if exists robo_palavras_unica;
alter table public.robo_palavras add constraint robo_palavras_unica unique nulls not distinct (significado, palavra, usuario_id);

create index if not exists robo_palavras_do_usuario on public.robo_palavras (usuario_id) where usuario_id is not null;
