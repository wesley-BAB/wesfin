-- =====================================================================
-- WESFIN - schema do banco (Supabase / PostgreSQL)
-- Execute no Supabase: SQL Editor > New query > cole tudo > Run
--
-- A autenticação NÃO usa o Supabase Auth. Os usuários ficam na tabela
-- public.usuarios e o login é validado pelo backend com o Google.
-- O backend acessa o banco com a service_role key; o RLS fica ligado
-- sem políticas, bloqueando qualquer acesso direto com a anon key.
-- =====================================================================

create extension if not exists pgcrypto;

-- Usuários (login com Google)
create table if not exists public.usuarios (
  id            uuid primary key default gen_random_uuid(),
  google_sub    text not null unique,          -- id único da conta Google
  email         text not null unique,
  nome          text,
  foto_url      text,
  preferencias  jsonb not null default '{}'::jsonb,   -- conta atual, visão do período
  criado_em     timestamptz not null default now(),
  ultimo_login  timestamptz
);

-- Contas financeiras (uma "carteira" que pode ser compartilhada)
create table if not exists public.contas (
  id         uuid primary key default gen_random_uuid(),
  nome       text not null,
  dono_id    uuid not null references public.usuarios(id) on delete cascade,
  criado_em  timestamptz not null default now()
);

-- Quem tem acesso a cada conta. Convites ficam com usuario_id nulo até
-- a pessoa fazer o primeiro login com aquele Gmail.
create table if not exists public.conta_membros (
  id          uuid primary key default gen_random_uuid(),
  conta_id    uuid not null references public.contas(id) on delete cascade,
  email       text not null,
  usuario_id  uuid references public.usuarios(id) on delete cascade,
  papel       text not null default 'editor' check (papel in ('dono', 'editor')),
  criado_em   timestamptz not null default now(),
  unique (conta_id, email)
);
create index if not exists conta_membros_usuario_idx on public.conta_membros (usuario_id);
create index if not exists conta_membros_email_idx on public.conta_membros (email);

-- Categorias (cada usuário tem as suas)
create table if not exists public.categorias (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references public.usuarios(id) on delete cascade,
  nome        text not null,
  tipo        text not null default 'saida' check (tipo in ('entrada', 'saida', 'ambos', 'investimento')),
  cor         text not null default '#2a78d6',
  criado_em   timestamptz not null default now()
);
create unique index if not exists categorias_usuario_nome_idx on public.categorias (usuario_id, lower(nome));

-- Contas mensais / lançamentos fixos (modelo que gera um lançamento por mês)
create table if not exists public.recorrencias (
  id              uuid primary key default gen_random_uuid(),
  conta_id        uuid not null references public.contas(id) on delete cascade,
  tipo            text not null check (tipo in ('entrada', 'saida', 'investimento')),
  descricao       text not null,
  valor           numeric(14, 2) not null check (valor > 0),
  categoria_id    uuid references public.categorias(id) on delete set null,
  dia_vencimento  int not null check (dia_vencimento between 1 and 31),
  inicio          date not null,               -- primeiro dia do mês inicial
  fim             date,                        -- último mês (opcional)
  gerado_ate      date,                        -- último mês já gerado
  ativo           boolean not null default true,
  criado_por      uuid references public.usuarios(id) on delete set null,
  criado_em       timestamptz not null default now()
);
create index if not exists recorrencias_conta_idx on public.recorrencias (conta_id);

-- Lançamentos (entradas, saídas e investimentos)
create table if not exists public.transacoes (
  id              uuid primary key default gen_random_uuid(),
  conta_id        uuid not null references public.contas(id) on delete cascade,
  tipo            text not null check (tipo in ('entrada', 'saida', 'investimento')),
  descricao       text not null,
  valor           numeric(14, 2) not null check (valor > 0),
  categoria_id    uuid references public.categorias(id) on delete set null,
  data            timestamptz not null default now(),   -- data/hora da transação ou vencimento
  status          text not null default 'pago' check (status in ('pago', 'a_pagar')),
  pago_em         timestamptz,
  recorrencia_id  uuid references public.recorrencias(id) on delete set null,
  competencia     date,                                   -- mês de referência (contas mensais)
  origem          text not null default 'manual' check (origem in ('manual', 'chat', 'recorrencia')),
  criado_por      uuid references public.usuarios(id) on delete set null,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  unique (recorrencia_id, competencia)
);
create index if not exists transacoes_conta_data_idx on public.transacoes (conta_id, data desc);
create index if not exists transacoes_pendentes_idx on public.transacoes (conta_id, status, data);

