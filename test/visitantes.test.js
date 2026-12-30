import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

process.env.SUPABASE_URL ||= 'https://exemplo.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'chave-de-teste';
process.env.GOOGLE_CLIENT_ID ||= 'cliente-de-teste';
const {
  classificarOrigem, ehBot, estatisticasTempo, montarVisita, normalizarCaminho,
  resumirVisitas, validarDuracao, visitaIdValido,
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
    { dia: '2026-12-30', criado_em: '2026-12-30T15:00:00Z', caminho: '/', origem_tipo: 'busca', origem_nome: 'Google', visitante_hash: 'a', dispositivo: 'celular', navegador: 'Chrome', duracao_segundos: 60 },
    { dia: '2026-12-30', criado_em: '2026-12-30T16:00:00Z', caminho: '/guias/', origem_tipo: 'busca', origem_nome: 'Google', visitante_hash: 'a', dispositivo: 'celular', navegador: 'Chrome', duracao_segundos: 180 },
    { dia: '2026-12-29', criado_em: '2026-12-29T16:00:00Z', caminho: '/', origem_tipo: 'direto', origem_nome: 'Direto', visitante_hash: 'b', dispositivo: 'computador', navegador: 'Firefox' },
  ];
  const resumo = resumirVisitas(linhas, new Date('2026-12-30T18:00:00Z'));
  assert.deepEqual(resumo.hoje, {
    visitas: 2, visitantes: 1, visitasComTempo: 2, tempoTotalSegundos: 240,
    tempoMedioSegundos: 120, tempoMedianaSegundos: 120,
  });
  assert.equal(resumo.ultimos7.visitas, 3);
  assert.equal(resumo.ultimos7.visitantes, 2);
  assert.equal(resumo.ultimos7.visitasComTempo, 2); // visita antiga sem duração fora da média
  assert.equal(resumo.origens[0].tempoMedioSegundos, 120);
  assert.equal(resumo.paginas.find((x) => x.nome === '/guias/').tempoMedioSegundos, 180);
  assert.equal(resumo.recentes[0].duracao_segundos, 180);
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

test('duração valida limites, ID anônimo e estatísticas de tempo', () => {
  assert.equal(validarDuracao(42.9), 42);
  assert.equal(validarDuracao(0), 0);
  assert.equal(validarDuracao(99999), 3600);
  assert.equal(validarDuracao(-1), null);
  assert.equal(validarDuracao('abc'), null);
  assert.equal(validarDuracao(null), null);
  assert.equal(validarDuracao(undefined), null);
  assert.deepEqual(estatisticasTempo([{ duracao_segundos: 30 }, { duracao_segundos: 90 }, {}, { duracao_segundos: null }]), {
    visitasComTempo: 2, tempoTotalSegundos: 120,
    tempoMedioSegundos: 60, tempoMedianaSegundos: 60,
  });
  assert.equal(visitaIdValido('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(visitaIdValido('nao-e-uuid'), false);
  const visita = montarVisita({
    corpo: { caminho: '/', visita_id: '550E8400-E29B-41D4-A716-446655440000' },
    ip: '203.0.113.10',
    userAgent: 'Mozilla/5.0 Chrome/120 Safari/537.36',
  });
  assert.equal(visita.visita_id, '550e8400-e29b-41d4-a716-446655440000');
});

test('coleta mede tempo visível e migração 021 é idempotente', () => {
  const coleta = readFileSync(new URL('../site/visitantes.js', import.meta.url), 'utf8');
  assert.match(coleta, /visibilitychange/);
  assert.match(coleta, /pagehide/);
  assert.match(coleta, /\/api\/visitantes\/tempo/);
  const rota = readFileSync(new URL('../src/routes/visitantes.js', import.meta.url), 'utf8');
  assert.match(rota, /router\.post\('\/tempo'/);
  assert.match(rota, /lerToken\(req, 'admin'\)/);
  const migracao = readFileSync(new URL('../supabase/migracao_021_tempo_visitantes.sql', import.meta.url), 'utf8');
  assert.match(migracao, /add column if not exists visita_id uuid/);
  assert.match(migracao, /add column if not exists duracao_segundos integer/);
  assert.match(migracao, /tempoMedioSegundos/);
  assert.match(migracao, /tempoMedianaSegundos/);
});
