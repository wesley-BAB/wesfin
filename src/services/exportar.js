import { partesLocais, pad } from '../datas.js';

// Lançamentos em CSV para abrir no Excel / Google Planilhas (padrão brasileiro):
// separador ";", vírgula decimal, datas DD/MM/AAAA e BOM para os acentos.
const TIPO = { entrada: 'Entrada', saida: 'Saída', investimento: 'Investimento' };
const SINAL = { entrada: 1, saida: -1, investimento: -1 };

const data = (iso) => {
  if (!iso) return '';
  const { ano, mes, dia } = partesLocais(new Date(iso));
  return `${pad(dia)}/${pad(mes)}/${ano}`;
};
const dinheiro = (n) => Number(n).toFixed(2).replace('.', ',');
const mesFatura = (competencia) => (competencia ? `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}` : '');
// Aspas sempre que precisar; fórmula (=, +, -, @) vira texto para a planilha não executar.
function celula(valor) {
  let t = String(valor ?? '');
  if (/^[=+\-@\t\r]/.test(t) && !/^-?\d+(,\d+)?$/.test(t)) t = `'${t}`;
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export const COLUNAS = [
  'Data', 'Tipo', 'Descrição', 'Categoria', 'Valor', 'Valor com sinal', 'Situação', 'Pago em',
  'Cartão', 'Fatura', 'Parcela', 'Meta', 'Conta mensal', 'Lançado por',
];

export function csvDeLancamentos(lista) {
  const linhas = lista.map((t) => [
    data(t.data),
    TIPO[t.tipo] ?? t.tipo,
    t.descricao,
    t.categoria?.nome ?? '',
    dinheiro(t.valor),
    dinheiro(Number(t.valor) * (SINAL[t.tipo] ?? 1)),
    t.status === 'pago' ? (t.tipo === 'entrada' ? 'Recebido' : 'Pago') : t.tipo === 'entrada' ? 'A receber' : 'A pagar',
    data(t.pago_em),
    t.cartao?.nome ?? '',
    mesFatura(t.fatura),
    t.parcelas ? `${t.parcela}/${t.parcelas}` : '',
    t.meta?.nome ?? '',
    t.recorrencia_id ? 'Sim' : '',
    t.autor?.nome ?? t.autor?.email ?? '',
  ]);
  return `﻿${[COLUNAS, ...linhas].map((l) => l.map(celula).join(';')).join('\r\n')}\r\n`;
}