-- Logs de auditoria
create table if not exists public.logs (
  id           bigint generated always as identity primary key,
  conta_id     uuid references public.contas(id) on delete cascade,
  usuario_id   uuid references public.usuarios(id) on delete set null,
  acao         text not null,
  entidade     text,
  entidade_id  uuid,
  detalhes     jsonb not null default '{}'::jsonb,
  ip           text,
  criado_em    timestamptz not null default now()
);
create index if not exists logs_conta_idx on public.logs (conta_id, criado_em desc);

-- Administradores do sistema (login próprio em /admin, separado do Google).
-- Crie o hash com: node scripts/hash-senha.js "senha"
create table if not exists public.administradores (
  id            uuid primary key default gen_random_uuid(),
  usuario       text not null unique,
  senha_hash    text not null,
  criado_em     timestamptz not null default now(),
  ultimo_login  timestamptz
);

-- Sessões no banco: o cliente guarda só um identificador aleatório; aqui fica o hash dele.
create table if not exists public.sessoes (
  id           uuid primary key default gen_random_uuid(),
  token_hash   text not null unique,
  tipo         text not null check (tipo in ('usuario', 'admin')),
  usuario_id   uuid references public.usuarios(id) on delete cascade,
  admin_id     uuid references public.administradores(id) on delete cascade,
  criado_em    timestamptz not null default now(),
  ultimo_uso   timestamptz not null default now(),
  expira_em    timestamptz not null,
  revogada_em  timestamptz,
  ip           text,
  user_agent   text,
  check ((tipo = 'usuario' and usuario_id is not null) or (tipo = 'admin' and admin_id is not null))
);
create index if not exists sessoes_usuario_idx on public.sessoes (usuario_id);
create index if not exists sessoes_expira_idx on public.sessoes (expira_em);

-- Tentativas de login do admin (bloqueio contra força bruta)
create table if not exists public.tentativas_login (
  id         bigint generated always as identity primary key,
  ip         text not null,
  usuario    text,
  sucesso    boolean not null,
  criado_em  timestamptz not null default now()
);
create index if not exists tentativas_login_ip_idx on public.tentativas_login (ip, criado_em desc);

-- RLS ligado e sem políticas: só a service_role (backend) acessa.
alter table public.administradores  enable row level security;
alter table public.sessoes          enable row level security;
alter table public.tentativas_login enable row level security;
alter table public.usuarios       enable row level security;
alter table public.contas         enable row level security;
alter table public.conta_membros  enable row level security;
alter table public.categorias     enable row level security;
alter table public.recorrencias   enable row level security;
alter table public.transacoes     enable row level security;
alter table public.logs           enable row level security;

-- Conhecimento do robô do registro rápido (vocabulário e respostas)
create table if not exists public.robo_palavras (
  id           uuid primary key default gen_random_uuid(),
  significado  text not null check (significado in (
                 'tipo_saida', 'tipo_entrada', 'tipo_investimento',   -- 1ª palavra da mensagem
                 'mensal', 'pendente', 'ontem', 'anteontem', 'hoje',   -- opções no meio da frase
                 'sim', 'nao',                                          -- respostas a perguntas do robô
                 'ajuda', 'saldo')),                                    -- comandos (mensagem inteira)
  palavra      text not null,   -- comparada sem acento e sem maiúsculas; pode ter espaço ("a pagar")
  ativo        boolean not null default true,
  criado_em    timestamptz not null default now(),
  unique (significado, palavra)
);

create table if not exists public.robo_respostas (
  chave          text primary key,
  texto          text not null,
  descricao      text,
  atualizado_em  timestamptz not null default now()
);

alter table public.robo_palavras  enable row level security;
alter table public.robo_respostas enable row level security;

