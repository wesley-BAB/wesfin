import { config } from '../config.js';
import { db, q } from '../db.js';
import { competencia, indiceMes, mesDoIndice, pad, partesLocais } from '../datas.js';
import { NOMES_MES } from './consultas.js';
import { gerarLancamentos } from './recorrencias.js';
import { preencher } from './robo.js';

// Respostas das consultas da WESIA (ver services/consultas.js): relatório do mês ou
// do ano e lista de lançamentos de um tipo. Os títulos vêm de robo_respostas.

const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ROTULO_TIPO = { saida: 'Gastos', entrada: 'Entradas', investimento: 'Investimentos' };
const SINAL = { saida: '−', entrada: '+', investimento: '↗' };
const LIMITE_LISTA = 40; // linhas na lista; o total sempre considera tudo
const POR_PAGINA = 1000; // máximo que o Supabase devolve por consulta

const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function intervalo({ ano, mes, meses }) {
  const fim = mesDoIndice(indiceMes({ ano, mes }) + meses);
  return {
    inicio: `${competencia({ ano, mes })}T00:00:00${config.tzOffset}`,
    fim: `${competencia(fim)}T00:00:00${config.tzOffset}`,
  };
}

async function lancamentos(contaId, { inicio, fim }, tipo) {
  const todos = [];
  for (let de = 0; ; de += POR_PAGINA) {
    let consulta = db.from('transacoes')
      .select('tipo, valor, status, data, descricao, parcela, parcelas, categoria:categorias(nome), cartao:cartoes(nome)')
      .eq('conta_id', contaId)
      .gte('data', inicio)
      .lt('data', fim)
      .order('data')
      .range(de, de + POR_PAGINA - 1);
    if (tipo) consulta = consulta.eq('tipo', tipo);
    const pagina = await q(consulta);
    todos.push(...pagina);
    if (pagina.length < POR_PAGINA) return todos;
  }
}

export async function responderConsulta(contaId, { acao, tipo, periodo }, textos) {
  const faixa = intervalo(periodo);
  // Contas mensais do período entram mesmo que ninguém tenha aberto aquele mês ainda.
  await gerarLancamentos(contaId, new Date(new Date(faixa.fim).getTime() - 1));
  const lista = await lancamentos(contaId, faixa, tipo);
  if (!lista.length) return preencher(textos.consulta_vazia, { periodo: periodo.rotulo });
  return acao === 'listar' ? montarLista(lista, tipo, periodo, textos) : montarRelatorio(lista, periodo, textos);
}

function somar(lista) {
  const soma = (filtro) => lista.filter(filtro).reduce((t, x) => t + Number(x.valor), 0);
  return {
    entradas: soma((x) => x.tipo === 'entrada' && x.status === 'pago'),
    saidas: soma((x) => x.tipo === 'saida' && x.status === 'pago'),
    investimentos: soma((x) => x.tipo === 'investimento' && x.status === 'pago'),
    aPagar: soma((x) => x.tipo === 'saida' && x.status === 'a_pagar'),
    aReceber: soma((x) => x.tipo === 'entrada' && x.status === 'a_pagar'),
  };
}

function montarRelatorio(lista, periodo, textos) {
  const t = somar(lista);
  const linhas = [
    preencher(textos.relatorio_titulo, { periodo: periodo.rotulo }),
    `Entradas: ${brl(t.entradas)}`,
    `Gastos: ${brl(t.saidas)}`,
    `Investimentos: ${brl(t.investimentos)}`,
    `Saldo livre: ${brl(t.entradas - t.saidas - t.investimentos)}`,
  ];
  if (t.aPagar) linhas.push(`A pagar: ${brl(t.aPagar)}`);
  if (t.aReceber) linhas.push(`A receber: ${brl(t.aReceber)}`);

  // Ano: uma linha por mês com movimento.
  if (periodo.meses > 1) {
    linhas.push('', 'Por mês:');
    for (let i = 0; i < periodo.meses; i++) {
      const { ano, mes } = mesDoIndice(indiceMes(periodo) + i);
      const doMes = lista.filter((x) => {
        const p = partesLocais(new Date(x.data));
        return p.ano === ano && p.mes === mes;
      });
      if (!doMes.length) continue;
      const m = somar(doMes);
      linhas.push(`• ${NOMES_MES[mes - 1]}: entradas ${brl(m.entradas)} · gastos ${brl(m.saidas)} · investido ${brl(m.investimentos)}`);
    }
  }

  // Onde foi o dinheiro: as 5 categorias com mais gastos pagos.
  const porCategoria = {};
  for (const x of lista) {
    if (x.tipo !== 'saida' || x.status !== 'pago') continue;
    const nome = x.categoria?.nome ?? 'Sem categoria';
    porCategoria[nome] = (porCategoria[nome] ?? 0) + Number(x.valor);
  }
  const maiores = Object.entries(porCategoria).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (maiores.length && t.saidas) {
    linhas.push('', 'Maiores gastos:');
    for (const [nome, valor] of maiores) linhas.push(`• ${nome}: ${brl(valor)} (${Math.round((valor / t.saidas) * 100)}%)`);
  }
  return linhas.join('\n');
}

function montarLista(lista, tipo, periodo, textos) {
  const titulo = preencher(textos.lista_titulo, { tipo: tipo ? ROTULO_TIPO[tipo] : 'Lançamentos', periodo: periodo.rotulo });
  const linhas = [maiuscula(titulo)];
  for (const x of lista.slice(0, LIMITE_LISTA)) {
    const { dia, mes } = partesLocais(new Date(x.data));
    const sinal = tipo ? '•' : SINAL[x.tipo];
    const categoria = x.categoria?.nome && x.categoria.nome !== x.descricao ? ` (${x.categoria.nome})` : '';
    const pendente = x.status === 'a_pagar' ? (x.tipo === 'entrada' ? ' · a receber' : ' · a pagar') : '';
    const parcela = x.parcelas ? ` (${x.parcela}/${x.parcelas})` : '';
    const cartao = x.cartao ? ` · ${x.cartao.nome}` : '';
    linhas.push(`${sinal} ${pad(dia)}/${pad(mes)} ${x.descricao}${parcela} — ${brl(x.valor)}${categoria}${cartao}${pendente}`);
  }
  if (lista.length > LIMITE_LISTA) linhas.push(`… e mais ${lista.length - LIMITE_LISTA} lançamentos`);

  const qtd = `${lista.length} ${lista.length === 1 ? 'lançamento' : 'lançamentos'}`;
  if (tipo) {
    linhas.push('', `Total: ${brl(lista.reduce((s, x) => s + Number(x.valor), 0))} (${qtd})`);
  } else {
    const t = somar(lista);
    linhas.push('', `Entradas ${brl(t.entradas)} · gastos ${brl(t.saidas)} · investido ${brl(t.investimentos)} (${qtd})`);
  }
  return linhas.join('\n');
}
