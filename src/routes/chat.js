import { Router } from 'express';
import { buscarTodas, db, q } from '../db.js';
import { intervaloMesAtual, mesAtual, pad, partesLocais } from '../datas.js';
import { cartoesDaConta, resumoCartoes } from '../services/cartoes.js';
import { NOMES_MES, interpretarConsulta } from '../services/consultas.js';
import { lembretesDaConta } from '../services/lembretes.js';
import { metasDaConta } from '../services/metas.js';
import { responderConsulta } from '../services/relatorios.js';
import { cotacoes } from '../services/cotacoes.js';
import { interpretarMensagem, lerValor, normalizar, sugerirCorrecoes } from '../services/parser.js';
import { criarTransacao, garantirCategoria } from '../services/transacoes.js';
import { registrarLog } from '../services/logs.js';
import { aprenderPalavras, carregarRobo, preencher, significa } from '../services/robo.js';
import { gerarLancamentos } from '../services/recorrencias.js';
import { planoDoUsuario, usarComando, usoDaWesia } from '../services/assinaturas.js';
import * as v from '../validacao.js';
import { TIPOS } from './transacoes.js';

const router = Router();

// Plano grátis: a WESIA tem um limite de comandos por mês. Conta só o que ela faz
// (lançamento gravado ou consulta respondida); perguntas e confirmações não contam.
// Toda resposta do chat leva `uso` para o app mostrar quantos restam.
router.use(async (req, res, next) => {
  req.plano = await planoDoUsuario(req.usuario.id);
  req.uso = req.plano.plus ? null : await usoDaWesia(req.usuario.id);
  const json = res.json.bind(res);
  res.json = (corpo) => json(req.uso && corpo && typeof corpo === 'object' && !Array.isArray(corpo) ? { ...corpo, uso: req.uso } : corpo);
  next();
});

const semComandos = (req) => Boolean(req.uso) && req.uso.usados >= req.uso.limite;

async function responderLimite(req, res) {
  const { textos } = await carregarRobo();
  const renova = req.uso.renova.split('-').reverse().join('/');
  return res.json({ resposta: preencher(textos.limite_wesia, { limite: req.uso.limite, renova }), limite: true });
}

// Gasta um comando do plano grátis; false = acabou (já respondeu com o aviso).
async function gastarComando(req, res) {
  if (!req.uso) return true;
  const usados = await usarComando(req.usuario.id);
  if (usados === null) {
    req.uso = { ...req.uso, usados: req.uso.limite };
    await responderLimite(req, res);
    return false;
  }
  req.uso = { ...req.uso, usados };
  return true;
}

const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

async function resumoDoMes(contaId) {
  const { inicio, fim } = intervaloMesAtual();
  await gerarLancamentos(contaId, new Date(new Date(fim).getTime() - 1));
  const lista = await buscarTodas(() =>
    db.from('transacoes').select('tipo, valor, status').eq('conta_id', contaId).gte('data', inicio).lt('data', fim).order('id'),
  );
  const soma = (filtro) => lista.filter(filtro).reduce((t, x) => t + Number(x.valor), 0);
  const entradas = soma((x) => x.tipo === 'entrada' && x.status === 'pago');
  const saidas = soma((x) => x.tipo === 'saida' && x.status === 'pago');
  const investimentos = soma((x) => x.tipo === 'investimento' && x.status === 'pago');
  const aPagar = soma((x) => x.tipo === 'saida' && x.status === 'a_pagar');
  return [
    'Resumo do mês',
    `Entradas: ${brl(entradas)}`,
    `Saídas: ${brl(saidas)}`,
    `Investimentos: ${brl(investimentos)}`,
    `Saldo livre: ${brl(entradas - saidas - investimentos)}`,
    `A pagar: ${brl(aPagar)}`,
  ].join('\n');
}

const diaMes = (iso) => {
  const p = partesLocais(new Date(iso));
  return `${pad(p.dia)}/${pad(p.mes)}`;
};
const nomeMes = (competencia) => NOMES_MES[Number(competencia.slice(5, 7)) - 1];

// "vence hoje", "vence amanhã", "vence em 3 dias", "venceu 05/12"
function quando(iso) {
  const p = partesLocais(new Date(iso));
  const h = mesAtual();
  const dias = Math.round((Date.UTC(p.ano, p.mes - 1, p.dia) - Date.UTC(h.ano, h.mes - 1, h.dia)) / 86_400_000);
  if (dias < 0) return `venceu ${diaMes(iso)}`;
  if (dias === 0) return 'vence hoje';
  if (dias === 1) return 'vence amanhã';
  return `vence em ${dias} dias (${diaMes(iso)})`;
}