insert into public.robo_palavras (significado, palavra)
select s, unnest(p) from (values
  ('tipo_saida',        array['saida', 'saidas', 's', 'gasto', 'gastei', 'despesa', 'paguei', 'pago', '-']),
  ('tipo_entrada',      array['entrada', 'entradas', 'e', 'receita', 'recebi', 'ganho', 'ganhei', '+']),
  ('tipo_investimento', array['investimento', 'investimentos', 'investi', 'investir', 'invest', 'i', 'aporte', 'aportei', 'apliquei', 'aplicacao']),
  ('mensal',            array['mensal', 'fixa', 'fixo']),
  ('pendente',          array['pendente', 'apagar', 'areceber', 'a pagar', 'a receber']),
  ('ontem',             array['ontem']),
  ('anteontem',         array['anteontem']),
  ('hoje',              array['hoje']),
  ('sim',               array['sim', 's', 'ss', 'pode', 'claro', 'ok', 'confirmo', 'yes']),
  ('nao',               array['nao', 'n', 'cancela', 'cancelar', 'no']),
  ('ajuda',             array['ajuda', 'help', '?', 'oi', 'ola']),
  ('saldo',             array['saldo', 'resumo'])
) as t(s, p)
on conflict (significado, palavra) do nothing;

insert into public.robo_respostas (chave, texto, descricao) values
  ('boas_vindas', E'Olá! Eu sou a WESIA, sua assistente do registro rápido.\nEscreva o lançamento como uma mensagem.\nSempre tipo + descrição + valor.\nEx.: "Saida Futebol 50" ou "Entrada Salário 3500".', 'Primeira mensagem ao abrir o chat'),
  ('sugestoes', E'Saida Futebol 50\nEntrada Salário 3500\nInvestimento Tesouro 500\nSaida Luz 180 mensal pendente\nsaldo', 'Atalhos mostrados abaixo da boas-vindas (um por linha)'),
  ('ajuda', E'Envie sempre tipo + descrição + valor:\n• Saida Futebol 50\n• Entrada Salário 3500\n• Investimento Tesouro 500\n• Saida Luz 180 mensal pendente  (conta mensal a pagar)\n• Saida Mercado 120,50 #Alimentação  (força a categoria)\n• Saida Pizza 60 ontem\nComandos: "saldo" mostra o resumo do mês.', 'Resposta ao comando de ajuda e anexada aos erros'),
  ('faltou', 'Faltou {itens}. Use tipo + descrição + valor, ex.: "Saida Futebol 50"', 'Mensagem incompleta; {itens} = o que faltou'),
  ('faltou_tipo', 'o tipo no início (saida, entrada ou investimento)', 'Item de {itens}'),
  ('faltou_descricao', 'a descrição', 'Item de {itens}'),
  ('faltou_valor', 'o valor', 'Item de {itens}'),
  ('pergunta_categoria', E'A categoria "{categoria}" não existe nas suas categorias.\nDeseja criar a categoria e registrar o lançamento?', 'Pergunta quando a categoria não está cadastrada'),
  ('cancelado', 'Lançamento cancelado.', 'Resposta quando a pessoa diz Não')
on conflict (chave) do nothing;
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

-- WESFIN - migração 008: consultas da WESIA.
--   "gerar relatório de dezembro"  -> entradas, gastos e investimentos do mês (+ maiores gastos)
--   "relatório anual"              -> o ano atual até o mês atual, com uma linha por mês
--   "mostrar entradas de dezembro" -> lista das entradas do mês
-- Palavras (comandos, períodos e meses) em robo_palavras e títulos em robo_respostas:
-- dá para treinar tudo pelo /admin.
-- Rode no SQL Editor do Supabase. Pode rodar mais de uma vez.

alter table public.robo_palavras drop constraint if exists robo_palavras_significado_check;
alter table public.robo_palavras add constraint robo_palavras_significado_check check (significado in (
  'tipo_saida', 'tipo_entrada', 'tipo_investimento', 'mensal', 'pendente', 'ontem', 'anteontem', 
  'hoje', 'sim', 'nao', 'ajuda', 'saldo', 'ignorar', 'relatorio', 'listar', 'periodo_ano', 
  'ano_passado', 'mes_atual', 'mes_passado', 'mes_01', 'mes_02', 'mes_03', 'mes_04', 'mes_05', 
  'mes_06', 'mes_07', 'mes_08', 'mes_09', 'mes_10', 'mes_11', 'mes_12'));

