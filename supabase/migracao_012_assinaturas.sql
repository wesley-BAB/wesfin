-- WESFIN - migração 012: WESIA Plus (assinatura paga pelo Mercado Pago).
--   * assinaturas: uma linha por usuário com o estado do plano. É Plus quem tem
--     pago_ate no futuro ou cortesia (dada no /admin) sem prazo ou dentro do prazo.
--   * pagamentos: cada cobrança (Pix avulso ou renovação do cartão), gravada a partir
--     do que a API do Mercado Pago devolve (nunca do que o app manda).
--   * mp_notificacoes: avisos recebidos no webhook, para conferência.
--   * uso_wesia: comandos da WESIA por mês (o plano grátis tem limite).
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

create table if not exists public.assinaturas (
  usuario_id        uuid primary key references public.usuarios(id) on delete cascade,
  plano             text check (plano in ('mensal', 'anual')),
  forma             text check (forma in ('cartao', 'pix')),
  -- Renovação automática no cartão (preapproval do Mercado Pago).
  mp_assinatura_id  text unique,
  status            text check (status in ('pendente', 'ativa', 'pausada', 'cancelada')),
  proxima_cobranca  timestamptz,
  pago_ate          timestamptz,          -- até quando está pago
  cortesia          boolean not null default false,
  cortesia_ate      timestamptz,          -- null com cortesia = sem prazo
  cortesia_por      text,                 -- usuário do /admin que concedeu
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);
alter table public.assinaturas enable row level security;

create table if not exists public.pagamentos (
  id                uuid primary key default gen_random_uuid(),
  usuario_id        uuid not null references public.usuarios(id) on delete cascade,
  mp_id             text not null unique,  -- id da order (Pix) ou da cobrança da assinatura
  origem            text not null check (origem in ('order', 'assinatura')),
  forma             text not null check (forma in ('cartao', 'pix')),
  plano             text not null check (plano in ('mensal', 'anual')),
  valor             numeric(12, 2) not null,
  status            text not null check (status in ('pendente', 'aprovado', 'recusado', 'cancelado', 'estornado', 'expirado')),
  status_detalhe    text,
  pix_copia_cola    text,
  pix_qr_base64     text,
  expira_em         timestamptz,
  pago_em           timestamptz,
  periodo_ate       timestamptz,           -- até quando este pagamento libera o Plus
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);
create index if not exists pagamentos_usuario_idx on public.pagamentos (usuario_id, criado_em desc);
alter table public.pagamentos enable row level security;

create table if not exists public.mp_notificacoes (
  id            bigint generated always as identity primary key,
  tipo          text,
  recurso_id    text,
  assinatura_ok boolean,                   -- x-signature conferida (null = sem segredo configurado)
  corpo         jsonb,
  erro          text,
  recebido_em   timestamptz not null default now()
);
alter table public.mp_notificacoes enable row level security;

create table if not exists public.uso_wesia (
  usuario_id  uuid not null references public.usuarios(id) on delete cascade,
  mes         date not null,               -- primeiro dia do mês
  comandos    integer not null default 0,
  primary key (usuario_id, mes)
);
alter table public.uso_wesia enable row level security;

-- Soma um comando se ainda estiver abaixo do limite (sem corrida entre duas mensagens).
-- Devolve o total depois de somar, ou -1 se o limite já tinha sido atingido.
create or replace function public.usar_comando_wesia(p_usuario uuid, p_mes date, p_limite integer)
returns integer language plpgsql as $$
declare
  total integer;
begin
  insert into public.uso_wesia (usuario_id, mes, comandos) values (p_usuario, p_mes, 0)
  on conflict (usuario_id, mes) do nothing;
  update public.uso_wesia set comandos = comandos + 1
   where usuario_id = p_usuario and mes = p_mes and comandos < p_limite
  returning comandos into total;
  return coalesce(total, -1);
end $$;
revoke all on function public.usar_comando_wesia(uuid, date, integer) from public, anon, authenticated;

insert into public.robo_respostas (chave, texto, descricao) values
  ('limite_wesia', E'Você usou os {limite} comandos grátis da WESIA deste mês.\nCom o WESIA Plus ela fica ilimitada, por texto e voz. Enquanto isso, dá para lançar normalmente pela tela de Registros. Seus comandos grátis voltam em {renova}.',
   'Plano grátis sem comandos da WESIA no mês; {limite} e {renova} (data)')
on conflict (chave) do nothing;
