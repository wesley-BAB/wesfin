-- WESFIN - migração 019: autonomia da WESIA (aprende, mede, promove e coloca em quarentena).
--   * wesia_eventos: cada frase processada (chat, voz, importação, OCR, Pix/boleto), a leitura,
--     a confiança com os motivos, a ação tomada e a resposta do usuário (confirmou, editou,
--     desfez...). `sinais` guarda o que o desfecho ensina (+1/-1 por regra e categoria).
--     `frase` é do próprio usuário; para uso global só `frase_anonima` (null se pode ter dado pessoal).
--   * wesia_candidatos: palavra/expressão aprendida com um significado e o estado no ciclo
--     individual -> candidato_global -> promovido -> quarentena / rejeitado.
--   * wesia_auditoria: toda mudança de estado com quem fez, quando, motivo e evidências.
--   * wesia_config: limites de confiança, promoção, quarentena e o liga/desliga do classificador.
--   * wesia_regressao: frases confirmadas e anonimizadas (sem dado pessoal) para simular
--     uma regra antes de promovê-la.
--   * wesia_modelos: versões do classificador estatístico (Naive Bayes), com métricas.
--   * wesia_habitos: hábitos detectados por usuário (estabelecimento frequente, salário,
--     assinatura, gasto semanal), editáveis e apagáveis por ele.
--   * robo_palavras.palavra: até 100 caracteres (validação visível no /admin).
-- Segurança: RLS ligado em todas. As tabelas por usuário (eventos e hábitos) também têm
-- política "só o dono" para acesso direto com o JWT do Supabase; a API usa a chave de
-- serviço e filtra por usuário. As tabelas do admin ficam sem política (só a API).
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

create table if not exists public.wesia_eventos (
  id               uuid primary key default gen_random_uuid(),
  usuario_id       uuid not null references public.usuarios(id) on delete cascade,
  conta_id         uuid references public.contas(id) on delete cascade,
  origem           text not null check (origem in ('chat', 'voz', 'guiado', 'importacao', 'ocr', 'pix', 'boleto', 'texto', 'outra')),
  frase            text check (char_length(frase) <= 200),
  frase_normalizada text check (char_length(frase_normalizada) <= 200),
  frase_anonima    text check (char_length(frase_anonima) <= 200),
  pessoal          boolean not null default false,
  interpretacao    jsonb,          -- { tipo, valor, dias_atras, categoria_id, categoria, cartao, parcelas, recorrencia, status, comando }
  confianca        numeric(4, 3),
  faixa            text,
  motivos          jsonb,          -- [{ codigo, texto, efeito }]
  regras           jsonb,          -- [{ chave: 'significado|palavra', escopo: 'global'|'usuario' }]
  classificador    jsonb,          -- { versao, tipo, prob, concorda }
  acao             text not null check (acao in ('gravou', 'confirmar', 'conflito', 'pedir_dado', 'nao_entendeu', 'sugeriu_correcao', 'consulta', 'revisao')),
  resposta         text check (resposta in ('confirmou', 'editou', 'desfez', 'apagou', 'ignorou', 'corrigiu', 'negou')),
  alteracoes       jsonb,          -- [{ campo, antes, depois }]
  sinais           jsonb,          -- [{ alvo: 'regra'|'categoria'|'tipo'|'valor', chave, sinal }]
  transacao_id     uuid references public.transacoes(id) on delete set null,
  criado_em        timestamptz not null default now(),
  resolvido_em     timestamptz
);
create index if not exists wesia_eventos_usuario on public.wesia_eventos (usuario_id, criado_em desc);
create index if not exists wesia_eventos_transacao on public.wesia_eventos (transacao_id) where transacao_id is not null;
create index if not exists wesia_eventos_abertos on public.wesia_eventos (acao, criado_em) where resposta is null;
create index if not exists wesia_eventos_criado on public.wesia_eventos (criado_em);
alter table public.wesia_eventos enable row level security;
drop policy if exists wesia_eventos_dono on public.wesia_eventos;
create policy wesia_eventos_dono on public.wesia_eventos for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

create table if not exists public.wesia_candidatos (
  id             bigint generated always as identity primary key,
  significado    text not null,
  palavra        text not null check (char_length(palavra) between 1 and 100),
  estado         text not null default 'individual' check (estado in ('individual', 'candidato_global', 'promovido', 'quarentena', 'rejeitado')),
  usuarios       integer not null default 0,
  acertos        numeric not null default 0,
  erros          numeric not null default 0,
  criterios      jsonb,            -- última avaliação: [{ codigo, ok, texto }]
  simulacao      jsonb,            -- último relatório: { total, melhoraram, pioraram, iguais, ... }
  motivo         text,
  bloqueado_auto boolean not null default false,  -- revertido/quarentena/rejeitado à mão: só promove pelo /admin
  promovido_em   timestamptz,
  promovido_por  text,             -- 'automatico' ou o usuário do /admin
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (significado, palavra)
);
create index if not exists wesia_candidatos_estado on public.wesia_candidatos (estado, atualizado_em desc);
alter table public.wesia_candidatos enable row level security;

create table if not exists public.wesia_auditoria (
  id            bigint generated always as identity primary key,
  candidato_id  bigint references public.wesia_candidatos(id) on delete cascade,
  acao          text not null,      -- avaliar, promover, quarentena, reativar, rejeitar, reverter, editar
  de            text,
  para          text,
  por           text not null,      -- 'automatico' ou o usuário do /admin
  motivo        text,
  evidencias    jsonb,              -- usuarios, acertos, erros, precisao, simulacao...
  criado_em     timestamptz not null default now()
);
create index if not exists wesia_auditoria_candidato on public.wesia_auditoria (candidato_id, criado_em desc);
alter table public.wesia_auditoria enable row level security;