// Comando "fatura": cada cartão com a fatura atual, as em aberto e o limite.
async function resumoFaturas(contaId, textos) {
  const cartoes = await resumoCartoes(contaId);
  if (!cartoes.length) return textos.sem_cartao;
  return cartoes.map((c) => {
    const linhas = [c.nome];
    // Faturas anteriores à atual ainda sem pagar (fechadas ou vencidas).
    for (const f of c.abertas.filter((f) => f.competencia < c.atual.competencia)) {
      linhas.push(`• A pagar: fatura de ${nomeMes(f.competencia)} ${brl(f.total)}, ${quando(f.vencimento)}`);
    }
    linhas.push(`• Fatura de ${nomeMes(c.atual.competencia)} (vence ${diaMes(c.atual.vencimento)}): ${brl(c.atual.total)}`);
    const futuras = c.abertas.filter((f) => f.competencia > c.atual.competencia);
    if (futuras.length) {
      linhas.push(`• Próximas faturas (parcelas): ${brl(futuras.reduce((s, f) => s + f.total, 0))} até ${nomeMes(futuras.at(-1).competencia)}`);
    }
    if (c.limite) linhas.push(`• Limite disponível: ${brl(c.disponivel)} de ${brl(c.limite)}`);
    return linhas.join('\n');
  }).join('\n\n');
}

// Comando "metas": progresso de cada meta.
async function resumoMetas(contaId, textos) {
  const metas = await metasDaConta(contaId);
  if (!metas.length) return textos.sem_metas;
  return ['Suas metas', ...metas.map((m) => {
    const pct = Math.min(100, Math.round((m.guardado / m.valor_alvo) * 100));
    const prazo = m.prazo ? ` · até ${m.prazo.slice(5, 7)}/${m.prazo.slice(0, 4)}` : '';
    return `• ${m.nome}: ${brl(m.guardado)} de ${brl(m.valor_alvo)} (${pct}%)${m.concluida ? ' · concluída!' : ` · faltam ${brl(m.falta)}`}${prazo}`;
  })].join('\n');
}

