-- WESFIN - migração 009: cartão de crédito, metas e lembretes.
--   * cartoes: limite, dia de fechamento e de vencimento; cada compra no cartão cai na fatura certa
--   * faturas: quais faturas já foram pagas (a fatura em si é a soma das compras daquele mês)
--   * compras parceladas: "celular 1200 no nubank em 10x" vira 10 lançamentos ligados por compra_id
--   * metas: objetivo com valor e prazo; o guardado é a soma dos investimentos ligados à meta
--   * WESIA: palavras de cartão, parcelas e os comandos "fatura" e "metas"
-- Rode no SQL Editor do Supabase ANTES de publicar a nova versão. Pode rodar mais de uma vez.

create table if not exists public.cartoes (
  id              uuid primary key default gen_random_uuid(),
  conta_id        uuid not null references public.contas(id) on delete cascade,
  nome            text not null,
  limite          numeric(14, 2) check (limite > 0),
  dia_fechamento  int not null check (dia_fechamento between 1 and 31),
  dia_vencimento  int not null check (dia_vencimento between 1 and 31),
  cor             text not null default '#6250d6',
  ativo           boolean not null default true,     -- excluir só desativa: o histórico fica
  criado_por      uuid references public.usuarios(id) on delete set null,
  criado_em       timestamptz not null default now()
);
create index if not exists cartoes_conta_idx on public.cartoes (conta_id);

-- Fatura paga = existe a linha (cartão + mês do vencimento).
create table if not exists public.faturas (
  id           uuid primary key default gen_random_uuid(),
  cartao_id    uuid not null references public.cartoes(id) on delete cascade,
  competencia  date not null,                         -- primeiro dia do mês do vencimento
  paga_em      timestamptz not null default now(),
  pago_por     uuid references public.usuarios(id) on delete set null,
  unique (cartao_id, competencia)
);

create table if not exists public.metas (
  id          uuid primary key default gen_random_uuid(),
  conta_id    uuid not null references public.contas(id) on delete cascade,
  nome        text not null,
  valor_alvo  numeric(14, 2) not null check (valor_alvo > 0),
  prazo       date,
  cor         text not null default '#1baf7a',
  criado_por  uuid references public.usuarios(id) on delete set null,
  criado_em   timestamptz not null default now()
);
create index if not exists metas_conta_idx on public.metas (conta_id);

alter table public.transacoes add column if not exists cartao_id uuid references public.cartoes(id) on delete set null;
alter table public.transacoes add column if not exists fatura    date;      -- mês da fatura (compras no cartão)
alter table public.transacoes add column if not exists compra_id uuid;      -- parcelas da mesma compra
alter table public.transacoes add column if not exists parcela   smallint;
alter table public.transacoes add column if not exists parcelas  smallint;
alter table public.transacoes add column if not exists meta_id   uuid references public.metas(id) on delete set null;
create index if not exists transacoes_cartao_fatura_idx on public.transacoes (cartao_id, fatura);
create index if not exists transacoes_compra_idx on public.transacoes (compra_id);
create index if not exists transacoes_meta_idx on public.transacoes (meta_id);

alter table public.recorrencias add column if not exists cartao_id uuid references public.cartoes(id) on delete set null;

alter table public.cartoes enable row level security;
alter table public.faturas enable row level security;
alter table public.metas   enable row level security;

alter table public.robo_palavras drop constraint if exists robo_palavras_significado_check;
alter table public.robo_palavras add constraint robo_palavras_significado_check check (significado in (
  'tipo_saida', 'tipo_entrada', 'tipo_investimento', 'mensal', 'pendente', 'ontem', 'anteontem',
  'hoje', 'sim', 'nao', 'ajuda', 'saldo', 'ignorar', 'relatorio', 'listar', 'periodo_ano',
  'ano_passado', 'mes_atual', 'mes_passado', 'mes_01', 'mes_02', 'mes_03', 'mes_04', 'mes_05',
  'mes_06', 'mes_07', 'mes_08', 'mes_09', 'mes_10', 'mes_11', 'mes_12',
  'cartao', 'parcelas', 'fatura', 'metas'));

insert into public.robo_palavras (significado, palavra)
select s, unnest(p) from (values
  ('cartao', array['cartao', 'credito', 'cartao de credito']),
  ('parcelas', array['x', 'vezes', 'vez', 'parcelas', 'parcela', 'parcelado', 'parcelada']),
  ('fatura', array['fatura', 'faturas', 'cartoes', 'meus cartoes', 'limite']),
  ('metas', array['metas', 'meta', 'objetivos']),
  ('tipo_investimento', array['guardei', 'guardar', 'reservei', 'poupei'])
) as t(s, p)
on conflict (significado, palavra) do nothing;

insert into public.robo_respostas (chave, texto, descricao) values
  ('cartao_qual', 'Em qual cartão? Diga o nome junto, ex.: "{exemplo}". Seus cartões: {cartoes}.', 'Disse "cartão" sem dizer qual, e há mais de um; {exemplo} e {cartoes}'),
  ('sem_cartao', 'Você ainda não tem cartão cadastrado. Cadastre em Cartões, no menu, e me mande de novo.', 'Disse "cartão" sem nenhum cartão cadastrado'),
  ('sem_metas', 'Nenhuma meta ainda. Crie em Metas, no menu.', 'Comando "metas" sem nenhuma meta'),
  ('lembrete_inicio', E'Fique de olho:\n{itens}', 'Ao abrir o chat, se há contas ou faturas vencendo; {itens} = a lista')
on conflict (chave) do nothing;