create table if not exists public.wesia_config (
  chave          text primary key,
  valor          jsonb not null,
  atualizado_em  timestamptz not null default now(),
  atualizado_por text
);
alter table public.wesia_config enable row level security;

create table if not exists public.wesia_regressao (
  id             bigint generated always as identity primary key,
  frase          text not null unique check (char_length(frase) between 1 and 200),   -- anonimizada
  esperado       jsonb not null,    -- { tipo, valor, dias_atras, categoria, status, comando, incompleto }
  fonte          text not null default 'historico' check (fonte in ('historico', 'sintetica')),
  confirmacoes   integer not null default 1,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
alter table public.wesia_regressao enable row level security;

create table if not exists public.wesia_modelos (
  id         bigint generated always as identity primary key,
  versao     integer not null,
  escopo     text not null default 'global' check (escopo in ('global')),
  modelo     jsonb not null,
  metricas   jsonb,
  ativo      boolean not null default true,
  criado_por text,
  criado_em  timestamptz not null default now(),
  unique (escopo, versao)
);
alter table public.wesia_modelos enable row level security;

create table if not exists public.wesia_habitos (
  id             bigint generated always as identity primary key,
  usuario_id     uuid not null references public.usuarios(id) on delete cascade,
  conta_id       uuid not null references public.contas(id) on delete cascade,
  tipo           text not null check (tipo in ('estabelecimento', 'entrada_recorrente', 'assinatura', 'semanal')),
  chave          text not null check (char_length(chave) between 1 and 80),
  dados          jsonb not null,
  alertar        boolean not null default true,
  ignorado       boolean not null default false,   -- apagado pelo usuário: não volta a ser detectado
  detectado_em   timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (usuario_id, conta_id, tipo, chave)
);
create index if not exists wesia_habitos_usuario on public.wesia_habitos (usuario_id, conta_id);
alter table public.wesia_habitos enable row level security;
drop policy if exists wesia_habitos_dono on public.wesia_habitos;
create policy wesia_habitos_dono on public.wesia_habitos for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

-- Estabelecimento -> categoria por usuário (017) também com política de dono.
drop policy if exists categorias_aprendidas_dono on public.categorias_aprendidas;
create policy categorias_aprendidas_dono on public.categorias_aprendidas for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

-- Palavras: até 100 caracteres.
alter table public.robo_palavras drop constraint if exists robo_palavras_tamanho;
alter table public.robo_palavras add constraint robo_palavras_tamanho check (char_length(palavra) between 1 and 100);

-- Acertos e erros por regra (palavra + significado), somando os sinais dos desfechos.
-- `p_desde` mede só depois de uma data (ex.: desde a promoção); `p_chave` filtra uma regra.
create or replace function public.wesia_estatisticas_regras(p_desde timestamptz default null, p_chave text default null)
returns table (chave text, acertos numeric, erros numeric, usuarios bigint, eventos bigint)
language sql stable as $$
  select s->>'chave',
         coalesce(sum(greatest((s->>'sinal')::numeric, 0)), 0),
         coalesce(sum(greatest(-(s->>'sinal')::numeric, 0)), 0),
         count(distinct e.usuario_id),
         count(*)
  from public.wesia_eventos e
  cross join lateral jsonb_array_elements(coalesce(e.sinais, '[]'::jsonb)) s
  where s->>'alvo' = 'regra'
    and (p_desde is null or e.criado_em >= p_desde)
    and (p_chave is null or s->>'chave' = p_chave)
  group by 1;
$$;
revoke all on function public.wesia_estatisticas_regras(timestamptz, text) from public, anon, authenticated;

-- Totais do painel de autonomia (por ação, resposta, origem e faixa), sem frase nem usuário.
create or replace function public.wesia_resumo_eventos(p_desde timestamptz)
returns table (origem text, acao text, resposta text, faixa text, eventos bigint, confianca_media numeric)
language sql stable as $$
  select e.origem, e.acao, e.resposta, e.faixa, count(*), avg(e.confianca)
  from public.wesia_eventos e
  where e.criado_em >= p_desde
  group by 1, 2, 3, 4;
$$;
revoke all on function public.wesia_resumo_eventos(timestamptz) from public, anon, authenticated;

insert into public.robo_respostas (chave, texto, descricao) values
  ('duvida_conflito', 'Fiquei em dúvida: {duvida}. Não gravei nada. Entendi {lancamento}. Está certo?',
   'Conflito na frase (dois tipos, palavra que costuma errar, classificador discordando); {duvida} e {lancamento}'),
  ('fora_do_padrao', 'Esse gasto está muito acima do seu padrão em {categoria} (média de {media}). Entendi {lancamento}. Confirmo mesmo assim?',
   'Valor muito acima da média da categoria; {categoria}, {media} e {lancamento}')
on conflict (chave) do nothing;

-- Guarda (ou reforça) uma frase anonimizada confirmada na base de regressão.
create or replace function public.wesia_regressao_guardar(p_frase text, p_esperado jsonb)
returns void language sql as $$
  insert into public.wesia_regressao (frase, esperado, fonte) values (left(p_frase, 200), p_esperado, 'historico')
  on conflict (frase) do update set
    esperado = excluded.esperado,
    confirmacoes = public.wesia_regressao.confirmacoes + 1,
    atualizado_em = now();
$$;
revoke all on function public.wesia_regressao_guardar(text, jsonb) from public, anon, authenticated;
