import { Router } from 'express';
import { buscarTodas, db, q } from '../db.js';
import { intervaloMesAtual, mesAtual, pad, partesLocais } from '../datas.js';
import { cartoesDaConta, resumoCartoes } from '../services/cartoes.js';
import { NOMES_MES } from '../services/consultas.js';
import { lembretesDaConta } from '../services/lembretes.js';
import { metasDaConta } from '../services/metas.js';
import { previsaoDaConta, textoAlertas, textoFaturas, textoFechamento, textoMetas, textoPorDia, textoPossoGastar } from '../services/previsao.js';
import { responderConsulta } from '../services/relatorios.js';
import { FONTE_NOME, cotacaoDe, cotacoes } from '../services/cotacoes.js';
import { MOEDAS_WESIA } from '../services/moedas.js';
import { interpretarMensagem, normalizar, sugerirCorrecoes } from '../services/parser.js';
import { eventoDaPergunta, lerResposta, precisaConfirmar } from '../services/confirmacao.js';
import { carregarConfig } from '../services/wesia-config.js';
import { chaveRegra, eventoPendente, montarEvento, registrarEvento, resolverEvento } from '../services/wesia-eventos.js';
import { avaliarConfianca, decidirAcao, explicarDuvida } from '../services/wesia-confianca.js';
import { cicloEmSegundoPlano, estatisticasDasRegras, estatisticasDoUsuario, registrarAprendizado, verificarRegrasDoEvento } from '../services/wesia-candidatos.js';
import { classificarCategoria, classificarTipo } from '../services/wesia-classificador.js';
import { detectarComando } from '../services/wesia-comandos.js';
import { categoriaAprendida } from '../services/wesia-usuario.js';
import { criarTransacao, garantirCategoria } from '../services/transacoes.js';
import { registrarLog } from '../services/logs.js';
import { aprenderPalavras, carregarRobo, preencher } from '../services/robo.js';
import { eventoDoErro, registrarDesfecho, registrarNaFila } from '../services/aprendizado.js';
import { interpretarComLlm, llmLigado } from '../services/llm.js';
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
  // Fase 1 da autonomia: o que a WESIA leu e decidiu vira um evento (wesia_eventos) quando a
  // resposta sai. Os passos do registro anotam em req.wesia; o corpo da resposta diz a ação.
  req.wesia = { origem: req.body?.voz === true ? 'voz' : req.body?.guiado ? 'guiado' : 'chat' };
  const json = res.json.bind(res);
  const enviar = (corpo) => json(req.uso && corpo && typeof corpo === 'object' && !Array.isArray(corpo) ? { ...corpo, uso: req.uso } : corpo);
  // O evento é gravado antes de a resposta sair: o Sim/Não seguinte sempre encontra a
  // pergunta, e nada fica para depois da resposta (que o Netlify pode congelar).
  // anotarEvento nunca lança (erro só vai para o log).
  res.json = (corpo) => {
    req.wesia.corpo = corpo;
    if (req.method !== 'POST' || req.path !== '/' || res.statusCode >= 400) return enviar(corpo);
    anotarEvento(req).catch(() => {}).finally(() => enviar(corpo));
    return res;
  };
  next();
});

// Ação tomada, pelo que a WESIA respondeu.
function acaoDaResposta(w) {
  const c = w.corpo ?? {};
  if (c.limite) return null;
  if (c.transacao) return 'gravou';
  if (w.comando) return 'consulta';
  if (c.pergunta?.confirmar) return w.conflito ? 'conflito' : 'confirmar';
  if (c.pergunta?.correcao) return 'sugeriu_correcao';
  if (c.pergunta?.categoria || c.escolher || w.pediuDado) return 'pedir_dado';
  if (c.guia) return c.guia.tipo || c.guia.valor ? 'pedir_dado' : 'nao_entendeu';
  return null;
}

