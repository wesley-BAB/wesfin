import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import api from './app.js';
import { config } from './config.js';
import { CABECALHOS_SITE } from './seguranca.js';
import { COOKIE_SESSAO, rotasDoApp } from './siteRotas.js';

// Servidor local: a API + o build web do app na mesma origem.
const raiz = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(api);

// Frontend: build web (npm run build). Mesmas regras do _redirects do Netlify:
// "/" é a página pública, ou o app com cookie de sessão; telas do app -> app.html; resto -> 404.
const web = path.join(raiz, '..', 'app', 'dist');
if (existsSync(path.join(web, 'app.html'))) {
  const telas = new Set(rotasDoApp(path.join(raiz, '..', 'app', 'src', 'app')));
  const comSessao = (req) => (req.headers.cookie ?? '').split(';').some((c) => c.trim().startsWith(`${COOKIE_SESSAO}=`));
  app.use((req, res, next) => {
    res.set(CABECALHOS_SITE);
    next();
  });
  app.get('/', (req, res, next) => (comSessao(req) ? res.sendFile(path.join(web, 'app.html')) : next()));
  app.use(express.static(web));
  app.get(/^(?!\/api\/).*/, (req, res) => {
    if (telas.has(req.path.replace(/(.)\/$/, '$1'))) return res.sendFile(path.join(web, 'app.html'));
    res.status(404).sendFile(path.join(web, '404.html'));
  });
}

app.listen(config.port, () => console.log(`WESFIN API rodando em http://localhost:${config.port}`));
