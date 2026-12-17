import { HttpError } from '../db.js';
import { config } from '../config.js';
import { lerBoleto, pareceBoleto } from './boleto.js';
import { novaImportacao, prepararItens } from './importacao.js';
import { acharCodigo, extrairDeTexto } from './leitura-texto.js';
import { lerPix, parecePix } from './pix.js';

// Pix, boleto e texto de foto viram um item de revisão (mesma tela da importação).

const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBr = (iso) => iso.split('-').reverse().join('/');
const hojeLocal = () => new Date(Date.now() + offsetMs()).toISOString().slice(0, 10);
function offsetMs() {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(config.tzOffset);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) * 60_000 : 0;
}

const SEM_VALOR = 'Não achei o valor: toque em Editar e informe antes de salvar.';

async function revisao(req, origem, { item, fonte, perfilNome, detalhes = [], avisos = [], textoLido = null }) {
  const importacao = await novaImportacao(req, origem, 1);
  const itens = await prepararItens(req, [{ ...item, valor: item.valor ?? 0 }], { fonte });
  if (!item.valor) {
    itens[0].selecionado = false;
    itens[0].aviso = itens[0].aviso ?? SEM_VALOR;
  }
  return { importacao_id: importacao.id, fonte, perfil_nome: perfilNome, itens, detalhes, avisos, texto_lido: textoLido };
}

export async function revisarPix(req, codigo) {
  let pix;
  try { pix = lerPix(codigo); } catch (e) { throw new HttpError(422, e.message); }
  const descricao = `Pix ${pix.recebedor ?? 'enviado'}${pix.descricao ? ` - ${pix.descricao}` : ''}`;
  return revisao(req, 'pix', {
    fonte: 'pix',
    perfilNome: pix.dinamico ? 'Pix copia e cola (cobrança)' : 'Pix copia e cola',
    item: { data: hojeLocal(), valor: pix.valor, tipo: 'saida', descricao, id_externo: pix.txid, status: 'pago', confianca: pix.valor ? 0.9 : 0.5 },
    detalhes: [
      ['Recebedor', pix.recebedor ?? 'não informado'],
      ['Cidade', pix.cidade ?? 'não informada'],
      ['Valor', pix.valor ? brl(pix.valor) : 'em aberto (quem paga escolhe)'],
      ...(pix.chave ? [['Chave', `${pix.chave} (${pix.tipo_chave})`]] : []),
      ...(pix.txid ? [['Identificador', pix.txid]] : []),
      ...(pix.descricao ? [['Descrição', pix.descricao]] : []),
    ],
    avisos: ['O WESFIN não paga o Pix: só registra. Se ainda não pagou, mude a situação para "A pagar" em Editar.'],
  });
}

export async function revisarBoleto(req, linha) {
  const hoje = hojeLocal();
  let b;
  try { b = lerBoleto(linha, { hoje }); } catch (e) { throw new HttpError(422, e.message); }
  const descricao = b.tipo === 'bancario' ? `Boleto ${b.banco}` : `Conta ${b.segmento ?? 'de consumo'}`;
  const avisos = ['O WESFIN não paga o boleto: só registra como conta a pagar. Marque como pago depois de pagar.'];
  if (!b.vencimento) avisos.push('Este tipo de conta não traz o vencimento no código: confira a data em Editar.');
  return revisao(req, 'boleto', {
    fonte: 'boleto',
    perfilNome: b.tipo === 'bancario' ? 'Boleto bancário' : 'Conta de consumo / tributo',
    item: { data: b.vencimento ?? hoje, valor: b.valor, tipo: 'saida', descricao, id_externo: b.codigo_barras, status: 'a_pagar', confianca: b.valor ? (b.vencimento ? 0.9 : 0.75) : 0.5 },
    detalhes: [
      [b.tipo === 'bancario' ? 'Banco' : 'Tipo', b.tipo === 'bancario' ? b.banco : (b.segmento ?? 'Arrecadação')],
      ['Valor', b.valor ? brl(b.valor) : 'não informado no código'],
      ['Vencimento', b.vencimento ? dataBr(b.vencimento) : 'não informado no código'],
    ],
    avisos,
  });
}

export function revisarCodigo(req, codigo) {
  const texto = String(codigo ?? '').trim();
  if (parecePix(texto)) return revisarPix(req, texto);
  if (pareceBoleto(texto)) return revisarBoleto(req, texto);
  throw new HttpError(422, 'Não reconheci o código. Cole o Pix copia e cola inteiro (começa com 000201) ou a linha digitável do boleto (47 ou 48 números).');
}

// Texto de foto (OCR feito no aparelho) ou compartilhado de outro app.
export async function revisarTexto(req, texto, fonte) {
  const codigo = acharCodigo(texto);
  if (codigo) return revisarCodigo(req, codigo);
  const hoje = hojeLocal();
  const lido = extrairDeTexto(texto, { hoje });
  const avisos = ['Leitura de foto pode errar: confira valor, data e descrição antes de salvar.'];
  if (!lido.data) avisos.push('Não achei a data: usei a de hoje.');
  if (lido.candidatos.valores.length > 1) avisos.push(`Outros valores no texto: ${lido.candidatos.valores.filter((v) => v !== lido.valor).slice(0, 3).map(brl).join(', ')}.`);
  const descricao = [lido.estabelecimento ?? (fonte === 'ocr' ? 'Comprovante' : 'Texto compartilhado'), lido.forma_pagamento ? `(${lido.forma_pagamento})` : null].filter(Boolean).join(' ');
  return revisao(req, fonte === 'ocr' ? 'ocr' : 'texto', {
    fonte: 'ocr',
    perfilNome: fonte === 'ocr' ? 'Foto de comprovante' : 'Texto compartilhado',
    item: { data: lido.data ?? hoje, valor: lido.valor, tipo: lido.tipo, descricao, status: 'pago', confianca: lido.confianca },
    detalhes: [
      ['Valor encontrado', lido.valor ? brl(lido.valor) : 'nenhum'],
      ['Data', lido.data ? dataBr(lido.data) : 'não encontrada'],
      ['Estabelecimento', lido.estabelecimento ?? 'não encontrado'],
      ['Forma de pagamento', lido.forma_pagamento ?? 'não encontrada'],
    ],
    avisos,
    textoLido: fonte === 'ocr' ? String(texto).slice(0, 4000) : null,
  });
}