insert into public.robo_palavras (significado, palavra)
select s, unnest(p) from (values
  ('relatorio', array['relatorio', 'relatorios', 'resumo', 'balanco', 'extrato', 'fechamento']),
  ('listar', array['mostrar', 'mostra', 'mostre', 'listar', 'lista', 'liste', 'ver', 'veja', 'quais', 'exibir', 'exibe', 'consultar', 'consulta']),
  ('periodo_ano', array['anual', 'ano', 'este ano', 'esse ano', 'ano todo']),
  ('ano_passado', array['ano passado', 'ultimo ano']),
  ('mes_atual', array['este mes', 'esse mes', 'mes atual', 'mensal']),
  ('mes_passado', array['mes passado', 'ultimo mes']),
  ('mes_01', array['janeiro', 'jan']),
  ('mes_02', array['fevereiro', 'fev']),
  ('mes_03', array['marco', 'mar']),
  ('mes_04', array['abril', 'abr']),
  ('mes_05', array['maio', 'mai']),
  ('mes_06', array['junho', 'jun']),
  ('mes_07', array['julho', 'jul']),
  ('mes_08', array['agosto', 'ago']),
  ('mes_09', array['setembro', 'set']),
  ('mes_10', array['outubro', 'out']),
  ('mes_11', array['novembro', 'nov']),
  ('mes_12', array['dezembro', 'dez']),
  ('tipo_saida', array['gastos', 'despesas']),
  ('tipo_entrada', array['receitas', 'ganhos'])
) as t(s, p)
on conflict (significado, palavra) do nothing;

insert into public.robo_respostas (chave, texto, descricao) values
  ('relatorio_titulo', 'Relatório de {periodo}', 'Título do relatório ("gerar relatório de dezembro", "relatório anual"); {periodo} = mês ou ano'),
  ('lista_titulo', '{tipo} de {periodo}', 'Título da lista ("mostrar entradas de dezembro"); {tipo} = Entradas/Gastos/Investimentos/Lançamentos'),
  ('consulta_vazia', 'Nenhum lançamento em {periodo}.', 'Relatório ou lista sem nenhum lançamento no período')
on conflict (chave) do nothing;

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

-- WESFIN - migração 010: o texto do lembrete (009) foi gravado com "\n" literal em vez de quebra de linha.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

update public.robo_respostas
set texto = replace(texto, chr(92) || 'n', chr(10))
where chave = 'lembrete_inicio';

-- WESFIN - migração 011: câmbio (dólar e euro).
--   * cotacoes: última cotação de cada moeda (AwesomeAPI, pública e sem chave), guardada no banco.
--     A API do WESFIN só consulta de novo depois de 5 minutos e, se a fonte cair,
--     responde com a última cotação salva.
--   * WESIA: comando "dólar" / "euro" / "cotação" (mensagem inteira) mostra as cotações.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

create table if not exists public.cotacoes (
  moeda          text primary key check (moeda in ('USD', 'EUR')),
  compra         numeric(12, 4) not null,   -- bid: quanto pagam pela moeda (moeda -> real)
  venda          numeric(12, 4) not null,   -- ask: quanto custa comprar a moeda (real -> moeda)
  variacao       numeric(8, 4) not null,    -- % no dia
  maxima         numeric(12, 4),
  minima         numeric(12, 4),
  cotado_em      timestamptz not null,      -- horário da cotação na fonte
  atualizado_em  timestamptz not null default now()
);
alter table public.cotacoes enable row level security;

alter table public.robo_palavras drop constraint if exists robo_palavras_significado_check;
alter table public.robo_palavras add constraint robo_palavras_significado_check check (significado in (
  'tipo_saida', 'tipo_entrada', 'tipo_investimento', 'mensal', 'pendente', 'ontem', 'anteontem',
  'hoje', 'sim', 'nao', 'ajuda', 'saldo', 'ignorar', 'relatorio', 'listar', 'periodo_ano',
  'ano_passado', 'mes_atual', 'mes_passado', 'mes_01', 'mes_02', 'mes_03', 'mes_04', 'mes_05',
  'mes_06', 'mes_07', 'mes_08', 'mes_09', 'mes_10', 'mes_11', 'mes_12',
  'cartao', 'parcelas', 'fatura', 'metas', 'cotacao'));

