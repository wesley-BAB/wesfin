// Entende pedidos de consulta no chat da WESIA (as palavras vêm do banco, robo_palavras):
//   "gerar relatório de dezembro"   -> relatório (entradas, gastos, investimentos) do mês
//   "relatório anual"               -> relatório do ano atual até o mês atual
//   "relatório de 2025"             -> relatório do ano de 2025 inteiro ("ano passado" também)
//   "mostrar entradas de dezembro"  -> lista das entradas do mês
//   "gastos do mês passado"         -> lista (tipo + período, sem valor, também vale)
// Mensagem com valor ("gasto mercado 50") não é consulta: é lançamento.

import { casar, lerValor, maisParecida, normalizar } from './parser.js';
import { VOCABULARIO_PADRAO } from './robo-padrao.js';

export const NOMES_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MESES = NOMES_MES.map((_, i) => `mes_${String(i + 1).padStart(2, '0')}`);
const TIPOS = ['saida', 'entrada', 'investimento'];
const LIGACAO = new Set(['de', 'do', 'da', 'dos', 'das', 'no', 'na', 'nos', 'nas', 'em', 'com', 'o', 'a', 'os', 'as', 'meu', 'minha', 'meus', 'minhas', 'todos', 'todas']);

// `hoje` = { ano, mes } local. Devolve null se não for consulta; senão
// { acao: 'relatorio' | 'listar', tipo, periodo: { ano, mes, meses, rotulo } }
// (`mes` = primeiro mês, `meses` = quantos meses).
export function interpretarConsulta(texto, vocab, hoje) {
  const lista = (significado) => vocab[significado] ?? VOCABULARIO_PADRAO[significado] ?? [];
  const tokens = String(texto || '').trim().split(/\s+/).map((t) => t.replace(/[.,!?;:…]+$/u, '')).filter(Boolean);
  const normais = tokens.map(normalizar);

  let acao = null;
  let tipo = null;
  let mes = null;
  let ano = null;
  let anual = false;
  let anoAnterior = false;
  let relativo = null;
  let palavraTipo = null;
  let desconhecidas = 0;

  for (let i = 0; i < normais.length; i++) {
    const n = normais[i];
    const casa = (significado, palavras = lista(significado)) => casar(normais, i, palavras);
    let k;
    if (/^(19|20)\d{2}$/.test(n)) { ano = Number(n); continue; }
    if (lerValor(tokens[i]) !== null) return null; // tem valor: é lançamento
    // Período: vale a expressão mais longa ("do mês passado" ganha de "do mês").
    const [periodo, tamanho] = ['mes_passado', 'mes_atual', 'ano_passado', 'periodo_ano']
      .map((p) => [p, casa(p)])
      .reduce((a, b) => (b[1] > a[1] ? b : a));
    if ((k = casa('relatorio'))) acao ??= 'relatorio';
    else if ((k = casa('listar'))) acao ??= 'listar';
    else if ((k = tamanho)) {
      if (periodo === 'mes_passado') relativo = -1;
      else if (periodo === 'mes_atual') relativo = 0;
      else if (periodo === 'ano_passado') anoAnterior = true;
      else anual = true;
    } else if ((k = MESES.map((m) => casa(m)).find(Boolean))) mes = MESES.findIndex((m) => casa(m)) + 1;
    // Letras soltas ("e", "s") não contam como tipo numa consulta.
    else if ((k = TIPOS.map((t) => casa(`tipo_${t}`, lista(`tipo_${t}`).filter((p) => p.length > 1))).find(Boolean))) {
      tipo ??= TIPOS.find((t) => casa(`tipo_${t}`, lista(`tipo_${t}`).filter((p) => p.length > 1)));
      palavraTipo ??= normais.slice(i, i + k).join(' ');
    } else {
      // Mês ou comando escrito errado ("dezenbro", "relatoro"): aceita sem perguntar.
      const candidatas = (significado, para) => lista(significado).filter((p) => p.length >= 5).map((alvo) => ({ alvo, para, significado }));
      const achado = n.length >= 5 && maisParecida(n, [
        ...MESES.flatMap((m, j) => candidatas(m, j + 1)),
        ...candidatas('relatorio', 'relatorio'),
        ...candidatas('listar', 'listar'),
      ]);
      if (typeof achado?.para === 'number') mes = achado.para;
      else if (achado) acao ??= achado.para;
      else if (!LIGACAO.has(n)) desconhecidas += 1;
      k = 1;
    }
    i += k - 1;
  }

  // "apliquei 2000 no tesouro direto": o "ano" é o valor de um lançamento (verbo de tipo e
  // palavras que não são de consulta). "gastos de 2025" continua sendo consulta.
  if (ano && !acao && !anoAnterior && desconhecidas && palavraTipo && !palavraTipo.endsWith('s')) return null;
  if (anoAnterior) ano ??= hoje.ano - 1;
  const temPeriodo = mes || anual || ano || relativo !== null;
  if (!acao && !(tipo && temPeriodo)) return null;
  // Relatório de um tipo só ("relatório de gastos") vira a lista desse tipo.
  if (!acao || tipo) acao = 'listar';

  let periodo;
  if (mes) {
    // Mês sem ano: o mais recente (em janeiro, "dezembro" é o do ano passado).
    const a = ano ?? (mes > hoje.mes ? hoje.ano - 1 : hoje.ano);
    periodo = { ano: a, mes, meses: 1, rotulo: `${NOMES_MES[mes - 1]} de ${a}` };
  } else if (anual || ano) {
    const a = ano ?? hoje.ano;
    // Ano atual: só até o mês atual (os dados de agora, sem contas futuras).
    const meses = a === hoje.ano ? hoje.mes : 12;
    periodo = { ano: a, mes: 1, meses, rotulo: a === hoje.ano ? `${a} (até ${NOMES_MES[hoje.mes - 1]})` : `${a}` };
  } else {
    const indice = hoje.ano * 12 + (hoje.mes - 1) + (relativo ?? 0);
    const a = Math.floor(indice / 12);
    const m = (indice % 12) + 1;
    periodo = { ano: a, mes: m, meses: 1, rotulo: `${NOMES_MES[m - 1]} de ${a}` };
  }
  return { acao, tipo, periodo };
}
