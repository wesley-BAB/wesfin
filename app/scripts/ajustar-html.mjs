// Depois do `expo export -p web`: marca a página como português e desliga a tradução
// automática do navegador (o Expo gera lang="en" e o Chrome traduzia
// "Registre rápido" como se fosse inglês, virando "Cadastre-se").
import { readFileSync, writeFileSync } from 'node:fs';

const arquivo = new URL('../dist/index.html', import.meta.url);
let html = readFileSync(arquivo, 'utf8');
html = html.replace(/<html[^>]*>/, '<html lang="pt-BR" translate="no">');
if (!html.includes('name="google"')) html = html.replace('<head>', '<head><meta name="google" content="notranslate" />');
// Instalável como app (PWA), com "Compartilhar com o WESFIN" (share_target no manifest).
if (!html.includes('rel="manifest"')) html = html.replace('<head>', '<head><link rel="manifest" href="/site.webmanifest" /><link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
writeFileSync(arquivo, html);
console.log('index.html: lang="pt-BR", sem tradução automática');