insert into public.robo_palavras (significado, palavra)
select s, unnest(p) from (values
  ('cotacao', array['dolar', 'euro', 'cotacao', 'cotacoes', 'cambio', 'dolar hoje', 'euro hoje'])
) as t(s, p)
on conflict (significado, palavra) do nothing;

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

-- WESFIN - migração 013: WESIA oferece as categorias existentes depois do "Não".
--   Quando a categoria da frase não existe, a WESIA pergunta se deve criá-la. No Não,
--   em vez de só cancelar, ela mostra as categorias do usuário em botões (e Cancelar).
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

insert into public.robo_respostas (chave, texto, descricao) values
  ('escolher_categoria', 'Tudo bem, não vou criar a categoria. Quer usar uma das suas? Toque em uma delas ou em Cancelar.',
   'Depois do Não a criar a categoria: oferece as categorias existentes (botões)')
on conflict (chave) do nothing;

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

-- WESFIN - migração 016: mais moedas no câmbio da WESIA (fase 4).
--   "cotação do bitcoin", "libra hoje", "100 pesos argentinos": a WESIA busca o par na
--   AwesomeAPI (pública, sem chave) e guarda a última cotação de cada moeda na tabela cotacoes.
--   A tela Câmbio continua só com dólar e euro.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

alter table public.cotacoes drop constraint if exists cotacoes_moeda_check;
alter table public.cotacoes add constraint cotacoes_moeda_check check (moeda in (
  'USD', 'EUR', 'GBP', 'ARS', 'BTC', 'ETH', 'JPY', 'CAD', 'CHF', 'AUD', 'CNY'));
-- Bitcoin passa de R$ 100 mil e o peso argentino tem 8 casas: amplia a precisão.
alter table public.cotacoes alter column compra type numeric(18, 8);
alter table public.cotacoes alter column venda type numeric(18, 8);
alter table public.cotacoes alter column maxima type numeric(18, 8);
alter table public.cotacoes alter column minima type numeric(18, 8);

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

-- WESFIN - migração 018: previsão e alertas na WESIA.
--   Perguntas novas no chat, respondidas com contas feitas sobre os lançamentos (sem LLM):
--     previsao      "como vou fechar o mês?"
--     gasto_diario  "quanto posso gastar por dia?"
--     posso_gastar  "posso gastar 200 hoje?" (começo da frase; o valor vem depois)
--     fatura_alta   "minha fatura está alta?"
--     meta_ritmo    "vou bater minha meta?"
--     alertas       "alertas"
--   As frases ficam em robo_palavras (globais) e podem ser editadas no /admin.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

alter table public.robo_palavras drop constraint if exists robo_palavras_significado_check;
alter table public.robo_palavras add constraint robo_palavras_significado_check check (significado in (
  'tipo_saida', 'tipo_entrada', 'tipo_investimento', 'mensal', 'pendente', 'ontem', 'anteontem',
  'hoje', 'sim', 'nao', 'ajuda', 'saldo', 'ignorar', 'relatorio', 'listar', 'periodo_ano',
  'ano_passado', 'mes_atual', 'mes_passado', 'mes_01', 'mes_02', 'mes_03', 'mes_04', 'mes_05',
  'mes_06', 'mes_07', 'mes_08', 'mes_09', 'mes_10', 'mes_11', 'mes_12',
  'cartao', 'parcelas', 'fatura', 'metas', 'cotacao',
  'previsao', 'gasto_diario', 'posso_gastar', 'fatura_alta', 'meta_ritmo', 'alertas'));

