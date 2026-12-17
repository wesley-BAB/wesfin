// Depois do build web: gera app/dist/_headers com os cabeçalhos de segurança do site
// (src/seguranca.js), que o Netlify aplica a todos os arquivos estáticos.
// As respostas da API (função) recebem os dela pelo próprio Express.
import { writeFileSync } from 'node:fs';
import { CABECALHOS_SITE } from '../src/seguranca.js';

const linhas = ['/*', ...Object.entries(CABECALHOS_SITE).map(([nome, valor]) => `  ${nome}: ${valor}`)];
// Arquivos do bundle têm hash no nome: podem ficar em cache para sempre.
linhas.push('', '/_expo/static/*', '  Cache-Control: public, max-age=31536000, immutable');
// Service worker sempre conferido (atualização chega na hora); leitor de fotos em cache por 30 dias.
linhas.push('', '/sw.js', '  Cache-Control: no-cache');
linhas.push('', '/ocr/*', '  Cache-Control: public, max-age=2592000');

writeFileSync(new URL('../app/dist/_headers', import.meta.url), `${linhas.join('\n')}\n`);
console.log('app/dist/_headers: cabeçalhos de segurança gerados');
