// Gera site/og.png (imagem de compartilhamento 1200x630) a partir de site/og.html,
// com o Edge (ou Chrome) sem janela. Rode depois de mudar a arte: node scripts/gerar-og.mjs
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const navegadores = [
  process.env.NAVEGADOR,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const navegador = navegadores.find((n) => existsSync(n));
if (!navegador) throw new Error('Nenhum Edge/Chrome encontrado (defina NAVEGADOR=caminho).');

const saida = path.resolve('site/og.png');
execFileSync(navegador, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
  '--window-size=1200,630', `--screenshot=${saida}`, pathToFileURL(path.resolve('site/og.html')).href,
], { stdio: 'ignore' });
console.log(`site/og.png gerado com ${path.basename(navegador)}`);