insert into public.robo_palavras (significado, palavra)
select s, unnest(p) from (values
  ('previsao', array['como vou fechar o mes', 'como vai fechar o mes', 'como fecho o mes', 'como termina o mes', 'previsao', 'previsao do mes', 'fechamento do mes', 'vou fechar no azul', 'vou fechar no vermelho']),
  ('gasto_diario', array['quanto posso gastar por dia', 'quanto posso gastar hoje', 'quanto posso gastar', 'quanto da pra gastar por dia', 'quanto da para gastar por dia', 'gasto diario', 'limite diario', 'quanto posso gastar por dia ate o fim do mes']),
  ('posso_gastar', array['posso gastar', 'da pra gastar', 'da para gastar', 'consigo gastar', 'posso comprar']),
  ('fatura_alta', array['minha fatura esta alta', 'minha fatura ta alta', 'a fatura esta alta', 'a fatura ta alta', 'fatura esta alta', 'fatura alta', 'como esta minha fatura', 'como esta a fatura', 'minhas faturas estao altas']),
  ('meta_ritmo', array['vou bater minha meta', 'vou bater a meta', 'vou bater minhas metas', 'vou bater as metas', 'vou atingir minha meta', 'vou conseguir bater a meta', 'quando bato minha meta', 'ritmo das metas', 'previsao das metas']),
  ('alertas', array['alertas', 'alerta', 'avisos', 'tem algum alerta', 'algum alerta', 'meus alertas'])
) as t(s, p)
on conflict do nothing;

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
-- WESFIN - migração 020: visitantes do site público (home e guias).
-- Sem IP bruto, sem e-mail, sem ID de usuário: visitante_hash muda todo dia
-- (hash de IP + navegador + sal do servidor) e só estima únicos do dia.
-- RLS ligado e sem política: só a API, com a chave de serviço, lê e grava.
-- Rode no SQL Editor do Supabase (ou npm run migrar). Pode rodar mais de uma vez.

create table if not exists public.visitantes_site (
  id             bigint generated always as identity primary key,
  criado_em      timestamptz not null default now(),
  dia            date not null,
  caminho        text not null check (char_length(caminho) between 1 and 160),
  origem_tipo    text not null check (origem_tipo in ('direto', 'busca', 'rede_social', 'campanha', 'site')),
  origem_nome    text not null check (char_length(origem_nome) between 1 and 120),
  referrer_host  text check (char_length(referrer_host) <= 120),
  utm_source     text check (char_length(utm_source) <= 60),
  utm_medium     text check (char_length(utm_medium) <= 60),
  utm_campaign   text check (char_length(utm_campaign) <= 80),
  dispositivo    text check (dispositivo in ('celular', 'computador', 'tablet')),
  navegador      text check (char_length(navegador) <= 40),
  pais           text check (pais ~ '^[A-Z]{2}$'),
  cidade         text check (char_length(cidade) <= 80),
  visitante_hash text not null check (char_length(visitante_hash) = 64)
);
create index if not exists visitantes_site_dia on public.visitantes_site (dia desc, id desc);
create index if not exists visitantes_site_origem on public.visitantes_site (origem_nome, dia desc);
create index if not exists visitantes_site_caminho on public.visitantes_site (caminho, dia desc);
alter table public.visitantes_site enable row level security;

-- Resumo do /admin calculado no banco, sem trazer linha por linha para a API.
create or replace function public.visitantes_resumo()
returns jsonb
language sql stable as $$
with
hoje as (select (now() at time zone 'America/Sao_Paulo')::date as dia),
periodos as (
  select
    jsonb_build_object('visitas', count(*) filter (where v.dia = h.dia),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia = h.dia)) as hoje,
    jsonb_build_object('visitas', count(*) filter (where v.dia >= h.dia - 6),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia >= h.dia - 6)) as ultimos7,
    jsonb_build_object('visitas', count(*) filter (where v.dia >= h.dia - 29),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia >= h.dia - 29)) as ultimos30,
    jsonb_build_object('visitas', count(*), 'visitantes', count(distinct v.visitante_hash)) as total
  from hoje h left join public.visitantes_site v on true
),
ultimos30 as (
  select v.* from public.visitantes_site v, hoje h where v.dia >= h.dia - 29
),
serie as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'dia', d.dia, 'visitas', coalesce(c.visitas, 0), 'visitantes', coalesce(c.visitantes, 0)
  ) order by d.dia), '[]'::jsonb) as dados
  from (select (h.dia - n)::date as dia from hoje h, generate_series(29, 0, -1) n) d
  left join (
    select dia, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by dia
  ) c using (dia)
),
origens as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select origem_nome as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by origem_nome order by visitas desc, nome limit 10
  ) x
),
tipos as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select origem_tipo as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by origem_tipo order by visitas desc, nome limit 10
  ) x
),
paginas as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select caminho as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by caminho order by visitas desc, nome limit 10
  ) x
),
campanhas as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select coalesce(utm_campaign, utm_source) as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes
    from ultimos30 where utm_campaign is not null or utm_source is not null
    group by coalesce(utm_campaign, utm_source) order by visitas desc, nome limit 10
  ) x
),
dispositivos as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select dispositivo as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by dispositivo order by visitas desc, nome limit 10
  ) x
),
navegadores as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select navegador as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by navegador order by visitas desc, nome limit 10
  ) x
),
paises as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select pais as nome, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 where pais is not null group by pais order by visitas desc, nome limit 10
  ) x
),
recentes as (
  select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) as dados from (
    select criado_em, dia, caminho, origem_nome, origem_tipo, dispositivo, navegador, pais, cidade
    from public.visitantes_site order by criado_em desc, id desc limit 20
  ) x
)
select jsonb_build_object(
  'hoje', p.hoje, 'ultimos7', p.ultimos7, 'ultimos30', p.ultimos30, 'total', p.total,
  'serie', s.dados, 'origens', o.dados, 'tiposOrigem', t.dados, 'paginas', pg.dados,
  'campanhas', c.dados, 'dispositivos', d.dados, 'navegadores', n.dados,
  'paises', pa.dados, 'recentes', r.dados
)
from periodos p, serie s, origens o, tipos t, paginas pg, campanhas c,
  dispositivos d, navegadores n, paises pa, recentes r;
