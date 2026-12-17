-- WESFIN - migração 017: captura rápida (importar extrato/fatura, Pix, boleto e foto).
--   * importacoes: só os metadados de cada leitura (origem, formato, banco reconhecido,
--     quantos itens, quantos salvos/repetidos e se falhou). O arquivo, a foto e o texto
--     lido NÃO são guardados.
--   * categorias_aprendidas: quando a pessoa corrige a categoria sugerida na revisão, a
--     escolha vale para aquele estabelecimento só para ela (usuario_id).
--   * transacoes.digital: impressão digital de duplicidade (conta, cartão, data, valor,
--     tipo, descrição normalizada e id do banco). Reimportar o mesmo arquivo é avisado.
--     Sem unique: um repetido aceito de propósito na revisão grava sem digital.
--   * transacoes.id_externo (FITID do OFX, identificador do CSV) e importacao_id.
--   * transacoes.origem ganha 'importacao', 'pix', 'boleto' e 'ocr'.
-- Segurança: RLS ligado e sem políticas (como as demais tabelas): só a API, com a chave
-- de serviço, lê e grava; ela filtra por conta e por usuário.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

create table if not exists public.importacoes (
  id            uuid primary key default gen_random_uuid(),
  conta_id      uuid not null references public.contas(id) on delete cascade,
  usuario_id    uuid references public.usuarios(id) on delete set null,
  origem        text not null check (origem in ('arquivo', 'pix', 'boleto', 'ocr', 'texto')),
  formato       text check (formato in ('csv', 'ofx', 'pdf')),
  perfil        text,                       -- layout reconhecido (nubank_cartao, ofx_conta...)
  itens_lidos   integer not null default 0,
  criados       integer,
  duplicados    integer,
  status        text not null default 'analisada' check (status in ('analisada', 'concluida', 'falhou')),
  erro          text,                       -- a mensagem mostrada (nunca o conteúdo do arquivo)
  criado_em     timestamptz not null default now(),
  concluida_em  timestamptz
);
create index if not exists importacoes_conta_idx on public.importacoes (conta_id, criado_em desc);
alter table public.importacoes enable row level security;

create table if not exists public.categorias_aprendidas (
  id            bigint generated always as identity primary key,
  usuario_id    uuid not null references public.usuarios(id) on delete cascade,
  chave         text not null check (char_length(chave) between 1 and 80),   -- estabelecimento normalizado
  tipo          text not null check (tipo in ('entrada', 'saida', 'investimento')),
  categoria_id  uuid not null references public.categorias(id) on delete cascade,
  atualizado_em timestamptz not null default now(),
  unique (usuario_id, chave, tipo)
);
alter table public.categorias_aprendidas enable row level security;

alter table public.transacoes add column if not exists digital       text;
alter table public.transacoes add column if not exists id_externo    text;
alter table public.transacoes add column if not exists importacao_id uuid references public.importacoes(id) on delete set null;
create index if not exists transacoes_digital_idx on public.transacoes (conta_id, digital) where digital is not null;

alter table public.transacoes drop constraint if exists transacoes_origem_check;
alter table public.transacoes add constraint transacoes_origem_check
  check (origem in ('manual', 'chat', 'recorrencia', 'importacao', 'pix', 'boleto', 'ocr'));
