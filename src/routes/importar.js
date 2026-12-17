import { Router } from 'express';
import { db, q, HttpError } from '../db.js';
import { garantirCartao } from '../services/cartoes.js';
import { revisarCodigo, revisarTexto } from '../services/captura.js';
import { MAX_ITENS, analisarArquivo, confirmarItens, prepararItens } from '../services/importacao.js';
import { TAMANHO_MAXIMO } from '../services/extrato.js';
import * as v from '../validacao.js';
import { TIPOS } from './transacoes.js';

// Captura rápida com revisão: importar extrato/fatura (CSV, OFX, PDF). Ler um item
// nunca grava nada; só POST /confirmar, com os itens que a pessoa aprovou.
const router = Router();

const cartaoDoCorpo = async (req) => (req.body?.cartao_id ? garantirCartao(req, v.id(req.body.cartao_id, 'Cartão')) : null);

// Arquivo em base64 (o app lê e manda; o servidor não guarda o arquivo).
router.post('/arquivo', async (req, res) => {
  const conteudo = req.body?.conteudo;
  if (typeof conteudo !== 'string' || !conteudo) throw new HttpError(400, 'Escolha um arquivo');
  if (conteudo.length > Math.ceil(TAMANHO_MAXIMO / 3) * 4 + 4) throw new HttpError(400, 'Arquivo muito grande (máximo 4 MB). Exporte um período menor.');
  const bytes = Buffer.from(conteudo, 'base64');
  const nome = typeof req.body.nome === 'string' ? req.body.nome.slice(0, 200) : '';
  res.json(await analisarArquivo(req, { bytes, nome, cartao: await cartaoDoCorpo(req) }));
});

// Item lido (como veio do arquivo/código), sem as escolhas da revisão.
function lerOriginal(o = {}) {
  return {
    data: v.dataDoDia(o.data, 'Data') ?? (() => { throw new HttpError(400, 'Data inválida'); })(),
    valor: v.dinheiro(o.valor),
    tipo: v.umDe(o.tipo, TIPOS, 'Tipo'),
    descricao: v.texto(String(o.descricao ?? '').slice(0, 120) || 'Sem descrição', 'a descrição'),
  };
}

const lerLista = (lista) => {
  if (!Array.isArray(lista) || !lista.length) throw new HttpError(400, 'Nenhum item para salvar');
  if (lista.length > MAX_ITENS) throw new HttpError(400, `No máximo ${MAX_ITENS} itens por vez`);
  return lista;
};

// Trocou o destino (conta <-> cartão) na revisão: refaz sugestões e duplicidade
// com os itens como foram lidos.
router.post('/conferir', async (req, res) => {
  const importacaoId = v.id(req.body?.importacao_id, 'Importação');
  const importacao = await q(db.from('importacoes').select('id, status').eq('id', importacaoId).eq('conta_id', req.conta.id).maybeSingle());
  if (!importacao || importacao.status !== 'analisada') throw new HttpError(404, 'Importação não encontrada');
  const fonte = v.umDe(req.body?.fonte, ['ofx', 'csv', 'csv_perfil', 'pdf', 'pix', 'boleto', 'ocr'], 'Fonte');
  const itens = lerLista(req.body?.itens).map((i) => ({
    ...lerOriginal(i),
    id_externo: typeof i.id_externo === 'string' ? i.id_externo.slice(0, 80) : null,
    status: i.status === 'a_pagar' ? 'a_pagar' : 'pago',
    incerto: Boolean(i.incerto),
    confianca: typeof i.confianca_base === 'number' ? Math.max(0, Math.min(1, i.confianca_base)) : undefined,
  }));
  res.json({ itens: await prepararItens(req, itens, { fonte, cartao: await cartaoDoCorpo(req) }) });
});

router.post('/confirmar', async (req, res) => {
  const importacaoId = v.id(req.body?.importacao_id, 'Importação');
  const cartao = await cartaoDoCorpo(req);
  const itens = lerLista(req.body?.itens).map((i) => ({
    tipo: v.umDe(i.tipo, TIPOS, 'Tipo'),
    valor: v.dinheiro(i.valor),
    data: v.dataDoDia(i.data, 'Data') ?? (() => { throw new HttpError(400, 'Data inválida'); })(),
    descricao: v.texto(i.descricao, 'a descrição'),
    categoria_id: v.idOpcional(i.categoria_id, 'Categoria'),
    categoria_sugerida_id: v.idOpcional(i.categoria_sugerida_id, 'Categoria sugerida'),
    status: v.umDe(i.status ?? 'pago', ['pago', 'a_pagar'], 'Situação'),
    id_externo: typeof i.id_externo === 'string' && i.id_externo ? i.id_externo.slice(0, 80) : null,
    ocorrencia: Number.isInteger(i.ocorrencia) && i.ocorrencia > 0 && i.ocorrencia < 10_000 ? i.ocorrencia : 1,
    permitir_duplicado: i.permitir_duplicado === true,
    original: i.original ? lerOriginal(i.original) : null,
    confianca: typeof i.confianca === 'number' && Number.isFinite(i.confianca) ? Math.max(0, Math.min(1, i.confianca)) : null,
  }));
  res.status(201).json(await confirmarItens(req, { importacaoId, cartao, itens }));
});

// Pix copia e cola ou linha digitável/código de barras de boleto (colado ou lido pela câmera).
router.post('/codigo', async (req, res) => {
  res.json(await revisarCodigo(req, v.texto(req.body?.codigo, 'o código', { max: 600 })));
});

// Texto de uma foto (OCR no aparelho) ou compartilhado de outro app. Não é guardado.
router.post('/texto', async (req, res) => {
  const fonte = v.umDe(req.body?.fonte ?? 'texto', ['ocr', 'texto'], 'Fonte');
  res.json(await revisarTexto(req, v.texto(req.body?.texto, 'o texto', { max: 8000 }), fonte));
});

// Últimas importações da conta (só metadados).
router.get('/historico', async (req, res) => {
  res.json(await q(
    db.from('importacoes').select('id, origem, formato, perfil, itens_lidos, criados, duplicados, status, erro, criado_em')
      .eq('conta_id', req.conta.id).order('criado_em', { ascending: false }).order('id').limit(20),
  ));
});

export default router;