// Comando "dólar"/"cotação" e conversão rápida ("100 dólares", "50 euros em reais").
const NOME_MOEDA = { USD: 'Dólar', EUR: 'Euro' };
const pct = (n) => `${n >= 0 ? '▲' : '▼'} ${Math.abs(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
async function respostaCotacao() {
  const lista = await cotacoes();
  const linhas = lista.map((c) => `${NOME_MOEDA[c.moeda]}: ${brl(c.venda)} (${pct(c.variacao)} hoje)`);
  const fonte = lista[0].desatualizada ? ' (fonte fora do ar, última salva)' : '';
  return [...linhas, `Cotação comercial${fonte} de ${diaMes(lista[0].cotado_em)}. Calculadora em Câmbio, no menu.`].join('\n');
}
function lerConversao(mensagem) {
  const m = /^(?:quanto (?:e|da|sao|custa) )?r?\$?\s*([\d.,]+)\s*(dolar|dolares|usd|euro|euros|eur)(?: em reais)?\??$/.exec(normalizar(mensagem));
  if (!m) return null;
  const valor = lerValor(m[1]);
  return valor ? { valor, moeda: m[2].startsWith('e') ? 'EUR' : 'USD' } : null;
}
async function respostaConversao({ valor, moeda }) {
  const c = (await cotacoes()).find((x) => x.moeda === moeda);
  const simbolo = moeda === 'USD' ? 'US$' : '€';
  return `${simbolo} ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} = ${brl(valor * c.compra)}\nCotação comercial: ${brl(c.compra)} (${pct(c.variacao)} hoje). Para comprar a moeda: ${brl(valor * c.venda)}.`;
}

// Se o parser não achou categoria, reaproveita a de um lançamento anterior do
// mesmo usuário com a mesma descrição.
async function categoriaPorHistorico(req, descricao, tipo) {
  const anterior = await q(
    db.from('transacoes')
      .select('categoria_id')
      .eq('conta_id', req.conta.id)
      .eq('criado_por', req.usuario.id)
      .eq('tipo', tipo)
      .ilike('descricao', descricao.replace(/[%_]/g, ''))
      .not('categoria_id', 'is', null)
      .order('criado_em', { ascending: false })
      .limit(1),
  );
  return anterior[0]?.categoria_id ?? null;
}

// Cria a categoria confirmada no chat (ou reaproveita uma de mesmo nome, ignorando acentos).
const CORES = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
async function categoriaDoChat(req, nome, tipo, categorias) {
  const existente = categorias.find((c) => normalizar(c.nome) === normalizar(nome));
  if (existente) return { id: existente.id, criada: false };
  const cor = CORES[categorias.length % CORES.length];
  const categoria = await q(db.from('categorias').insert({ usuario_id: req.usuario.id, nome, tipo, cor }).select('id').single());
  await registrarLog(req, 'categoria.criar', { entidade: 'categoria', entidadeId: categoria.id, detalhes: { nome, origem: 'chat' } });
  return { id: categoria.id, criada: true };
}

// Primeira mensagem e atalhos do chat (também vêm do banco).
router.get('/inicio', async (req, res) => {
  const { textos } = await carregarRobo();
  // Contas e faturas vencendo: a WESIA já avisa ao abrir.
  const { preferencias } = await q(db.from('usuarios').select('preferencias').eq('id', req.usuario.id).single());
  const lembretes = await lembretesDaConta(req.conta.id, preferencias?.lembrete_dias ?? 3);
  const lembrete = lembretes.length
    ? preencher(textos.lembrete_inicio, { itens: lembretes.slice(0, 6).map((l) => `• ${l.descricao} ${brl(l.valor)}, ${quando(l.vencimento)}`).join('\n') })
    : null;
  res.json({
    lembrete,
    boas_vindas: textos.boas_vindas,
    sugestoes: textos.sugestoes.split('\n').map((s) => s.trim()).filter(Boolean),
    guia: {
      nao_entendi: textos.guia_nao_entendi,
      tipo: textos.guia_tipo,
      valor: textos.guia_valor,
      valor_invalido: textos.guia_valor_invalido,
      categoria: textos.guia_categoria,
      cancelado: textos.cancelado,
      fim: textos.guia_fim,
    },
  });
});

// Quantas vezes cada categoria aparece nos últimos 500 lançamentos da conta:
// o chat mostra as 5 mais usadas e guarda as demais atrás do botão "+".
router.get('/categorias-usadas', async (req, res) => {
  const ultimos = await q(
    db.from('transacoes')
      .select('categoria_id')
      .eq('conta_id', req.conta.id)
      .not('categoria_id', 'is', null)
      .order('criado_em', { ascending: false })
      .limit(500),
  );
  const usos = {};
  for (const t of ultimos) usos[t.categoria_id] = (usos[t.categoria_id] ?? 0) + 1;
  res.json(usos);
});

router.post('/', async (req, res) => {
  const robo = await carregarRobo();
  const { vocab, textos } = robo;
  if (semComandos(req)) return responderLimite(req, res);
  if (req.body?.guiado) return registrarGuiado(req, res);
  // Escolheu uma categoria existente depois de dizer Não a criar uma nova: registra a
  // frase original (com data, cartão, parcelas...) nessa categoria.
  if (req.body?.confirmando && req.body?.categoria_id) {
    const original = v.texto(req.body.confirmando, 'a mensagem original', { max: 200 });
    const categoriaId = v.id(req.body.categoria_id, 'categoria');
    await garantirCategoria(req, categoriaId);
    return registrar(req, res, robo, original, { semCorrecao: true, categoriaId });
  }
  const mensagem = v.texto(req.body?.mensagem, 'a mensagem', { max: 200 });

  // Resposta a uma pergunta do robô ("criar a categoria?"): pelo botão (`resposta`)
  // ou digitada (sim/não do vocabulário). Qualquer outra coisa encerra a pergunta
  // e é tratada como mensagem nova; sem `confirmacao` na volta, o app desativa os botões.
  if (req.body?.confirmando) {
    const original = v.texto(req.body.confirmando, 'a mensagem original', { max: 200 });
    const resposta = typeof req.body.resposta === 'boolean'
      ? req.body.resposta
      : significa(vocab, 'sim', mensagem) ? true : significa(vocab, 'nao', mensagem) ? false : null;
    if (req.body.correcao) {
      // "Você quis dizer...?": sim registra a frase corrigida e aprende as palavras;
      // não segue com a frase como veio (a sugestão é ignorada).
      if (resposta === true) return registrarCorrigido(req, res, robo, original);
      if (resposta === false) return registrar(req, res, robo, original, { semCorrecao: true, confirmacao: 'nao' });
    } else {
      // Não criar: oferece as categorias que já existem (ou cancelar).
      if (resposta === false) return registrar(req, res, robo, original, { semCorrecao: true, confirmacao: 'nao', escolherCategoria: true });
      if (resposta === true) return registrar(req, res, robo, original, { criarCategoria: true, confirmacao: 'sim' });
    }
  }

  // Consultas: cada resposta gasta um comando no plano grátis.
  const responder = async (gerar) => (await gastarComando(req, res)) && res.json({ resposta: await gerar() });
  if (significa(vocab, 'ajuda', mensagem)) return res.json({ resposta: textos.ajuda });
  if (significa(vocab, 'saldo', mensagem)) return responder(() => resumoDoMes(req.conta.id));
  if (significa(vocab, 'fatura', mensagem)) return responder(() => resumoFaturas(req.conta.id, textos));
  if (significa(vocab, 'metas', mensagem)) return responder(() => resumoMetas(req.conta.id, textos));
  if (significa(vocab, 'cotacao', mensagem)) return responder(() => respostaCotacao());
  const conversao = lerConversao(mensagem);
  if (conversao) return responder(() => respostaConversao(conversao));
  // "gerar relatório de dezembro", "relatório anual", "mostrar entradas de dezembro"
  const consulta = interpretarConsulta(mensagem, vocab, mesAtual());
  if (consulta) return responder(() => responderConsulta(req.conta.id, consulta, textos));
  return registrar(req, res, robo, mensagem, {});
});

const categoriasDoUsuario = (req) => q(db.from('categorias').select('id, nome, tipo').eq('usuario_id', req.usuario.id));

// Cartões e metas da conta: o parser reconhece "no nubank", "em 3x" e "guardei 200 viagem".
async function extrasDaConta(req) {
  const [cartoes, metas] = await Promise.all([
    cartoesDaConta(req.conta.id),
    q(db.from('metas').select('id, nome').eq('conta_id', req.conta.id)),
  ]);
  return { cartoes, metas };
}

async function registrar(req, res, { vocab, textos }, mensagem, { criarCategoria = false, semCorrecao = criarCategoria, confirmacao, aviso, escolherCategoria = false, categoriaId = null } = {}) {
  const [categorias, extras] = await Promise.all([categoriasDoUsuario(req), extrasDaConta(req)]);

  // Palavra desconhecida parecida com uma conhecida: pergunta antes ("Você quis dizer...?").
  // `original` volta para o app, que a reenvia junto com o Sim/Não.
  if (!semCorrecao) {
    const sugestao = sugerirCorrecoes(mensagem, categorias, vocab, extras);
    if (sugestao) {
      return res.json({
        resposta: preencher(textos.pergunta_correcao, { frase: sugestao.texto }),
        pergunta: { correcao: true },
        original: mensagem,
        confirmacao,
      });
    }
  }

  const lido = interpretarMensagem(mensagem, categorias, vocab, textos, extras);
  if (lido.semCartao) return res.json({ resposta: textos.sem_cartao, confirmacao });
  if (lido.cartaoAmbiguo) {
    const nomes = extras.cartoes.map((c) => c.nome);
    const exemplo = `gastei ${String(lido.valor ?? 50).replace('.', ',')} ${lido.descricao ?? 'Mercado'} no ${nomes[0]}`;
    return res.json({ resposta: preencher(textos.cartao_qual, { exemplo, cartoes: nomes.join(', ') }), confirmacao });
  }
  if (lido.erro) {
    // Não entendeu: o app segue com o registro guiado (botões), perguntando só o que falta.
    // Sem tipo nem valor não parece um lançamento, então a descrição não é aproveitada.
    const { tipo, valor, descricao } = lido.parcial;
    const guia = { tipo, valor, descricao: tipo || valor ? descricao : null };
    return res.json({ resposta: textos.guia_nao_entendi, guia, confirmacao });
  }

  if (categoriaId) lido.categoria_id = categoriaId;
  lido.categoria_id ??= await categoriaPorHistorico(req, lido.descricao, lido.tipo);

  // A categoria precisa existir: sem ela, pergunta antes de gravar.
  let categoriaCriada = false;
  if (!lido.categoria_id) {
    if (escolherCategoria) {
      const doTipo = categorias.filter((c) => c.tipo === lido.tipo || c.tipo === 'ambos');
      if (!doTipo.length) return res.json({ resposta: textos.cancelado, confirmacao });
      return res.json({ resposta: textos.escolher_categoria, escolher: { tipo: lido.tipo, original: mensagem }, confirmacao });
    }
    if (!criarCategoria) {
      return res.json({
        resposta: preencher(textos.pergunta_categoria, { categoria: lido.categoriaSugerida }),
        pergunta: { categoria: lido.categoriaSugerida },
        original: mensagem,
        confirmacao,
      });
    }
    ({ id: lido.categoria_id, criada: categoriaCriada } = await categoriaDoChat(req, lido.categoriaSugerida, lido.tipo, categorias));
  }

  await gravar(req, res, lido, { categoriaCriada, confirmacao, aviso });
}

// Sim na correção. As trocas são recalculadas aqui a partir da mensagem original
// (nada do que o app manda vai direto para o vocabulário, que vale para todos).
async function registrarCorrigido(req, res, robo, original) {
  const sugestao = sugerirCorrecoes(original, await categoriasDoUsuario(req), robo.vocab, await extrasDaConta(req));
  if (!sugestao) return registrar(req, res, robo, original, { semCorrecao: true, confirmacao: 'sim' });
  const aprendidas = await aprenderPalavras(sugestao.trocas);
  let aviso = null;
  if (aprendidas.length) {
    await registrarLog(req, 'robo.aprender', { entidade: 'robo', detalhes: { palavras: aprendidas, frase: original } });
    aviso = preencher(robo.textos.aprendi, { palavras: aprendidas.map((p) => `"${p.palavra}"`).join(', ') });
  }
  return registrar(req, res, robo, sugestao.texto, { semCorrecao: true, confirmacao: 'sim', aviso });
}

// Registro guiado: tipo, valor e categoria escolhidos nos botões (ou o nome de uma
// categoria digitado, criada se não existir). Sem descrição, usa o nome da categoria.
async function registrarGuiado(req, res) {
  const g = req.body.guiado;
  const tipo = v.umDe(g.tipo, TIPOS, 'Tipo');
  const valor = v.dinheiro(g.valor);
  let categoria;
  let categoriaCriada = false;
  if (g.categoria_id) {
    const id = v.id(g.categoria_id, 'categoria');
    await garantirCategoria(req, id);
    categoria = await q(db.from('categorias').select('id, nome').eq('id', id).single());
  } else {
    const nome = v.texto(g.categoria_nome, 'a categoria', { max: 40 });
    const categorias = await q(db.from('categorias').select('id, nome, tipo').eq('usuario_id', req.usuario.id));
    const r = await categoriaDoChat(req, nome, tipo, categorias);
    categoria = { id: r.id, nome: categorias.find((c) => c.id === r.id)?.nome ?? nome };
    categoriaCriada = r.criada;
  }
  const descricao = typeof g.descricao === 'string' && g.descricao.trim() ? v.texto(g.descricao, 'a descrição') : categoria.nome;
  const lido = { tipo, valor, descricao, categoria_id: categoria.id, recorrencia: 'unica', status: 'pago', diasAtras: 0 };
  await gravar(req, res, lido, { categoriaCriada });
}

async function gravar(req, res, lido, { categoriaCriada = false, confirmacao, aviso } = {}) {
  if (!(await gastarComando(req, res))) return;
  const data = new Date(Date.now() - lido.diasAtras * 86_400_000);
  const transacao = await criarTransacao(req, { ...lido, data }, 'chat');

  const rotuloTipo = { entrada: 'Entrada', saida: 'Saída', investimento: 'Investimento' }[transacao.tipo];
  const registrado = transacao.tipo === 'investimento' ? 'registrado' : 'registrada';
  const partes = [`${rotuloTipo} de ${brl(transacao.valor)} ${registrado}`, transacao.descricao];
  if (transacao.categoria) partes.push(`Categoria: ${transacao.categoria.nome}${categoriaCriada ? ' (criada agora)' : ''}`);
  if (transacao.cartao) partes.push(`Cartão: ${transacao.cartao.nome} · fatura de ${nomeMes(transacao.fatura)}`);
  if (transacao.parcelas) partes.push(`Em ${transacao.parcelas}x de ${brl(lido.valor / transacao.parcelas)}`);
  if (transacao.meta) partes.push(`Meta: ${transacao.meta.nome}`);
  if (lido.recorrencia === 'mensal') partes.push('Repete todo mês');
  if (transacao.status === 'a_pagar') partes.push(transacao.tipo === 'entrada' ? 'Status: a receber' : 'Status: a pagar');

  const resposta = [aviso, partes.join('\n')].filter(Boolean).join('\n\n');
  res.status(201).json({ resposta, transacao, confirmacao, categoriaCriada });
}

export default router;