$$;
revoke all on function public.visitantes_resumo() from public, anon, authenticated;

-- WESFIN - migração 021: tempo de permanência ativo nas páginas públicas.
-- visita_id é um UUID anônimo gerado no navegador só para ligar a duração
-- à visita; duracao_segundos é tempo com a aba visível, teto de 1 hora.
-- Sem IP bruto e sem dado pessoal. Pode rodar mais de uma vez.

alter table public.visitantes_site
  add column if not exists visita_id uuid,
  add column if not exists duracao_segundos integer
    check (duracao_segundos is null or duracao_segundos between 0 and 3600);
create unique index if not exists visitantes_site_visita_id
  on public.visitantes_site (visita_id) where visita_id is not null;

create or replace function public.visitantes_resumo()
returns jsonb
language sql stable as $$
with
hoje as (select (now() at time zone 'America/Sao_Paulo')::date as dia),
periodos as (
  select
    jsonb_build_object(
      'visitas', count(*) filter (where v.dia = h.dia),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia = h.dia),
      'visitasComTempo', count(v.duracao_segundos) filter (where v.dia = h.dia),
      'tempoTotalSegundos', coalesce(sum(v.duracao_segundos) filter (where v.dia = h.dia), 0),
      'tempoMedioSegundos', case when count(v.duracao_segundos) filter (where v.dia = h.dia) > 0
        then round(avg(v.duracao_segundos) filter (where v.dia = h.dia))::int end,
      'tempoMedianaSegundos', case when count(v.duracao_segundos) filter (where v.dia = h.dia) > 0
        then round(percentile_cont(0.5) within group (order by v.duracao_segundos) filter (where v.dia = h.dia))::int end
    ) as hoje,
    jsonb_build_object(
      'visitas', count(*) filter (where v.dia >= h.dia - 6),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia >= h.dia - 6),
      'visitasComTempo', count(v.duracao_segundos) filter (where v.dia >= h.dia - 6),
      'tempoTotalSegundos', coalesce(sum(v.duracao_segundos) filter (where v.dia >= h.dia - 6), 0),
      'tempoMedioSegundos', case when count(v.duracao_segundos) filter (where v.dia >= h.dia - 6) > 0
        then round(avg(v.duracao_segundos) filter (where v.dia >= h.dia - 6))::int end,
      'tempoMedianaSegundos', case when count(v.duracao_segundos) filter (where v.dia >= h.dia - 6) > 0
        then round(percentile_cont(0.5) within group (order by v.duracao_segundos) filter (where v.dia >= h.dia - 6))::int end
    ) as ultimos7,
    jsonb_build_object(
      'visitas', count(*) filter (where v.dia >= h.dia - 29),
      'visitantes', count(distinct v.visitante_hash) filter (where v.dia >= h.dia - 29),
      'visitasComTempo', count(v.duracao_segundos) filter (where v.dia >= h.dia - 29),
      'tempoTotalSegundos', coalesce(sum(v.duracao_segundos) filter (where v.dia >= h.dia - 29), 0),
      'tempoMedioSegundos', case when count(v.duracao_segundos) filter (where v.dia >= h.dia - 29) > 0
        then round(avg(v.duracao_segundos) filter (where v.dia >= h.dia - 29))::int end,
      'tempoMedianaSegundos', case when count(v.duracao_segundos) filter (where v.dia >= h.dia - 29) > 0
        then round(percentile_cont(0.5) within group (order by v.duracao_segundos) filter (where v.dia >= h.dia - 29))::int end
    ) as ultimos30,
    jsonb_build_object(
      'visitas', count(*) filter (where v.id is not null),
      'visitantes', count(distinct v.visitante_hash) filter (where v.id is not null),
      'visitasComTempo', count(v.duracao_segundos) filter (where v.id is not null),
      'tempoTotalSegundos', coalesce(sum(v.duracao_segundos) filter (where v.id is not null), 0),
      'tempoMedioSegundos', case when count(v.duracao_segundos) filter (where v.id is not null) > 0
        then round(avg(v.duracao_segundos) filter (where v.id is not null))::int end,
      'tempoMedianaSegundos', case when count(v.duracao_segundos) filter (where v.id is not null) > 0
        then round(percentile_cont(0.5) within group (order by v.duracao_segundos) filter (where v.id is not null))::int end
    ) as total
  from hoje h left join public.visitantes_site v on true
),
ultimos30 as (
  select v.* from public.visitantes_site v, hoje h where v.dia >= h.dia - 29
),
serie as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'dia', d.dia, 'visitas', coalesce(c.visitas, 0), 'visitantes', coalesce(c.visitantes, 0)
  ) order by d.dia), '[]'::jsonb) as dados
  from (select (h.dia - n)::date as dia from hoje h, generate_series(29, 0, -1) n) d
  left join (
    select dia, count(*) as visitas, count(distinct visitante_hash) as visitantes
    from ultimos30 group by dia
  ) c using (dia)
),
origens as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select origem_nome as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by origem_nome order by visitas desc, nome limit 10
  ) x
),
tipos as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select origem_tipo as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by origem_tipo order by visitas desc, nome limit 10
  ) x
),
paginas as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select caminho as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by caminho order by visitas desc, nome limit 10
  ) x
),
campanhas as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select coalesce(utm_campaign, utm_source) as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30 where utm_campaign is not null or utm_source is not null group by coalesce(utm_campaign, utm_source) order by visitas desc, nome limit 10
  ) x
),
dispositivos as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select dispositivo as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by dispositivo order by visitas desc, nome limit 10
  ) x
),
navegadores as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select navegador as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30  group by navegador order by visitas desc, nome limit 10
  ) x
),
paises as (
  select coalesce(jsonb_agg(x order by x.visitas desc, x.nome), '[]'::jsonb) as dados from (
    select pais as nome, count(*) as visitas,
      count(distinct visitante_hash) as visitantes,
      count(duracao_segundos) as "visitasComTempo",
      coalesce(sum(duracao_segundos), 0) as "tempoTotalSegundos",
      case when count(duracao_segundos) > 0 then round(avg(duracao_segundos))::int end as "tempoMedioSegundos",
      case when count(duracao_segundos) > 0
        then round(percentile_cont(0.5) within group (order by duracao_segundos))::int end as "tempoMedianaSegundos"
    from ultimos30 where pais is not null group by pais order by visitas desc, nome limit 10
  ) x
),
recentes as (
  select coalesce(jsonb_agg(x order by x.criado_em desc), '[]'::jsonb) as dados from (
    select criado_em, dia, caminho, origem_nome, origem_tipo, dispositivo, navegador, pais, cidade,
      duracao_segundos
    from public.visitantes_site order by criado_em desc, id desc limit 20
  ) x
)
select jsonb_build_object(
  'hoje', p.hoje, 'ultimos7', p.ultimos7, 'ultimos30', p.ultimos30, 'total', p.total,
  'serie', s.dados, 'origens', o.dados, 'tiposOrigem', t.dados, 'paginas', pg.dados,
  'campanhas', c.dados, 'dispositivos', d.dados, 'navegadores', n.dados,
  'paises', pa.dados, 'recentes', r.dados
)
from periodos p, serie s, origens o, tipos t, paginas pg, campanhas c,
  dispositivos d, navegadores n, paises pa, recentes r;
$$;
revoke all on function public.visitantes_resumo() from public, anon, authenticated;
