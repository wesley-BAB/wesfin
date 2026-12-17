import { createHash } from 'node:crypto';
import { normalizar } from './parser.js';

// Peças comuns da leitura de extratos e faturas (CSV, OFX, PDF), sem banco:
// texto do arquivo, valores e datas em formato brasileiro ou internacional,
// a "chave" do estabelecimento e a impressão digital de duplicidade.
//
// Cada leitor devolve itens no mesmo formato:
//   { data: 'AAAA-MM-DD', valor: 12.5 (sempre > 0), movimento: 'debito' | 'credito',
//     descricao, id_externo: string | null }
// `debito` = dinheiro saindo (gasto, compra no cartão); `credito` = entrando
// (salário, estorno, pagamento da fatura).

export const TAMANHO_MAXIMO = 4 * 1024 * 1024; // 4 MB por arquivo

// Bytes -> texto. Bancos brasileiros ainda exportam em Windows-1252 (OFX com
// CHARSET:1252, CSV do Excel); se não for UTF-8 válido, lê como 1252.
export function decodificarTexto(bytes) {
  let texto;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    texto = new TextDecoder('windows-1252').decode(bytes);
  }
  return texto.replace(/^﻿/, '');
}

// "R$ 1.234,56", "1,234.56", "-50,00", "(50,00)", "50,00-", "50,00 D", "1234.5" -> número com sinal.
// Devolve null se não for um valor.
export function lerValorFlexivel(entrada) {
  if (typeof entrada === 'number') return Number.isFinite(entrada) ? entrada : null;
  let s = String(entrada ?? '').replace(/[\s ]/g, '');
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) { negativo = true; s = s.slice(1, -1); }
  const sufixo = /([DC+-])$/i.exec(s);
  if (sufixo && /\d[DC+-]$/i.test(s)) {
    if (/[D-]/i.test(sufixo[1])) negativo = !negativo;
    s = s.slice(0, -1);
  }
  s = s.replace(/^r\$/i, '').replace(/^(us)?\$/i, '');
  if (s.startsWith('-')) { negativo = !negativo; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  s = s.replace(/^r\$/i, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const virgula = s.lastIndexOf(',');
  const ponto = s.lastIndexOf('.');
  if (virgula >= 0 && ponto >= 0) {
    // O último separador é o decimal.
    s = virgula > ponto ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (virgula >= 0) {
    if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, ''); // 1,234 (milhar internacional)
    else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
    else return null;
  } else if (ponto >= 0) {
    if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 1.234 (milhar brasileiro)
    else if (!/^\d+\.\d{1,2}$/.test(s)) return null;
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((negativo ? -n : n) * 100) / 100;
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const pad = (n) => String(n).padStart(2, '0');

function dataValida(ano, mes, dia) {
  if (ano < 1990 || ano > 2100 || mes < 1 || mes > 12 || dia < 1) return null;
  if (dia > new Date(Date.UTC(ano, mes, 0)).getUTCDate()) return null;
  return `${ano}-${pad(mes)}-${pad(dia)}`;
}

// Ano de uma data sem ano ("05/11", "05 NOV"): o `anoPadrao` do documento; se ficar
// mais de um mês no futuro em relação a `hoje`, é do ano anterior.
function comAno(mes, dia, anoPadrao, hoje) {
  const ano = anoPadrao ?? Number(hoje.slice(0, 4));
  const data = dataValida(ano, mes, dia);
  if (!data || anoPadrao) return data;
  const limite = new Date(`${hoje}T12:00:00Z`).getTime() + 31 * 86_400_000;
  return new Date(`${data}T12:00:00Z`).getTime() > limite ? dataValida(ano - 1, mes, dia) : data;
}

// "05/11/2026", "05/11/26", "2026-11-05", "05-11-2026", "05.11.2026", "20261105",
// "05/11" e "05 NOV" (sem ano: ver comAno) -> "2026-11-05". Devolve null se não for data.
export function lerDataFlexivel(entrada, { anoPadrao = null, hoje = new Date().toISOString().slice(0, 10) } = {}) {
  const s = String(entrada ?? '').trim().toLowerCase();
  let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[t\s].*)?$/.exec(s))) return dataValida(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{4})(\d{2})(\d{2})(?:\d{0,6})?(?:\.\d+)?(?:\[.*\])?$/.exec(s))) return dataValida(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s))) {
    const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return dataValida(ano, +m[2], +m[1]);
  }
  if ((m = /^(\d{1,2})\/(\d{1,2})$/.exec(s))) return comAno(+m[2], +m[1], anoPadrao, hoje);
  if ((m = /^(\d{1,2})\s*(?:de\s+)?([a-zç]{3})[a-zç]*\.?(?:\s*(?:de\s+)?(\d{4}))?$/.exec(normalizar(s)))) {
    const mes = MESES_CURTOS.indexOf(m[2]) + 1;
    if (!mes) return null;
    return m[3] ? dataValida(+m[3], mes, +m[1]) : comAno(mes, +m[1], anoPadrao, hoje);
  }
  return null;
}

// Palavras de banco que não dizem quem é o estabelecimento.
const RUIDO = new Set([
  'compra', 'no', 'na', 'debito', 'credito', 'cartao', 'pix', 'enviado', 'enviada', 'recebido', 'recebida',
  'transferencia', 'transf', 'pagamento', 'pgto', 'pag', 'de', 'do', 'da', 'para', 'pelo', 'via', 'ted', 'doc',
  'boleto', 'conta', 'parcela', 'parc', 'compras', 'aprovada', 'nacional', 'internacional', 'em', 'ao', 'a', 'o',
  'e', 'com', 'deb', 'cred', 'aut', 'elo', 'visa', 'master', 'mastercard', 'online', 'loja', 'ltda', 'me', 'sa', 'eireli',
]);

// Chave do estabelecimento: a descrição sem acento, números, datas, "parcela 2/10" e
// palavras de banco, até 4 palavras. "COMPRA DEBITO PADARIA SAO JOAO 12/11" -> "padaria sao joao".
export function chaveEstabelecimento(descricao) {
  const palavras = normalizar(descricao)
    .replace(/\d+\s*\/\s*\d+/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((p) => p && !/\d/.test(p) && !RUIDO.has(p) && p.length > 1);
  return palavras.slice(0, 4).join(' ').slice(0, 80);
}

// Impressão digital de duplicidade: conta (e cartão), data, valor, tipo, descrição
// normalizada e identificador do banco. `ocorrencia` separa linhas idênticas do mesmo
// arquivo (dois cafés iguais no mesmo dia); reimportar o mesmo arquivo dá as mesmas digitais.
export function impressaoDigital({ contaId, cartaoId, data, valor, tipo, descricao, idExterno, ocorrencia = 1 }) {
  const base = [contaId, cartaoId ?? '-', data, Number(valor).toFixed(2), tipo, chaveEstabelecimento(descricao) || normalizar(descricao), idExterno ?? '', ocorrencia].join('|');
  return createHash('sha256').update(base).digest('hex').slice(0, 40);
}

// Número de ocorrência de cada item entre itens idênticos (na ordem do arquivo).
export function numerarOcorrencias(itens, chave) {
  const vistos = new Map();
  return itens.map((item) => {
    const k = chave(item);
    const n = (vistos.get(k) ?? 0) + 1;
    vistos.set(k, n);
    return n;
  });
}

// Descrição limpa para o lançamento (espaços repetidos, tamanho do campo).
export const limparDescricao = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
