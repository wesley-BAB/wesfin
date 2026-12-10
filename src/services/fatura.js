// Contas do cartão de crédito (sem banco, para dar para testar):
// em qual fatura cai uma compra e como dividir o valor em parcelas.
// Fatura = mês do vencimento ({ ano, mes }).

const indice = ({ ano, mes }) => ano * 12 + (mes - 1);
const doIndice = (i) => ({ ano: Math.floor(i / 12), mes: (i % 12) + 1 });
export const diasNoMes = ({ ano, mes }) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
export const somarMeses = (mes, n) => doIndice(indice(mes) + n);

// Compra no dia do fechamento ou depois já cai na fatura seguinte. Se o vencimento
// é antes do fechamento no calendário (fecha 25, vence 5), a fatura vence no mês seguinte.
export function faturaDaCompra(compra, { dia_fechamento, dia_vencimento }) {
  const fecha = Math.min(dia_fechamento, diasNoMes(compra));
  let i = indice(compra) + (compra.dia >= fecha ? 1 : 0);
  if (dia_vencimento <= dia_fechamento) i += 1;
  return doIndice(i);
}

// Dias de fechamento e vencimento da fatura do mês `fatura`, já ajustados a meses curtos.
export function diasDaFatura(fatura, { dia_fechamento, dia_vencimento }) {
  const mesFecha = somarMeses(fatura, dia_vencimento <= dia_fechamento ? -1 : 0);
  return {
    fechamento: { ...mesFecha, dia: Math.min(dia_fechamento, diasNoMes(mesFecha)) },
    vencimento: { ...fatura, dia: Math.min(dia_vencimento, diasNoMes(fatura)) },
  };
}

// 100 em 3x -> [33.34, 33.33, 33.33]: os centavos que sobram vão na primeira.
export function dividirParcelas(total, n) {
  const centavos = Math.round(total * 100);
  const base = Math.floor(centavos / n);
  return Array.from({ length: n }, (_, k) => (k === 0 ? centavos - base * (n - 1) : base) / 100);
}
