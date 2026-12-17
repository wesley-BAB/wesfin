import express from 'express';
import { config } from './config.js';
import { autenticar, exigirConta } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import contasRoutes from './routes/contas.js';
import categoriasRoutes from './routes/categorias.js';
import transacoesRoutes from './routes/transacoes.js';
import recorrenciasRoutes from './routes/recorrencias.js';
import chatRoutes from './routes/chat.js';
import importarRoutes from './routes/importar.js';
import previsaoRoutes from './routes/previsao.js';
import wesiaRoutes from './routes/wesia.js';
import cartoesRoutes from './routes/cartoes.js';
import metasRoutes from './routes/metas.js';
import lembretesRoutes from './routes/lembretes.js';
import cotacoesRoutes from './routes/cotacoes.js';
import logsRoutes from './routes/logs.js';
import adminRoutes from './routes/admin.js';
import assinaturaRoutes from './routes/assinatura.js';
import webhookMercadoPago from './routes/webhookMercadoPago.js';
import { CABECALHOS_API } from './seguranca.js';
import { HttpError } from './db.js';

// A API em si. Roda local por src/server.js e no Netlify por netlify/functions/api.mjs.
const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use('/api', (req, res, next) => {
  res.set(CABECALHOS_API);
  next();
});

// CORS só para as origens configuradas (ex.: Expo web em desenvolvimento), com cookie.
app.use('/api', (req, res, next) => {
  const origem = req.headers.origin;
  if (origem && config.corsOrigens.includes(origem)) {
    res.set({
      'Access-Control-Allow-Origin': origem,
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Conta-Id',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      Vary: 'Origin',
    });
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

// Importar extrato/fatura manda o arquivo (até 4 MB) em base64; o resto da API fica em 100 kB.
app.use('/api/importar', express.json({ limit: '6mb' }));
app.use(express.json({ limit: '100kb' }));
// Respostas da API nunca ficam em cache (valores financeiros).
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

app.get('/api/config', (req, res) => res.json({ googleClientId: config.googleClientId }));
app.use('/api/auth', authRoutes);
app.use('/api/contas', autenticar, contasRoutes);
app.use('/api/categorias', autenticar, categoriasRoutes);
app.use('/api/transacoes', autenticar, exigirConta, transacoesRoutes);
app.use('/api/recorrencias', autenticar, exigirConta, recorrenciasRoutes);
app.use('/api/cartoes', autenticar, exigirConta, cartoesRoutes);
app.use('/api/metas', autenticar, exigirConta, metasRoutes);
app.use('/api/lembretes', autenticar, exigirConta, lembretesRoutes);
app.use('/api/cotacoes', autenticar, cotacoesRoutes);
app.use('/api/chat', autenticar, exigirConta, chatRoutes);
app.use('/api/importar', autenticar, exigirConta, importarRoutes);
app.use('/api/previsao', autenticar, exigirConta, previsaoRoutes);
app.use('/api/wesia', autenticar, exigirConta, wesiaRoutes);
app.use('/api/logs', autenticar, exigirConta, logsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/assinatura', autenticar, assinaturaRoutes);
app.use('/api/pagamentos/webhook', webhookMercadoPago);
app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada' }));

app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  // Erros previstos (HttpError) mostram a mensagem; os inesperados, só a genérica.
  const previsto = err instanceof HttpError;
  res.status(status).json({ erro: status >= 500 && !previsto ? 'Erro interno, tente novamente' : err.message });
});

export default app;
