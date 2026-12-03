import { Router } from 'express';
import { db, q } from '../db.js';
import { intervaloMesAtual, mesAtual } from '../datas.js';
import { interpretarConsulta } from '../services/consultas.js';
import { responderConsulta } from '../services/relatorios.js';
import { interpretarMensagem, normalizar, sugerirCorrecoes } from '../services/parser.js';
import { criarTransacao, garantirCategoria } from '../services/transacoes.js';
import { registrarLog } from '../services/logs.js';
import { aprenderPalavras, carregarRobo, preencher, significa } from '../services/robo.js';
import { gerarLancamentos } from '../services/recorrencias.js';
import * as v from '../validacao.js';
import { TIPOS } from './transacoes.js';

const router = Router();

const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

async function resumoDoMes(contaId) {
  const { inicio, fim } = intervaloMesAtual();
  await gerarLancamentos(contaId, new Date(new Date(fim).getTime() - 1));
  const lista = await q(
    db.from('transacoes').select('tipo, valor, status').eq('conta_id', contaId).gte('data', inicio).lt('data', fim),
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
  res.json({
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
  if (req.body?.guiado) return registrarGuiado(req, res);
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
      if (resposta === false) return res.json({ resposta: textos.cancelado, confirmacao: 'nao' });
      if (resposta === true) return registrar(req, res, robo, original, { criarCategoria: true, confirmacao: 'sim' });
    }
  }

  if (significa(vocab, 'ajuda', mensagem)) return res.json({ resposta: textos.ajuda });
  if (significa(vocab, 'saldo', mensagem)) return res.json({ resposta: await resumoDoMes(req.conta.id) });
  // "gerar relatório de dezembro", "relatório anual", "mostrar entradas de dezembro"
  const consulta = interpretarConsulta(mensagem, vocab, mesAtual());
  if (consulta) return res.json({ resposta: await responderConsulta(req.conta.id, consulta, textos) });
  return registrar(req, res, robo, mensagem, {});
});

const categoriasDoUsuario = (req) => q(db.from('categorias').select('id, nome, tipo').eq('usuario_id', req.usuario.id));

async function registrar(req, res, { vocab, textos }, mensagem, { criarCategoria = false, semCorrecao = criarCategoria, confirmacao, aviso } = {}) {
  const categorias = await categoriasDoUsuario(req);

  // Palavra desconhecida parecida com uma conhecida: pergunta antes ("Você quis dizer...?").
  // `original` volta para o app, que a reenvia junto com o Sim/Não.
  if (!semCorrecao) {
    const sugestao = sugerirCorrecoes(mensagem, categorias, vocab);
    if (sugestao) {
      return res.json({
        resposta: preencher(textos.pergunta_correcao, { frase: sugestao.texto }),
        pergunta: { correcao: true },
        original: mensagem,
        confirmacao,
      });
    }
  }

  const lido = interpretarMensagem(mensagem, categorias, vocab, textos);
  if (lido.erro) {
    // Não entendeu: o app segue com o registro guiado (botões), perguntando só o que falta.
    // Sem tipo nem valor não parece um lançamento, então a descrição não é aproveitada.
    const { tipo, valor, descricao } = lido.parcial;
    const guia = { tipo, valor, descricao: tipo || valor ? descricao : null };
    return res.json({ resposta: textos.guia_nao_entendi, guia, confirmacao });
  }

  lido.categoria_id ??= await categoriaPorHistorico(req, lido.descricao, lido.tipo);

  // A categoria precisa existir: sem ela, pergunta antes de gravar.
  let categoriaCriada = false;
  if (!lido.categoria_id) {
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
  const sugestao = sugerirCorrecoes(original, await categoriasDoUsuario(req), robo.vocab);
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
  const data = new Date(Date.now() - lido.diasAtras * 86_400_000);
  const transacao = await criarTransacao(req, { ...lido, data }, 'chat');

  const rotuloTipo = { entrada: 'Entrada', saida: 'Saída', investimento: 'Investimento' }[transacao.tipo];
  const registrado = transacao.tipo === 'investimento' ? 'registrado' : 'registrada';
  const partes = [`${rotuloTipo} de ${brl(transacao.valor)} ${registrado}`, transacao.descricao];
  if (transacao.categoria) partes.push(`Categoria: ${transacao.categoria.nome}${categoriaCriada ? ' (criada agora)' : ''}`);
  if (lido.recorrencia === 'mensal') partes.push('Repete todo mês');
  if (transacao.status === 'a_pagar') partes.push(transacao.tipo === 'entrada' ? 'Status: a receber' : 'Status: a pagar');

  const resposta = [aviso, partes.join('\n')].filter(Boolean).join('\n\n');
  res.status(201).json({ resposta, transacao, confirmacao, categoriaCriada });
}

export default router;