async function anotarEvento(req) {
  const w = req.wesia;
  const acao = acaoDaResposta(w);
  if (!acao) return;
  // Sim a uma pergunta: o lançamento gravado fica ligado ao evento da pergunta (já resolvido).
  if (w.vinculo && acao === 'gravou') {
    await db.from('wesia_eventos').update({ transacao_id: w.corpo.transacao.id }).eq('id', w.vinculo);
    return;
  }
  if (w.vinculo && !w.corpo?.pergunta) return;
  const categoria = w.lido?.categoria_id ? (w.categorias ?? []).find((c) => c.id === w.lido.categoria_id)?.nome : null;
  await registrarEvento(montarEvento({
    usuarioId: req.usuario.id,
    contaId: req.conta.id,
    origem: w.origem,
    frase: w.frase ?? null,
    lido: w.lido ?? null,
    extra: { categoria, comando: w.comando ?? null, incompleto: w.incompleto ?? null },
    avaliacao: w.avaliacao ?? null,
    regras: w.regras ?? [],
    classificador: w.classificacao ?? null,
    acao,
    transacaoId: w.corpo?.transacao?.id ?? null,
  }));
}

// Sim/Não (ou categoria escolhida) a uma pergunta: fecha o evento da pergunta com a resposta.
// Negar uma leitura que usou regra promovida pode colocar a regra em quarentena.
async function resolverPergunta(req, frase, resposta, alteracoes = []) {
  const pendente = await eventoPendente(req.usuario.id, frase);
  if (!pendente) return;
  const config = await carregarConfig();
  await resolverEvento(pendente, resposta, { alteracoes, config });
  req.wesia.vinculo = pendente.id;
  if (resposta !== 'confirmou') await verificarRegrasDoEvento(pendente);
}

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

