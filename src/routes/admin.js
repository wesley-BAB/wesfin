import { Router } from 'express';
import { buscarTodas, db, q, HttpError } from '../db.js';
import { autenticarAdmin } from '../middleware/auth.js';
import { darCortesia, planosDosUsuarios, situacaoDoPlano, tirarCortesia } from '../services/assinaturas.js';
import { registrarLog } from '../services/logs.js';
import { criarSessao, entregarSessao, gravarCookie, lerToken, revogarSessao } from '../services/sessoes.js';
import { config } from '../config.js';
import { conferirSenha } from '../senha.js';
import * as v from '../validacao.js';
import treinamentoRobo from './adminRobo.js';
import wesiaDoUsuario from './adminWesiaUsuario.js';
import { resumoVisitantes } from '../services/visitantes.js';

const router = Router();

// Bloqueio contra força bruta, registrado no banco: 5 erros por IP a cada 15 minutos.
const JANELA_MS = 15 * 60_000;
const MAX_TENTATIVAS = 5;

async function verificarBloqueio(ip) {
  const desde = new Date(Date.now() - JANELA_MS).toISOString();
  const { count, error } = await db
    .from('tentativas_login')
    .select('id', { count: 'exact', head: true })
    .eq('ip', ip)
    .eq('sucesso', false)
    .gte('criado_em', desde);
  if (error) throw new Error(`Supabase: ${error.message}`);
  if ((count ?? 0) >= MAX_TENTATIVAS) throw new HttpError(429, 'Muitas tentativas. Aguarde 15 minutos.');
}

router.post('/login', async (req, res) => {
  await verificarBloqueio(req.ip);
  const usuario = String(req.body?.usuario ?? '').trim().toLowerCase().slice(0, 60);
  const senha = String(req.body?.senha ?? '');
  const admin = usuario ? await q(db.from('administradores').select('*').eq('usuario', usuario).maybeSingle()) : null;
  const ok = Boolean(admin) && (await conferirSenha(senha, admin.senha_hash));
  await q(db.from('tentativas_login').insert({ ip: req.ip, usuario, sucesso: ok }));
  if (!ok) throw new HttpError(401, 'Usuário ou senha inválidos');

  await q(db.from('administradores').update({ ultimo_login: new Date().toISOString() }).eq('id', admin.id));
  await registrarLog(req, 'admin.login', { entidade: 'administrador', entidadeId: admin.id, detalhes: { admin: admin.usuario } });
  const token = await criarSessao(req, 'admin', { adminId: admin.id });
  res.json({ usuario: admin.usuario, ...entregarSessao(req, res, 'admin', token) });
});

router.post('/sair', async (req, res) => {
  await revogarSessao(lerToken(req, 'admin'));
  gravarCookie(req, res, 'admin', null);
  res.status(204).end();
});

router.use(autenticarAdmin);

router.get('/me', (req, res) => res.json({ usuario: req.admin.usuario }));

router.get('/visitantes', async (req, res) => res.json(await resumoVisitantes()));

router.use('/robo', treinamentoRobo);
router.use('/usuarios/:id/wesia', wesiaDoUsuario);

// Todos os usuários do sistema, com contagens para ajudar na decisão de excluir.
async function contar(tabela, campo, valor) {
  const { count, error } = await db.from(tabela).select('id', { count: 'exact', head: true }).eq(campo, valor);
  if (error) throw new Error(`Supabase: ${error.message}`);
  return count ?? 0;
}

router.get('/usuarios', async (req, res) => {
  const usuarios = await buscarTodas(() =>
    db.from('usuarios').select('id, nome, email, foto_url, criado_em, ultimo_login').order('criado_em', { ascending: false }).order('id'),
  );
  const planos = await planosDosUsuarios();
  const lista = await Promise.all(
    usuarios.map(async (u) => ({
      ...u,
      plano: planos.get(u.id) ?? situacaoDoPlano(null),
      contas: await contar('contas', 'dono_id', u.id),
      lancamentos: await contar('transacoes', 'criado_por', u.id),
    })),
  );
  res.json(lista);
});

// WESIA Plus de cortesia (sem pagamento). `ate` = AAAA-MM-DD (fim do dia) ou vazio = sem prazo.
router.post('/usuarios/:id/plus', async (req, res) => {
  const id = v.id(req.params.id);
  const usuario = await q(db.from('usuarios').select('id, email').eq('id', id).maybeSingle());
  if (!usuario) throw new HttpError(404, 'Usuário não encontrado');
  let ate = null;
  if (req.body?.ate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.body.ate))) throw new HttpError(400, 'Data inválida (use AAAA-MM-DD)');
    ate = new Date(`${req.body.ate}T23:59:59${config.tzOffset}`);
    if (Number.isNaN(ate.getTime()) || ate <= new Date()) throw new HttpError(400, 'A data precisa ser no futuro');
  }
  await darCortesia(id, ate?.toISOString() ?? null, req.admin.usuario);
  await registrarLog(req, 'admin.dar_plus', { entidade: 'usuario', entidadeId: id, detalhes: { admin: req.admin.usuario, email: usuario.email, ate: req.body?.ate ?? null } });
  res.json({ ok: true });
});

router.delete('/usuarios/:id/plus', async (req, res) => {
  const id = v.id(req.params.id);
  await tirarCortesia(id);
  await registrarLog(req, 'admin.tirar_plus', { entidade: 'usuario', entidadeId: id, detalhes: { admin: req.admin.usuario } });
  res.status(204).end();
});

// Exclui o usuário e, em cascata, as contas das quais é dono (com lançamentos),
// suas categorias e seus acessos a contas de outras pessoas.
router.delete('/usuarios/:id', async (req, res) => {
  const id = v.id(req.params.id);
  const usuario = await q(db.from('usuarios').select('id, nome, email').eq('id', id).maybeSingle());
  if (!usuario) throw new HttpError(404, 'Usuário não encontrado');
  await q(db.from('conta_membros').delete().eq('email', usuario.email));
  await q(db.from('usuarios').delete().eq('id', id));
  await registrarLog(req, 'admin.excluir_usuario', {
    entidade: 'usuario',
    entidadeId: id,
    detalhes: { admin: req.admin.usuario, email: usuario.email, nome: usuario.nome },
  });
  res.status(204).end();
});

export default router;
