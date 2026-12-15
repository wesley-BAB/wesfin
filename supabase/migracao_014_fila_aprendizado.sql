-- WESFIN - migração 014: WESIA aprende com o uso (fases 1, 2 e 4).
--   * robo_fila: frases que a WESIA não entendeu, completou pelo registro guiado, ou sobre as
--     quais perguntou (categoria, correção, confirmação). O /admin revisa e aprova/rejeita.
--     Enquanto pendente, a mesma frase normalizada + evento não duplica: soma `ocorrencias`.
--     O Sim/Não da confirmação soma em `confirmacoes`/`negacoes` (dado rotulado).
--   * robo_sugestoes_llm: leitura proposta pelo LLM (fallback desligado por padrão), guardada
--     até o usuário confirmar. Nada é gravado a partir do LLM sem o Sim do usuário.
--   * texto confirmar_lancamento ("Entendi saída de R$ 400,00 em Mercado. Confirma?").
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

create table if not exists public.robo_fila (
  id                     uuid primary key default gen_random_uuid(),
  criado_em              timestamptz not null default now(),
  ultima_em              timestamptz not null default now(),   -- última ocorrência
  usuario_id             uuid references public.usuarios(id) on delete set null,  -- quem disse primeiro
  frase_original         text not null,
  frase_normalizada      text not null,   -- sem acento, minúsculas, números trocados por {n}
  tipo_evento            text not null check (tipo_evento in (
                           'nao_entendi', 'faltou_tipo', 'faltou_valor', 'faltou_descricao',
                           'categoria_desconhecida', 'correcao_ortografica', 'ambiguidade')),
  interpretacao_parcial  jsonb,           -- { tipo, valor, categoria, data, confianca, origem }
  sugestao_significado   text,
  sugestao_palavra       text,
  status                 text not null default 'pendente' check (status in ('pendente', 'aprovada', 'rejeitada', 'promovida')),
  ocorrencias            integer not null default 1,
  confirmacoes           integer not null default 0,
  negacoes               integer not null default 0,
  revisado_por           text,
  revisado_em            timestamptz,
  observacao             text
);
-- Deduplicação só entre as pendentes: depois de revisada, a frase pode voltar à fila.
create unique index if not exists robo_fila_pendente_unica on public.robo_fila (frase_normalizada, tipo_evento) where status = 'pendente';
create index if not exists robo_fila_revisao on public.robo_fila (status, ocorrencias desc, criado_em, id);
alter table public.robo_fila enable row level security;

-- Grava ou soma uma ocorrência (atômico: duas mensagens iguais ao mesmo tempo não duplicam).
create or replace function public.robo_fila_registrar(
  p_usuario uuid, p_frase text, p_normalizada text, p_tipo text,
  p_parcial jsonb, p_significado text, p_palavra text
) returns uuid language sql as $$
  insert into public.robo_fila (usuario_id, frase_original, frase_normalizada, tipo_evento, interpretacao_parcial, sugestao_significado, sugestao_palavra)
  values (p_usuario, p_frase, p_normalizada, p_tipo, p_parcial, p_significado, p_palavra)
  on conflict (frase_normalizada, tipo_evento) where status = 'pendente' do update set
    ocorrencias = robo_fila.ocorrencias + 1,
    ultima_em = now(),
    interpretacao_parcial = coalesce(excluded.interpretacao_parcial, robo_fila.interpretacao_parcial),
    sugestao_significado = coalesce(robo_fila.sugestao_significado, excluded.sugestao_significado),
    sugestao_palavra = coalesce(robo_fila.sugestao_palavra, excluded.sugestao_palavra)
  returning id;
$$;
revoke all on function public.robo_fila_registrar(uuid, text, text, text, jsonb, text, text) from public, anon, authenticated;

-- Desfecho do Sim/Não numa confirmação: rótulo para o treino.
create or replace function public.robo_fila_desfecho(p_normalizada text, p_tipo text, p_confirmou boolean)
returns void language sql as $$
  update public.robo_fila set
    confirmacoes = confirmacoes + case when p_confirmou then 1 else 0 end,
    negacoes = negacoes + case when p_confirmou then 0 else 1 end
  where frase_normalizada = p_normalizada and tipo_evento = p_tipo and status = 'pendente';
$$;
revoke all on function public.robo_fila_desfecho(text, text, boolean) from public, anon, authenticated;

-- Totais para o /admin (por status e por tipo de evento).
create or replace function public.robo_fila_resumo()
returns table (status text, tipo_evento text, itens bigint, ocorrencias bigint) language sql stable as $$
  select f.status, f.tipo_evento, count(*), coalesce(sum(f.ocorrencias), 0)
  from public.robo_fila f group by f.status, f.tipo_evento;
$$;
revoke all on function public.robo_fila_resumo() from public, anon, authenticated;

create table if not exists public.robo_sugestoes_llm (
  id              uuid primary key default gen_random_uuid(),
  usuario_id      uuid not null references public.usuarios(id) on delete cascade,
  frase           text not null,
  interpretacao   jsonb not null,   -- já validada: { tipo, valor, descricao, categoria_sugerida, data, confianca }
  criado_em       timestamptz not null default now(),
  usado_em        timestamptz       -- preenchido no Sim/Não (uma sugestão vale uma vez)
);
create index if not exists robo_sugestoes_llm_usuario on public.robo_sugestoes_llm (usuario_id, criado_em);
alter table public.robo_sugestoes_llm enable row level security;

insert into public.robo_respostas (chave, texto, descricao) values
  ('confirmar_lancamento', 'Entendi {lancamento}. Confirma?',
   'Confiança média ou frase ambígua: confirma antes de gravar; {lancamento} = "saída de R$ 400,00 em Mercado"')
on conflict (chave) do nothing;
