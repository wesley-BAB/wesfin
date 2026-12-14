import { readdirSync } from 'node:fs';
import path from 'node:path';

// Rotas do site. "/" é a página pública (site/index.html) para quem não está logado
// e o app para quem tem o cookie de sessão. As telas do app vêm dos arquivos do
// Expo Router; qualquer outro endereço é 404 de verdade (bom para o Google).
export const COOKIE_SESSAO = 'wesfin_sessao';

export function rotasDoApp(pastaApp) {
  const rotas = new Set();
  const visitar = (pasta, prefixo) => {
    for (const item of readdirSync(pasta, { withFileTypes: true })) {
      // Grupos "(app)" não entram no endereço; arquivos com _ e + são do roteador.
      if (item.isDirectory()) visitar(path.join(pasta, item.name), /^\(.+\)$/.test(item.name) ? prefixo : `${prefixo}/${item.name}`);
      else if (/\.js$/.test(item.name) && !/^[_+]/.test(item.name)) {
        const nome = item.name.replace(/\.js$/, '');
        rotas.add(nome === 'index' ? prefixo || '/' : `${prefixo}/${nome}`);
      }
    }
  };
  visitar(pastaApp, '');
  rotas.delete('/'); // "/" é decidido pelo cookie
  return [...rotas].sort();
}
