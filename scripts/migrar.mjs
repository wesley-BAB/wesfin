// Aplica no banco as migrações (supabase/migracao_*.sql) que ainda não rodaram.
// O que já foi aplicado fica na tabela public.migracoes; cada arquivo roda numa transação.
//   npm run migrar                          aplica as pendentes
//   npm run migrar -- --ja-aplicadas=008    marca 002..008 como aplicadas sem rodar (banco já existente)
// Precisa de DATABASE_URL no .env (Supabase > Connect > Session pooler). Só na sua máquina.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  console.error('Falta DATABASE_URL no .env (Supabase > Connect > Session pooler).');
  process.exit(1);
}

const pasta = path.resolve('supabase');
const arquivos = fs.readdirSync(pasta).filter((f) => /^migracao_\d+_.+\.sql$/.test(f)).sort();
const numero = (f) => Number(/^migracao_(\d+)/.exec(f)[1]);
const jaAplicadas = Number(process.argv.find((a) => a.startsWith('--ja-aplicadas='))?.split('=')[1] ?? 0);

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await db.connect();
try {
  await db.query(`
    create table if not exists public.migracoes (
      nome        text primary key,
      aplicada_em timestamptz not null default now()
    );
    alter table public.migracoes enable row level security;
  `);
  const feitas = new Set((await db.query('select nome from public.migracoes')).rows.map((r) => r.nome));

  for (const f of arquivos) {
    if (feitas.has(f)) continue;
    if (numero(f) <= jaAplicadas) {
      await db.query('insert into public.migracoes (nome) values ($1)', [f]);
      console.log(`marcada como aplicada: ${f}`);
      continue;
    }
    process.stdout.write(`aplicando ${f}... `);
    await db.query('begin');
    try {
      await db.query(fs.readFileSync(path.join(pasta, f), 'utf8'));
      await db.query('insert into public.migracoes (nome) values ($1)', [f]);
      await db.query('commit');
      console.log('ok');
    } catch (e) {
      await db.query('rollback');
      console.log('ERRO');
      throw e;
    }
  }
  console.log('Banco em dia.');
} finally {
  await db.end();
}
