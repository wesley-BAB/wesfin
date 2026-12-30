import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.SUPABASE_URL ||= 'https://exemplo.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'chave-de-teste';
process.env.GOOGLE_CLIENT_ID ||= 'cliente-de-teste';
const {
  classificarOrigem, ehBot, montarVisita, normalizarCaminho, resumirVisitas,
} = await import('../src/services/visitantes.js');

test('caminho público é normalizado e admin/API/assets ficam fora', () => {
  assert.equal(normalizarCaminho('/'), '/');
  assert.equal(normalizarCaminho('/guias'), '/guias/');
  assert.equal(normalizarCaminho('/guias/controle-de-gastos?utm_source=x'), '/guias/controle-de-gastos/');
  assert.equal(normalizarCaminho('/admin'), null);
  assert.equal(normalizarCaminho('/api/visitantes'), null);
  assert.equal(normalizarCaminho('/og.png'), null);
});

test('origem classifica busca, rede social, direto, outro site e UTM', () => {
  assert.deepEqual(classificarOrigem({ referrer: 'https://www.google.com/search?q=app+financeiro' }),
    { origem_tipo: 'busca', origem_nome: 'Google', referrer_host: 'google.com' });
  assert.equal(classificarOrigem({ referrer: 'https://l.instagram.com/' }).origem_nome, 'Instagram');
  assert.equal(classificarOrigem({ referrer: 'https://wesfin.com.br/guias/' }).origem_tipo, 'direto');
  assert.equal(classificarOrigem({ referrer: 'https://blog.exemplo.com/post' }).origem_tipo, 'site');
  assert.deepEqual(classificarOrigem({ utmSource: 'Instagram', utmMedium: 'social' }),
    { origem_tipo: 'rede_social', origem_nome: 'instagram', referrer_host: null });
  assert.equal(classificarOrigem({ utmSource: 'google', utmMedium: 'cpc' }).origem_tipo, 'campanha');
});

test('bots conhecidos são ignorados e visita não guarda IP bruto', () => {
  assert.equal(ehBot('Googlebot/2.1'), true);
  assert.equal(ehBot('Mozilla/5.0 Chrome/120 Safari/537.36'), false);
  const visita = montarVisita({
    corpo: { caminho: '/', referrer: 'https://www.google.com/', utm_campaign: 'Lancamento 2026' },
    ip: '203.0.113.10',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Safari/604.1',
    cabecalhos: { 'cf-ipcountry': 'BR' },
    agora: new Date('2026-12-30T15:00:00Z'),
  });
  assert.equal(visita.dia, '2026-12-30');
  assert.equal(visita.dispositivo, 'celular');
  assert.equal(visita.pais, 'BR');
  assert.equal(visita.visitante_hash.length, 64);
  assert.equal(JSON.stringify(visita).includes('203.0.113.10'), false);
});

test('resumo agrega períodos, origens, páginas e série diária', () => {
  const linhas = [
    { dia: '2026-12-30', criado_em: '2026-12-30T15:00:00Z', caminho: '/', origem_tipo: 'busca', origem_nome: 'Google', visitante_hash: 'a', dispositivo: 'celular', navegador: 'Chrome' },
    { dia: '2026-12-30', criado_em: '2026-12-30T16:00:00Z', caminho: '/guias/', origem_tipo: 'busca', origem_nome: 'Google', visitante_hash: 'a', dispositivo: 'celular', navegador: 'Chrome' },
    { dia: '2026-12-29', criado_em: '2026-12-29T16:00:00Z', caminho: '/', origem_tipo: 'direto', origem_nome: 'Direto', visitante_hash: 'b', dispositivo: 'computador', navegador: 'Firefox' },
  ];
  const resumo = resumirVisitas(linhas, new Date('2026-12-30T18:00:00Z'));
  assert.deepEqual(resumo.hoje, { visitas: 2, visitantes: 1 });
  assert.deepEqual(resumo.ultimos7, { visitas: 3, visitantes: 2 });
  assert.equal(resumo.serie.length, 30);
  assert.equal(resumo.origens[0].nome, 'Google');
  assert.equal(resumo.recentes[0].caminho, '/guias/');
});

test('admin de visitantes exige autenticação e páginas públicas carregam a coleta', () => {
  const admin = readFileSync(new URL('../src/routes/admin.js', import.meta.url), 'utf8');
  assert.ok(admin.indexOf('router.use(autenticarAdmin)') < admin.indexOf("router.get('/visitantes'"));
  assert.match(readFileSync(new URL('../site/index.html', import.meta.url), 'utf8'), /src="\/visitantes\.js"/);
  assert.match(readFileSync(new URL('../site/modelo-guia.mjs', import.meta.url), 'utf8'), /src="\/visitantes\.js"/);
  assert.match(readFileSync(new URL('../supabase/migracao_020_visitantes.sql', import.meta.url), 'utf8'), /enable row level security/);
});