// Comando "dólar"/"cotação", outras moedas ("cotação do bitcoin", "libra hoje") e
// conversão rápida ("100 dólares", "50 euros em reais"). Sempre com fonte e horário.
const pct = (n) => `${n >= 0 ? '▲' : '▼'} ${Math.abs(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
// Moedas que valem centavos (peso argentino, iene) precisam de mais casas.
const reais = (n) => (Math.abs(n) >= 1 ? brl(n) : `R$ ${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`);
function rodapeFonte(c) {
  const p = partesLocais(new Date(c.cotado_em));
  const fora = c.desatualizada ? ' (fonte fora do ar, última salva)' : '';
  return `Fonte: ${FONTE_NOME}, cotação comercial de ${pad(p.dia)}/${pad(p.mes)} às ${pad(p.hora)}:${pad(p.minuto)}${fora}.`;
}
async function respostaCotacao() {
  const lista = await cotacoes();
  const linhas = lista.map((c) => `${MOEDAS_WESIA[c.moeda].nome}: ${reais(c.venda)} (${pct(c.variacao)} hoje)`);
  return [...linhas, `${rodapeFonte(lista[0])} Calculadora em Câmbio, no menu.`].join('\n');
}
async function respostaMoeda({ moeda }) {
  const c = await cotacaoDe(moeda);
  return `${MOEDAS_WESIA[moeda].nome}: ${reais(c.venda)} (${pct(c.variacao)} hoje)\n${rodapeFonte(c)}`;
}
async function respostaConversao({ valor, moeda }) {
  const c = await cotacaoDe(moeda);
  const qtd = valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 8 });
  return `${MOEDAS_WESIA[moeda].simbolo} ${qtd} = ${reais(valor * c.compra)}\nCotação comercial: ${reais(c.compra)} (${pct(c.variacao)} hoje). Para comprar a moeda: ${reais(valor * c.venda)}.\n${rodapeFonte(c)}`;
}

// Perguntas de previsão: as contas são as mesmas da tela Previsão (services/previsao.js).
async function responderPrevisao(req, pergunta) {
  const { preferencias } = await q(db.from('usuarios').select('preferencias').eq('id', req.usuario.id).single());
  const p = await previsaoDaConta(req.conta.id, { diasLembrete: preferencias?.lembrete_dias ?? 3, usuarioId: req.usuario.id });
  if (pergunta.tipo === 'posso_gastar') return textoPossoGastar(pergunta.valor, p);
  if (pergunta.tipo === 'gasto_diario') return textoPorDia(p);
  if (pergunta.tipo === 'fatura_alta') return textoFaturas(p);
  if (pergunta.tipo === 'meta_ritmo') return textoMetas(p);
  if (pergunta.tipo === 'alertas') return textoAlertas(p);
  return textoFechamento(p);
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
  const robo = await carregarRobo(req.usuario.id); // globais + as que este usuário ensinou
  const { vocab, textos } = robo;
  if (semComandos(req)) return responderLimite(req, res);
  if (req.body?.guiado) return registrarGuiado(req, res);
  // Escolheu uma categoria existente depois de dizer Não a criar uma nova: registra a
  // frase original (com data, cartão, parcelas...) nessa categoria.
  if (req.body?.confirmando && req.body?.categoria_id) {
    const original = v.texto(req.body.confirmando, 'a mensagem original', { max: 200 });
    const categoriaId = v.id(req.body.categoria_id, 'categoria');
    await garantirCategoria(req, categoriaId);
    // A categoria sugerida não existia e a pessoa escolheu outra: correção.
    await resolverPergunta(req, original, 'corrigiu', [{ campo: 'categoria_id', antes: null, depois: categoriaId }]);
    return registrar(req, res, robo, original, { semCorrecao: true, categoriaId });
  }
  const mensagem = v.texto(req.body?.mensagem, 'a mensagem', { max: 200 });

  // Resposta a uma pergunta do robô ("criar a categoria?"): pelo botão (`resposta`)
  // ou digitada (sim/não do vocabulário). Qualquer outra coisa encerra a pergunta
  // e é tratada como mensagem nova; sem `confirmacao` na volta, o app desativa os botões.
  if (req.body?.confirmando) {
    const original = v.texto(req.body.confirmando, 'a mensagem original', { max: 200 });
    const resposta = lerResposta(vocab, req.body, mensagem);
    // Cada Sim/Não vira dado rotulado na fila de aprendizado e fecha o evento da pergunta.
    if (resposta !== null) {
      await registrarDesfecho(original, eventoDaPergunta(req.body), resposta);
      await resolverPergunta(req, original, resposta ? 'confirmou' : 'negou');
    }
    if (req.body.confirmar) {
      // "Entendi saída de R$ 400,00 em Mercado. Confirma?"
      if (resposta !== null && req.body.sugestao_id) return registrarSugestao(req, res, robo, v.id(req.body.sugestao_id, 'sugestão'), resposta);
      if (resposta === true) return registrar(req, res, robo, original, { semCorrecao: true, confirmacao: 'sim' });
      if (resposta === false) return res.json({ resposta: textos.cancelado, confirmacao: 'nao' });
    } else if (req.body.correcao) {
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

  // Consultas: cada resposta gasta um comando no plano grátis. A ordem (previsão antes de
  // tudo: "posso gastar 200 hoje?" não pode virar um gasto de 200) está em detectarComando,
  // a mesma função que a simulação de regressão usa. Cumprimento em volta também vale.
  cicloEmSegundoPlano();
  const responder = async (gerar) => (await gastarComando(req, res)) && res.json({ resposta: await gerar() });
  const pedido = detectarComando(mensagem, vocab, mesAtual());
  if (pedido) {
    req.wesia.frase = mensagem;
    req.wesia.comando = pedido.comando;
    const { comando, dados } = pedido;
    if (comando === 'ajuda') return res.json({ resposta: textos.ajuda });
    if (comando === 'saldo') return responder(() => resumoDoMes(req.conta.id));
    if (comando === 'fatura') return responder(() => resumoFaturas(req.conta.id, textos));
    if (comando === 'metas') return responder(() => resumoMetas(req.conta.id, textos));
    if (comando === 'cotacao') return responder(() => respostaCotacao());
    if (comando === 'moeda') return responder(() => respostaMoeda(dados));
    if (comando === 'conversao') return responder(() => respostaConversao(dados));
    if (comando === 'consulta') return responder(() => responderConsulta(req.conta.id, dados, textos));
    return responder(() => responderPrevisao(req, dados));
  }
  return registrar(req, res, robo, mensagem, {});
});

const categoriasDoUsuario = (req) => buscarTodas(() => db.from('categorias').select('id, nome, tipo').eq('usuario_id', req.usuario.id).order('id'));

// Cartões e metas da conta: o parser reconhece "no nubank", "em 3x" e "guardei 200 viagem".
async function extrasDaConta(req) {
  const [cartoes, metas] = await Promise.all([
    cartoesDaConta(req.conta.id),
    buscarTodas(() => db.from('metas').select('id, nome').eq('conta_id', req.conta.id).order('id')),
  ]);
  return { cartoes, metas };
}

// Gasto muito acima do costume da categoria (fase 7): pede confirmação antes de gravar.
async function foraDoPadrao(req, lido, config, categorias) {
  const p = config.padrao;
  if (lido.tipo !== 'saida' || !lido.categoria_id || lido.valor < p.acima) return null;
  const desde = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const lista = await buscarTodas(() =>
    db.from('transacoes').select('valor')
      .eq('conta_id', req.conta.id).eq('tipo', 'saida').eq('categoria_id', lido.categoria_id)
      .is('recorrencia_id', null).is('compra_id', null).gte('data', desde).order('id'),
  );
  if (lista.length < p.minimo_lancamentos) return null;
  const media = Math.round((lista.reduce((t, x) => t + Number(x.valor), 0) / lista.length) * 100) / 100;
  if (lido.valor <= media * p.vezes || lido.valor < media + p.acima) return null;
  return { media, categoria: categorias.find((c) => c.id === lido.categoria_id)?.nome ?? 'essa categoria' };
}

// Data do último "resetar aprendizados" (o classificador individual ignora o que veio antes).
async function resetadaEm(req) {
  const { preferencias } = await q(db.from('usuarios').select('preferencias').eq('id', req.usuario.id).single());
  return preferencias?.wesia_resetada_em ?? null;
}

async function registrar(req, res, robo, mensagem, { criarCategoria = false, semCorrecao = criarCategoria, confirmacao, aviso, escolherCategoria = false, categoriaId = null } = {}) {
  const { vocab, textos } = robo;
  const [categorias, extras] = await Promise.all([categoriasDoUsuario(req), extrasDaConta(req)]);
  req.wesia.frase = mensagem;
  req.wesia.categorias = categorias;

  // Palavra desconhecida parecida com uma conhecida: pergunta antes ("Você quis dizer...?").
  // `original` volta para o app, que a reenvia junto com o Sim/Não.
  if (!semCorrecao) {
    const sugestao = sugerirCorrecoes(mensagem, categorias, vocab, extras);
    if (sugestao) {
      const troca = sugestao.trocas.find((t) => t.significado) ?? sugestao.trocas[0];
      await registrarNaFila({
        usuarioId: req.usuario.id, frase: mensagem, tipoEvento: 'correcao_ortografica',
        significado: troca?.significado ?? null, palavra: troca?.de ?? null, parcial: { motivo: `quis dizer: ${sugestao.texto}` },
      });
      return res.json({
        resposta: preencher(textos.pergunta_correcao, { frase: sugestao.texto }),
        pergunta: { correcao: true },
        original: mensagem,
        confirmacao,
      });
    }
  }

  const lido = interpretarMensagem(mensagem, categorias, vocab, textos, extras);
  // Palavras do vocabulário usadas, com a origem (global ou ensinada por esta pessoa).
  req.wesia.regras = (lido.regras ?? []).map((r) => {
    const chave = chaveRegra(r.significado, r.palavra);
    return { chave, escopo: robo.escopos?.get(chave) ?? 'global' };
  });
  if (lido.semCartao) return res.json({ resposta: textos.sem_cartao, confirmacao });
  if (lido.cartaoAmbiguo) {
    req.wesia.lido = lido;
    req.wesia.pediuDado = true;
    const nomes = extras.cartoes.map((c) => c.nome);
    const exemplo = `gastei ${String(lido.valor ?? 50).replace('.', ',')} ${lido.descricao ?? 'Mercado'} no ${nomes[0]}`;
    return res.json({ resposta: preencher(textos.cartao_qual, { exemplo, cartoes: nomes.join(', ') }), confirmacao });
  }
  if (lido.erro) {
    const { tipo, valor, descricao } = lido.parcial;
    req.wesia.lido = { ...lido.parcial, confianca: lido.confianca };
    req.wesia.incompleto = true;
    // Fallback por LLM (desligado por padrão): só sugere; o usuário confirma antes de gravar.
    const sugestao = llmLigado() ? await interpretarComLlm(mensagem, categorias) : null;
    await registrarNaFila({
      usuarioId: req.usuario.id, frase: mensagem, tipoEvento: eventoDoErro(lido.parcial),
      parcial: sugestao
        ? { tipo: sugestao.tipo, valor: sugestao.valor, categoria: sugestao.categoria_sugerida, data: sugestao.data, confianca: sugestao.confianca, origem: 'llm' }
        : { tipo, valor, confianca: lido.confianca, origem: 'parser' },
    });
    if (sugestao) return perguntarSugestao(req, res, textos, mensagem, sugestao, categorias, confirmacao);
    // Não entendeu: o app segue com o registro guiado (botões), perguntando só o que falta.
    // Sem tipo nem valor não parece um lançamento, então a descrição não é aproveitada.
    const guia = { tipo, valor, descricao: tipo || valor ? descricao : null };
    return res.json({ resposta: textos.guia_nao_entendi, guia, confirmacao });
  }

  if (categoriaId) {
    lido.categoria_id = categoriaId;
    lido.sinais.categoriaOrigem = 'tag'; // escolhida pela pessoa no botão
  }
  // Fase 2: a categoria que esta pessoa já escolheu para o estabelecimento vence o nome
  // encontrado na frase (regra global), mas não a #tag nem o botão.
  if (lido.sinais.categoriaOrigem !== 'tag') {
    const aprendida = await categoriaAprendida(req.usuario.id, lido.descricao, lido.tipo);
    if (aprendida && categorias.some((c) => c.id === aprendida)) {
      lido.categoria_id = aprendida;
      lido.sinais.categoriaOrigem = 'aprendida';
    }
  }
  if (!lido.categoria_id) {
    lido.categoria_id = await categoriaPorHistorico(req, lido.descricao, lido.tipo);
    if (lido.categoria_id) lido.sinais.categoriaOrigem = 'historico';
  }
  const config = await carregarConfig();
  // Fase 6: sem categoria, o classificador individual (só com as frases desta pessoa) sugere.
  if (!lido.categoria_id) {
    const sugerida = await classificarCategoria(req.usuario.id, mensagem, lido.tipo, { desde: await resetadaEm(req) });
    if (sugerida && categorias.some((c) => c.id === sugerida.categoria_id && (c.tipo === lido.tipo || c.tipo === 'ambos'))) {
      lido.categoria_id = sugerida.categoria_id;
      lido.sinais.categoriaOrigem = 'classificador';
    }
  }

  // Fase 3: confiança explicável (histórico das palavras, o que a pessoa ensinou, origem,
  // classificador e padrão de gasto) e a política de ação.
  // Palavra que a pessoa ensinou é medida pelo uso DELA (erros de outros com a versão
  // global não derrubam a dela).
  const minhas = req.wesia.regras.some((r) => r.escopo === 'usuario');
  const [globais, doUsuario, classificacao, fora] = await Promise.all([
    estatisticasDasRegras(),
    minhas ? estatisticasDoUsuario(req.usuario.id) : new Map(),
    classificarTipo(mensagem),
    foraDoPadrao(req, lido, config, categorias),
  ]);
  const estatisticas = new Map(globais);
  for (const r of req.wesia.regras.filter((x) => x.escopo === 'usuario')) {
    if (doUsuario.has(r.chave)) estatisticas.set(r.chave, doUsuario.get(r.chave));
    else estatisticas.delete(r.chave);
  }
  const avaliacao = avaliarConfianca(lido, { origem: req.wesia.origem, config, estatisticas, escopos: robo.escopos, classificacao, foraDoPadrao: fora });
  lido.confianca = avaliacao.valor;
  req.wesia.lido = lido;
  req.wesia.avaliacao = avaliacao;
  if (classificacao) req.wesia.classificacao = { ...classificacao, concorda: classificacao.tipo === lido.tipo };
  const decisao = decidirAcao(avaliacao, config);
  // Depois do Não a criar a categoria ela não existia; se agora existe, a pergunta era
  // outra (app antigo respondendo uma confirmação): Não = cancelar.
  if (escolherCategoria && lido.categoria_id) return res.json({ resposta: textos.cancelado, confirmacao });

  // Política: alta grava direto (com Desfazer); média confirma com um toque; baixa ou
  // confirmação forçada explica a dúvida; conflito nunca grava. Não pergunta de novo quando
  // a pessoa já respondeu algo nesta frase (Sim, correção, categoria escolhida). O conflito
  // vem antes da pergunta de categoria; as outras confirmações precisam da categoria (sem
  // ela, a pergunta é a de criar a categoria, que já confirma).
  if (precisaConfirmar(lido, { confirmacao, categoriaId, decisao })) {
    const categoria = categorias.find((c) => c.id === lido.categoria_id);
    const lancamento = descreverLancamento(lido, categoria?.nome ?? lido.categoriaSugerida, { categoriaNova: !categoria });
    await registrarNaFila({
      usuarioId: req.usuario.id, frase: mensagem, tipoEvento: 'ambiguidade',
      parcial: { tipo: lido.tipo, valor: lido.valor, categoria: categoria?.nome, data: dataRelativa(lido.diasAtras), confianca: lido.confianca, motivo: lido.ambiguidade ?? decisao.motivo, origem: 'parser' },
    });
    req.wesia.conflito = decisao.acao === 'conflito';
    let resposta;
    if (decisao.motivo === 'fora_do_padrao' && fora) resposta = preencher(textos.fora_do_padrao, { categoria: fora.categoria, media: brl(fora.media), lancamento });
    else if (decisao.acao === 'conflito' || decisao.motivo !== 'confianca_media') resposta = preencher(textos.duvida_conflito, { duvida: explicarDuvida(avaliacao), lancamento });
    else resposta = preencher(textos.confirmar_lancamento, { lancamento });
    return res.json({ resposta, pergunta: { confirmar: true }, original: mensagem });
  }

  // A categoria precisa existir: sem ela, pergunta antes de gravar.
  let categoriaCriada = false;
  if (!lido.categoria_id) {
    if (!escolherCategoria && !criarCategoria) {
      await registrarNaFila({
        usuarioId: req.usuario.id, frase: mensagem, tipoEvento: 'categoria_desconhecida', palavra: lido.categoriaSugerida,
        parcial: { tipo: lido.tipo, valor: lido.valor, categoria: lido.categoriaSugerida, confianca: lido.confianca, origem: 'parser' },
      });
    }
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
  // Aprende só para este usuário; o /admin promove para todos (fila ou promoção).
  const aprendidas = await aprenderPalavras(sugestao.trocas, req.usuario.id);
  let aviso = null;
  if (aprendidas.length) {
    // Log sem a frase (dado pessoal): só as palavras e os significados.
    await registrarLog(req, 'robo.aprender', { entidade: 'robo', detalhes: { palavras: aprendidas.map(({ significado, palavra }) => ({ significado, palavra })) } });
    // Fase 4: cada palavra aprendida vira (ou reforça) um candidato a global.
    await registrarAprendizado(aprendidas);
    aviso = preencher(robo.textos.aprendi, { palavras: aprendidas.map((p) => `"${p.palavra}"`).join(', ') });
  }
  return registrar(req, res, robo, sugestao.texto, { semCorrecao: true, confirmacao: 'sim', aviso });
}

// "saída de R$ 400,00 em Mercado, ontem" (texto da confirmação).
const TIPO_MINUSCULO = { entrada: 'entrada', saida: 'saída', investimento: 'investimento' };
function dataRelativa(diasAtras) {
  if (!diasAtras) return null;
  if (diasAtras === 1) return 'ontem';
  if (diasAtras === 2) return 'anteontem';
  const p = partesLocais(new Date(Date.now() - diasAtras * 86_400_000));
  return `${pad(p.dia)}/${pad(p.mes)}`;
}
function descreverLancamento(lido, categoria, { categoriaNova = false } = {}) {
  let texto = `${TIPO_MINUSCULO[lido.tipo]} de ${brl(lido.valor)}`;
  if (categoria) texto += ` em ${categoria}${categoriaNova ? ' (categoria nova)' : ''}`;
  if (lido.descricao && normalizar(lido.descricao) !== normalizar(categoria ?? '')) texto += ` ("${lido.descricao}")`;
  if (lido.cartao) texto += ` no ${lido.cartao.nome}`;
  if (lido.parcelas > 1) texto += ` em ${lido.parcelas}x`;
  const quando = dataRelativa(lido.diasAtras);
  return quando ? `${texto}, ${quando}` : texto;
}

// Categoria do usuário com o nome sugerido (sem acento/maiúsculas), compatível com o tipo.
const categoriaPeloNome = (categorias, nome, tipo) =>
  categorias.find((c) => (c.tipo === tipo || c.tipo === 'ambos') && normalizar(c.nome) === normalizar(nome)) ?? null;

// Fallback por LLM: guarda a leitura no banco e pergunta. O app devolve só o id no
// Sim/Não, então nada do que o navegador manda vira lançamento sem passar por aqui.
async function perguntarSugestao(req, res, textos, mensagem, sugestao, categorias, confirmacao) {
  const salva = await q(
    db.from('robo_sugestoes_llm').insert({ usuario_id: req.usuario.id, frase: mensagem, interpretacao: sugestao }).select('id').single(),
  );
  const existente = categoriaPeloNome(categorias, sugestao.categoria_sugerida, sugestao.tipo);
  const lancamento = descreverLancamento(sugestao, existente?.nome ?? sugestao.categoria_sugerida, { categoriaNova: !existente });
  return res.json({
    resposta: preencher(textos.confirmar_lancamento, { lancamento }),
    pergunta: { confirmar: true, sugestao_id: salva.id },
    original: mensagem,
    confirmacao,
  });
}

// Sim/Não a uma sugestão do LLM. Cada sugestão vale uma vez, por 30 minutos, e só
// para quem recebeu.
const VALIDADE_SUGESTAO_MS = 30 * 60_000;
async function registrarSugestao(req, res, { textos }, id, sim) {
  const usada = await q(
    db.from('robo_sugestoes_llm')
      .update({ usado_em: new Date().toISOString() })
      .eq('id', id)
      .eq('usuario_id', req.usuario.id)
      .is('usado_em', null)
      .gte('criado_em', new Date(Date.now() - VALIDADE_SUGESTAO_MS).toISOString())
      .select('interpretacao')
      .maybeSingle(),
  );
  if (!usada) return res.json({ resposta: 'Essa sugestão expirou. Mande a mensagem de novo.' });
  if (!sim) return res.json({ resposta: textos.cancelado, confirmacao: 'nao' });

  const s = usada.interpretacao;
  const categorias = await categoriasDoUsuario(req);
  let categoriaId = categoriaPeloNome(categorias, s.categoria_sugerida, s.tipo)?.id ?? (await categoriaPorHistorico(req, s.descricao, s.tipo));
  let categoriaCriada = false;
  if (!categoriaId) ({ id: categoriaId, criada: categoriaCriada } = await categoriaDoChat(req, s.categoria_sugerida, s.tipo, categorias));
  const lido = {
    tipo: s.tipo, valor: s.valor, descricao: s.descricao, categoria_id: categoriaId,
    recorrencia: 'unica', status: 'pago', diasAtras: s.diasAtras ?? 0,
  };
  await gravar(req, res, lido, { categoriaCriada, confirmacao: 'sim' });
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
    const categorias = await categoriasDoUsuario(req);
    const r = await categoriaDoChat(req, nome, tipo, categorias);
    categoria = { id: r.id, nome: categorias.find((c) => c.id === r.id)?.nome ?? nome };
    categoriaCriada = r.criada;
  }
  const descricao = typeof g.descricao === 'string' && g.descricao.trim() ? v.texto(g.descricao, 'a descrição') : categoria.nome;
  const lido = { tipo, valor, descricao, categoria_id: categoria.id, recorrencia: 'unica', status: 'pago', diasAtras: 0 };
  req.wesia.lido = lido;
  req.wesia.categorias = [categoria];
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