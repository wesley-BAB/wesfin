import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

export const db = createClient(config.supabaseUrl, config.supabaseKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export class HttpError extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

// Executa uma consulta do Supabase e devolve os dados ou lança o erro.
export async function q(consulta) {
  const { data, error } = await consulta;
  if (error) {
    if (error.code === '23505') throw new HttpError(409, 'Registro já existe');
    throw new Error(`Supabase: ${error.message}`);
  }
  return data;
}

// O Supabase (PostgREST) devolve no máximo 1.000 linhas por consulta, mesmo com
// .limit() maior. Busca tudo em páginas; `montar` cria a consulta de novo a cada
// página e precisa ter ordem estável (termine com .order('id')).
export async function buscarTodas(montar, { porPagina = 1000, executar = q } = {}) {
  const todas = [];
  for (let inicio = 0; ; inicio += porPagina) {
    const pagina = await executar(montar().range(inicio, inicio + porPagina - 1));
    todas.push(...pagina);
    if (pagina.length < porPagina) return todas;
  }
}
