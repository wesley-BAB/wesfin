import { buscarTodas, db } from '../db.js';
import { pad, partesLocais } from '../datas.js';
import { chaveEstabelecimento } from './extrato.js';

// Fase 7: hábitos por usuário, detectados nos lançamentos (sem IA, com os números à mostra).
//   estabelecimento     -> gasto frequente (3+ vezes em 90 dias) e a categoria de costume;
//   entrada_recorrente  -> entrada que cai todo mês por volta do mesmo dia (salário);
//   assinatura          -> mesmo gasto, valor parecido, mesmo dia, em 3+ meses diferentes;
//   semanal             -> gasto repetido em 4+ semanas diferentes nas últimas 6.
// Ficam em wesia_habitos: a pessoa vê, desliga o alerta ou apaga (apagado não volta).
// Hábito NUNCA cria lançamento sozinho; só avisa. Recorrência só a que ela configurar.

const DIA_MS = 86_400_000;
const diaIndice = (iso) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DIA_MS);
const r2 = (n) => Math.round(n * 100) / 100;
const mediana = (v) => {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const moda = (v) => {
  const c = new Map();
  for (const x of v) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};
// Distância circular entre dias do mês (dia 30 e dia 2 estão perto).
const distanciaDia = (a, b) => Math.min(Math.abs(a - b), 31 - Math.abs(a - b));
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

// transacoes: [{ tipo, valor, data: 'AAAA-MM-DD' (local), descricao, categoria_id, categoria, recorrencia_id, cartao_id }]
export function detectarHabitos(transacoes, hoje) {
  const hojeIdx = diaIndice(hoje);
  const grupos = new Map();
  for (const t of transacoes) {
    const chave = chaveEstabelecimento(t.descricao);
    if (!chave || t.tipo === 'investimento') continue;
    const k = `${t.tipo}|${chave}`;
    if (!grupos.has(k)) grupos.set(k, { tipo: t.tipo, chave, nome: t.descricao, itens: [] });
    grupos.get(k).itens.push(t);
  }
  const habitos = [];
  for (const g of grupos.values()) {
    const itens = g.itens.sort((a, b) => a.data.localeCompare(b.data));
    const valores = itens.map((t) => Number(t.valor));
    const meses = new Set(itens.map((t) => t.data.slice(0, 7)));
    const dias = itens.map((t) => Number(t.data.slice(8, 10)));
    const diaTipico = Math.round(mediana(dias));
    const dentroDoDia = dias.every((d) => distanciaDia(d, diaTipico) <= 5);
    const valorTipico = mediana(valores);
    const valorEstavel = valores.every((v) => Math.abs(v - valorTipico) <= Math.max(1, valorTipico * 0.15));
    const configurada = itens.some((t) => t.recorrencia_id);
    const nome = itens.at(-1).descricao;

    if (g.tipo === 'entrada' && meses.size >= 2 && dentroDoDia && !configurada) {
      habitos.push({ tipo: 'entrada_recorrente', chave: g.chave, dados: { nome, dia: diaTipico, valor: r2(valorTipico), meses: meses.size, ultimo: itens.at(-1).data } });
      continue;
    }
    if (g.tipo !== 'saida') continue;
    if (meses.size >= 3 && dentroDoDia && valorEstavel && !configurada) {
      habitos.push({ tipo: 'assinatura', chave: g.chave, dados: { nome, dia: diaTipico, valor: r2(valorTipico), meses: meses.size, ultimo: itens.at(-1).data, categoria: moda(itens.map((t) => t.categoria).filter(Boolean)) } });
      continue;
    }
    const recentes = itens.filter((t) => hojeIdx - diaIndice(t.data) <= 42);
    const semanas = new Set(recentes.map((t) => Math.floor((hojeIdx - diaIndice(t.data)) / 7)));
    if (semanas.size >= 4) {
      const diaSemana = moda(recentes.map((t) => new Date(`${t.data}T12:00:00Z`).getUTCDay()));
      habitos.push({ tipo: 'semanal', chave: g.chave, dados: { nome, vezes: recentes.length, semanas: semanas.size, media: r2(recentes.reduce((s, t) => s + Number(t.valor), 0) / recentes.length), dia_semana: SEMANA[diaSemana] } });
      continue;
    }
    const noventa = itens.filter((t) => hojeIdx - diaIndice(t.data) <= 90);
    if (noventa.length >= 3) {
      const categoria = moda(noventa.map((t) => t.categoria).filter(Boolean));
      habitos.push({ tipo: 'estabelecimento', chave: g.chave, dados: { nome, vezes: noventa.length, media: r2(noventa.reduce((s, t) => s + Number(t.valor), 0) / noventa.length), categoria } });
    }
  }
  return habitos;
}

const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
// Próxima data (AAAA-MM-DD) do dia `dia` a partir de hoje (dia 31 em fevereiro = último dia).
function proximoDia(hoje, dia) {
  const [a, m, d] = hoje.split('-').map(Number);
  const ultimo = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  let ano = a;
  let mes = m;
  if (dia < d) { mes += 1; if (mes > 12) { mes = 1; ano += 1; } }
  return `${ano}-${pad(mes)}-${pad(Math.min(dia, ultimo(ano, mes)))}`;
}

// Alertas de antecipação (cada um com motivo e números). `doMes`: lançamentos do mês atual.
export function alertasDeHabitos(habitos, hoje, doMes = []) {
  const alertas = [];
  const hojeIdx = diaIndice(hoje);
  const jaNoMes = (h) => doMes.some((t) => chaveEstabelecimento(t.descricao) === h.chave);
  for (const h of habitos.filter((x) => x.alertar !== false)) {
    const d = h.dados;
    if (h.tipo === 'assinatura' && !jaNoMes(h)) {
      const proxima = proximoDia(hoje, d.dia);
      const dias = diaIndice(proxima) - hojeIdx;
      if (dias > 1) continue;
      alertas.push({
        tipo: 'habito_assinatura', nivel: 'info',
        titulo: `Sua assinatura ${d.nome} costuma renovar ${dias === 0 ? 'hoje' : 'amanhã'}`,
        motivo: `Apareceu em ${d.meses} meses, sempre perto do dia ${d.dia}, por volta de ${brl(d.valor)}. Ainda não foi lançada este mês.`,
        numeros: { valor: d.valor, dia: d.dia, meses: d.meses },
      });
    }
    if (h.tipo === 'entrada_recorrente' && !jaNoMes(h)) {
      const atraso = Number(hoje.slice(8, 10)) - d.dia;
      if (atraso < 2 || atraso > 10) continue;
      alertas.push({
        tipo: 'habito_entrada', nivel: 'info',
        titulo: `${d.nome} ainda não entrou este mês`,
        motivo: `Costuma cair perto do dia ${d.dia} (${brl(d.valor)} em ${d.meses} meses). Se já recebeu, registre para a previsão ficar certa.`,
        numeros: { valor: d.valor, dia: d.dia },
      });
    }
  }
  return alertas;
}

// Fatura do cartão comprometendo boa parte da renda mensal média.
export function alertaFaturaRenda(faturas, rendaMedia, limite = 0.3) {
  if (!rendaMedia || rendaMedia <= 0) return [];
  return faturas
    .filter((f) => f.atual / rendaMedia >= limite)
    .map((f) => ({
      tipo: 'fatura_renda', nivel: f.atual / rendaMedia >= 0.5 ? 'critico' : 'atencao',
      titulo: `Fatura do ${f.nome} compromete ${Math.round((f.atual / rendaMedia) * 100)}% da sua renda`,
      motivo: `Fatura de ${brl(f.atual)} contra renda média de ${brl(rendaMedia)} por mês (entradas recebidas nos últimos 3 meses). Limite de alerta: ${Math.round(limite * 100)}%.`,
      numeros: { fatura: f.atual, renda: rendaMedia },
    }));
}

// ---------------------------------------------------------------------------
// Banco: detecta de novo no máximo a cada 6 horas por usuário e conta.

const local = (iso) => {
  const p = partesLocais(new Date(iso));
  return `${p.ano}-${pad(p.mes)}-${pad(p.dia)}`;
};

export async function atualizarHabitos(usuarioId, contaId, { forcar = false } = {}) {
  const atuais = await buscarTodas(() => db.from('wesia_habitos').select('*').eq('usuario_id', usuarioId).eq('conta_id', contaId).order('id'));
  const recente = atuais.some((h) => !h.ignorado && Date.now() - new Date(h.atualizado_em).getTime() < 6 * 3_600_000);
  if (recente && !forcar) return atuais.filter((h) => !h.ignorado);
  const p = partesLocais(new Date());
  const hoje = `${p.ano}-${pad(p.mes)}-${pad(p.dia)}`;
  const desde = new Date(Date.now() - 185 * DIA_MS).toISOString();
  const lista = await buscarTodas(() =>
    db.from('transacoes').select('id, tipo, valor, data, descricao, categoria_id, recorrencia_id, categoria:categorias(nome)').eq('conta_id', contaId).gte('data', desde).order('id'),
  );
  const detectados = detectarHabitos(lista.map((t) => ({ ...t, data: local(t.data), categoria: t.categoria?.nome ?? null })), hoje);
  const ignorados = new Set(atuais.filter((h) => h.ignorado).map((h) => `${h.tipo}|${h.chave}`));
  const agora = new Date().toISOString();
  const linhas = detectados
    .filter((h) => !ignorados.has(`${h.tipo}|${h.chave}`))
    .map((h) => ({ usuario_id: usuarioId, conta_id: contaId, tipo: h.tipo, chave: h.chave.slice(0, 80), dados: h.dados, atualizado_em: agora }));
  if (linhas.length) {
    const { error } = await db.from('wesia_habitos').upsert(linhas, { onConflict: 'usuario_id,conta_id,tipo,chave' });
    if (error) throw new Error(`Supabase: ${error.message}`);
  }
  // O que deixou de aparecer sai (os apagados pela pessoa continuam marcados).
  const vivos = new Set(linhas.map((h) => `${h.tipo}|${h.chave}`));
  const sumiram = atuais.filter((h) => !h.ignorado && !vivos.has(`${h.tipo}|${h.chave}`)).map((h) => h.id);
  if (sumiram.length) await db.from('wesia_habitos').delete().in('id', sumiram);
  return buscarTodas(() => db.from('wesia_habitos').select('*').eq('usuario_id', usuarioId).eq('conta_id', contaId).eq('ignorado', false).order('id'));
}
