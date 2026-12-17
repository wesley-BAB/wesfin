import { useEffect, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../contexto/AppContexto';
import { api } from '../lib/api';
import { TIPOS, hora } from '../lib/formato';
import { useCores } from '../lib/tema';
import { useDitado } from '../lib/voz';
import { celebrar } from '../lib/celebrar';
import { HostCelebracao } from './Celebracao';
import { AvatarWesia, NOME_WESIA } from './Wesia';
import { Icone } from './ui';

// Usado só se a API não responder; o texto oficial vem do banco (robo_respostas).
const INICIO_PADRAO = {
  boas_vindas: 'Olá! Eu sou a WESIA.\nEscreva o lançamento como uma mensagem, ex.: "Saida Futebol 50", ou use os botões.',
  sugestoes: ['Saida Futebol 50', 'Entrada Salário 3500', 'saldo'],
  guia: {
    nao_entendi: 'Não consegui entender tudo. Vamos por partes?',
    tipo: 'O que você quer registrar?',
    valor: 'Qual o valor? Digite só o número, ex.: 50 ou 32,90',
    valor_invalido: 'Não entendi o valor. Digite só o número, ex.: 50 ou 32,90',
    categoria: 'Em qual categoria? Toque em uma ou digite o nome de uma nova.',
    cancelado: 'Lançamento cancelado.',
    fim: 'Quer fazer outro lançamento?',
  },
};

// Quantas categorias aparecem como botão; as outras ficam no seletor do "+".
const MAIS_USADAS = 5;

// Depois de cada registro.
const FIM_OPCOES = [
  { valor: 'novo', rotulo: 'Novo lançamento', icone: 'plus', cor: 'marcaTexto' },
  { valor: 'encerrar', rotulo: 'Encerrar', icone: 'check', cor: 'tinta2' },
];

// Opções do registro guiado (o valor é o tipo gravado no banco).
const TIPOS_GUIA = [
  { valor: 'saida', rotulo: 'Gasto', icone: TIPOS.saida.icone, cor: TIPOS.saida.cor },
  { valor: 'entrada', rotulo: 'Entrada', icone: TIPOS.entrada.icone, cor: TIPOS.entrada.cor },
  { valor: 'investimento', rotulo: 'Investimento', icone: TIPOS.investimento.icone, cor: TIPOS.investimento.cor },
];
const PALAVRAS_TIPO = { gasto: 'saida', saida: 'saida', despesa: 'saida', entrada: 'entrada', receita: 'entrada', investimento: 'investimento' };
const PALAVRAS_CANCELAR = ['cancelar', 'cancela', 'nao', 'sair'];

const normalizar = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[.!]+$/, '');

// "50", "32,90", "R$ 1.200,50", "50 reais" -> número; senão null.
function lerValor(texto) {
  let s = normalizar(texto).replace(/^r\$\s*/, '').replace(/\s*(reais|real)$/, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  else if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

// Celular (ou tablet): o teclado só abre quando a pessoa precisa digitar.
const TOQUE = Platform.OS !== 'web' || (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches));

// No navegador do celular o teclado não encolhe a página (iOS): acompanha a área
// realmente visível para o campo e a última mensagem não ficarem escondidos.
function useAreaVisivel() {
  const [area, setArea] = useState(null);
  useEffect(() => {
    const vv = Platform.OS === 'web' && typeof window !== 'undefined' ? window.visualViewport : null;
    if (!vv) return undefined;
    const medir = () => setArea({ altura: vv.height, topo: vv.offsetTop });
    medir();
    vv.addEventListener('resize', medir);
    vv.addEventListener('scroll', medir);
    return () => {
      vv.removeEventListener('resize', medir);
      vv.removeEventListener('scroll', medir);
    };
  }, []);
  return area;
}

let proximoId = 1;
const mensagem = (texto, autor, extra = {}) => ({ id: proximoId++, texto, autor, hora: new Date(), ...extra });

// Lançamento rápido em formato de conversa (estilo mensageiro).
export function Chat() {
  const { chatAberto, setChatAberto, conta, categorias, atualizarDados, carregarCategorias, plano, setUso } = useApp();
  // Plano grátis: comandos da WESIA que restam no mês (null = Plus, sem limite).
  const restam = plano && !plano.plus && plano.uso ? Math.max(0, plano.uso.limite - plano.uso.usados) : null;
  const assinar = () => {
    setChatAberto(false);
    router.push('/assinatura');
  };
  const [mensagens, setMensagens] = useState([]);
  const [inicio, setInicio] = useState(INICIO_PADRAO);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [usos, setUsos] = useState({}); // categoria_id -> vezes usada (mais usadas primeiro)
  const [seletor, setSeletor] = useState(null); // mensagem cujo "+" abriu a lista de categorias
  const rolagem = useRef(null);
  const campo = useRef(null);
  const porTeclado = useRef(false); // a última resposta foi digitada (o teclado já está aberto)
  const insets = useSafeAreaInsets();
  const cores = useCores();
  const { width } = useWindowDimensions();
  const area = useAreaVisivel();
  const telaPequena = width < 640;

  // Cursor no campo quando é a vez de digitar. No celular só se for preciso (valor)
  // ou se a pessoa já estava digitando, para o teclado não cobrir a conversa.
  const focar = (precisa = false) => {
    if (!TOQUE || precisa || porTeclado.current) setTimeout(() => campo.current?.focus(), 60);
  };

  // Boas-vindas e lembretes vêm da API a cada conversa nova (o que vence muda).
  const recomecar = () =>
    api('/chat/inicio')
      .catch(() => INICIO_PADRAO)
      .then((r) => {
        if (r.uso) setUso(r.uso);
        const textos = { ...INICIO_PADRAO, ...r, guia: { ...INICIO_PADRAO.guia, ...r.guia } };
        setInicio(textos);
        setMensagens(conversaInicial(textos));
      });

  useEffect(() => {
    if (conta) recomecar();
  }, [conta?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Já abre com as opções do registro guiado.
  // Com contas ou faturas vencendo, a WESIA avisa logo depois das boas-vindas.
  const conversaInicial = (textos = inicio) => [
    mensagem(textos.boas_vindas, 'bot'),
    ...(textos.lembrete ? [mensagem(textos.lembrete, 'bot')] : []),
    mensagem(textos.guia.tipo, 'bot', { guia: { etapa: 'tipo', dados: {} } }),
  ];

  // Falar o lançamento: o texto aparece no campo enquanto fala e é enviado ao terminar.
  const voz = useDitado({
    aoParcial: setTexto,
    aoTerminar: (falado) => (falado ? enviar(falado, { voz: true }) : setTexto('')),
    aoErro: (erro) => setMensagens((m) => [...m, mensagem(erro, 'bot', { erro: true })]),
  });

  useEffect(() => {
    if (chatAberto) {
      porTeclado.current = false;
      focar();
      api('/chat/categorias-usadas').then(setUsos).catch(() => {});
    } else {
      voz.cancelar();
      setSeletor(null);
    }
  }, [chatAberto]); // eslint-disable-line react-hooks/exhaustive-deps

  // Pergunta do robô ainda sem resposta (sim/não ou etapa do guia). Só a última vale.
  const pendente = [...mensagens].reverse().find((m) => (m.pergunta || m.guia) && !m.resposta);
  const etapa = pendente?.guia?.etapa;

  const marcar = (id, resposta) => setMensagens((lista) => lista.map((x) => (x.id === id ? { ...x, resposta } : x)));
  const dizer = (textoBot, extra) => setMensagens((m) => [...m, mensagem(textoBot, 'bot', extra)]);

  // Próxima pergunta do guia: tipo -> valor -> categoria.
  function perguntar(dados) {
    const proxima = !dados.tipo ? 'tipo' : !dados.valor ? 'valor' : 'categoria';
    dizer(inicio.guia[proxima], { guia: { etapa: proxima, dados } });
    if (proxima === 'valor') focar(true);
  }

  function avancar(guia, resposta) {
    const dados = { ...guia.dados };
    if (guia.etapa === 'tipo') dados.tipo = resposta;
    else if (guia.etapa === 'valor') dados.valor = resposta;
    // Categoria escolhida depois do Não: registra a frase original nessa categoria.
    else if (dados.original) return conversar({ mensagem: resposta.rotulo ?? 'categoria', confirmando: dados.original, categoria_id: resposta.categoria_id });
    else return conversar({ guiado: { ...dados, ...resposta } });
    perguntar(dados);
    return undefined;
  }

  async function conversar(corpo, pergunta) {
    setEnviando(true);
    try {
      const r = await api('/chat', { metodo: 'POST', corpo });
      if (r.uso) setUso(r.uso);
      // Respondeu a pergunta com sim/não aceito? Senão ela fica encerrada e os botões somem de ação.
      if (pergunta) marcar(pergunta.id, r.confirmacao ?? 'encerrada');
      const extra = r.pergunta
        ? { pergunta: r.pergunta, original: r.original ?? corpo.mensagem }
        : r.escolher // disse Não a criar: botões com as categorias existentes
          ? { guia: { etapa: 'categoria', dados: { tipo: r.escolher.tipo, original: r.escolher.original } } }
          : {};
      dizer(r.resposta, { erro: r.erro, transacao: r.transacao, limite: r.limite, ...extra });
      if (r.guia) perguntar(r.guia); // não entendeu: segue perguntando só o que falta
      if (r.transacao) {
        celebrar(r.transacao.tipo);
        const usada = r.transacao.categoria_id;
        if (usada) setUsos((u) => ({ ...u, [usada]: (u[usada] ?? 0) + 1 }));
        atualizarDados();
        if (r.categoriaCriada) carregarCategorias();
        dizer(inicio.guia.fim, { guia: { etapa: 'fim', dados: {} } });
      }
    } catch (e) {
      if (pergunta) marcar(pergunta.id, null); // falhou: a pergunta continua valendo
      dizer(e.message, { erro: true });
    } finally {
      setEnviando(false);
      focar();
    }
  }

  // Resposta digitada a uma etapa do guia. Devolve false se não for resposta (vira mensagem nova).
  function responderGuia(m, msg) {
    const { etapa: qual, dados } = m.guia;
    if (qual === 'fim') return false; // escreveu em vez de tocar: segue como mensagem nova
    const n = normalizar(msg);
    if (PALAVRAS_CANCELAR.includes(n)) {
      marcar(m.id, 'cancelada');
      dizer(inicio.guia.cancelado);
      return true;
    }
    if (qual === 'tipo' && PALAVRAS_TIPO[n]) {
      marcar(m.id, PALAVRAS_TIPO[n]);
      avancar(m.guia, PALAVRAS_TIPO[n]);
      return true;
    }
    if (qual === 'valor') {
      const valor = lerValor(msg);
      if (valor) {
        marcar(m.id, 'respondida');
        avancar(m.guia, valor);
        return true;
      }
      if (!/[a-z]/.test(n)) {
        marcar(m.id, 'encerrada');
        dizer(inicio.guia.valor_invalido, { guia: m.guia });
        focar(true);
        return true;
      }
    }
    if (qual === 'categoria') {
      const existente = categorias.find((c) => (c.tipo === dados.tipo || c.tipo === 'ambos') && normalizar(c.nome) === n);
      // Depois do Não só valem as categorias existentes; outro texto vira mensagem nova.
      if (dados.original && !existente) return false;
      marcar(m.id, existente?.id ?? 'respondida');
      avancar(m.guia, existente ? { categoria_id: existente.id } : { categoria_nome: msg });
      return true;
    }
    return false;
  }

  // Texto digitado (ou falado): responde a pergunta pendente ou vai como mensagem nova.
  async function enviar(conteudo = texto, extra = {}) {
    const msg = conteudo.trim();
    if (!msg || enviando) return;
    porTeclado.current = !extra.voz;
    setTexto('');
    setMensagens((m) => [...m, mensagem(msg, 'eu', extra)]);
    if (pendente?.pergunta) {
      marcar(pendente.id, 'respondendo');
      await conversar({ mensagem: msg, ...sobreAPergunta(pendente) }, pendente);
      return;
    }
    if (pendente?.guia) {
      if (responderGuia(pendente, msg)) return;
      marcar(pendente.id, 'encerrada');
    }
    // `voz`: a WESIA mede a confiança do ditado separado do digitado.
    await conversar(extra.voz ? { mensagem: msg, voz: true } : { mensagem: msg });
  }

  // Botões Sim / Não
  async function responder(m, sim) {
    if (m.resposta || enviando) return;
    porTeclado.current = false;
    marcar(m.id, 'respondendo');
    setMensagens((lista) => [...lista, mensagem(sim ? 'Sim' : 'Não', 'eu')]);
    await conversar({ mensagem: sim ? 'Sim' : 'Não', resposta: sim, ...sobreAPergunta(m) }, m);
  }

  // Qual pergunta está sendo respondida: correção ("Você quis dizer?"), confirmação do
  // lançamento ("Entendi ... Confirma?", com o id da sugestão do LLM) ou criar categoria.
  const sobreAPergunta = (m) => ({
    confirmando: m.original,
    correcao: Boolean(m.pergunta.correcao),
    confirmar: Boolean(m.pergunta.confirmar),
    sugestao_id: m.pergunta.sugestao_id,
  });

  // Botões do guia (tipo, categoria ou, depois de registrar, novo/encerrar)
  function escolher(m, opcao) {
    if (m.resposta || enviando) return;
    porTeclado.current = false;
    if (m.guia.etapa === 'fim') {
      if (opcao.valor === 'encerrar') {
        // Fecha o chat; na próxima vez começa do zero.
        setChatAberto(false);
        recomecar();
        return;
      }
      marcar(m.id, 'novo');
      setMensagens((lista) => [...lista, mensagem(opcao.rotulo, 'eu')]);
      perguntar({});
      return;
    }
    marcar(m.id, opcao.valor);
    setMensagens((lista) => [...lista, mensagem(opcao.rotulo, 'eu')]);
    avancar(m.guia, m.guia.etapa === 'categoria' ? { categoria_id: opcao.valor, rotulo: opcao.rotulo } : opcao.valor);
  }

  function cancelarGuia(m) {
    if (m.resposta || enviando) return;
    marcar(m.id, 'cancelada');
    dizer(inicio.guia.cancelado);
  }

  // Botões de cada etapa. Categoria: as 5 mais usadas; as demais vão para `mais` (botão "+").
  const opcoesDoGuia = (m) => {
    if (m.guia.etapa === 'fim') return { opcoes: FIM_OPCOES, mais: [] };
    if (m.guia.etapa === 'tipo') return { opcoes: TIPOS_GUIA, mais: [] };
    if (m.guia.etapa === 'valor') return { opcoes: [], mais: [] };
    const todas = categorias
      .filter((c) => c.tipo === m.guia.dados.tipo || c.tipo === 'ambos')
      .sort((a, b) => (usos[b.id] ?? 0) - (usos[a.id] ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR'))
      .map((c) => ({ valor: c.id, rotulo: c.nome, cor: c.cor }));
    return { opcoes: todas.slice(0, MAIS_USADAS), mais: todas.slice(MAIS_USADAS) };
  };

  async function desfazer(id, transacaoId) {
    try {
      // ?desfazer=1: a WESIA conta como provável erro de leitura (não como arrumação).
      await api(`/transacoes/${transacaoId}?desfazer=1`, { metodo: 'DELETE' });
      setMensagens((m) => m.map((x) => (x.id === id ? { ...x, desfeito: true } : x)));
      atualizarDados();
    } catch (e) {
      dizer(e.message, { erro: true });
    }
    focar();
  }

  const placeholder = voz.ouvindo
    ? 'Fale agora… ex.: gasto Monster 50'
    : pendente?.pergunta
      ? 'Responda Sim ou Não'
      : etapa === 'valor'
        ? 'Digite o valor, ex.: 50'
        : etapa === 'categoria'
          ? 'Ou digite uma categoria nova'
          : 'Ex.: Saida Futebol 50';

  // Celular no navegador: ocupa só a área visível (acima do teclado).
  const estiloArea = telaPequena && area ? { position: 'absolute', left: 0, right: 0, top: area.topo, height: area.altura } : null;
  useEffect(() => {
    rolagem.current?.scrollToEnd({ animated: false });
  }, [area?.altura]);

  return (
    <Modal visible={chatAberto} transparent animationType="slide" onRequestClose={() => setChatAberto(false)}>
      <View className="flex-1 items-end justify-end bg-black/30 sm:items-center sm:justify-center sm:p-6">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          className="h-full w-full overflow-hidden bg-zap-fundo sm:h-[88%] sm:max-h-[860px] sm:w-[92%] sm:max-w-[920px] sm:rounded-3xl sm:shadow-2xl"
          style={estiloArea}
        >
          <View className="flex-row items-center gap-3 bg-zap-escuro px-4 pb-3" style={{ paddingTop: Math.max(insets.top, 12) }}>
            <AvatarWesia tamanho={40} />
            <View className="flex-1">
              <Text className="text-base font-bold tracking-wide text-white">{NOME_WESIA}</Text>
              {enviando ? (
                <Text className="text-xs italic text-white/90">digitando…</Text>
              ) : (
                <Text className="text-xs text-white/90">
                  online · {conta?.nome}{restam !== null ? ` · ${restam} de ${plano.uso.limite} comandos` : ''}
                </Text>
              )}
            </View>
            <Pressable onPress={() => setChatAberto(false)} className="h-9 w-9 items-center justify-center rounded-full active:bg-white/20">
              <Icone nome="x" cor="#ffffff" />
            </Pressable>
          </View>

          <ScrollView
            ref={rolagem}
            className="flex-1"
            contentContainerClassName="gap-1.5 px-3 py-4 sm:px-8 sm:py-6"
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => rolagem.current?.scrollToEnd({ animated: true })}
          >
            {mensagens.map((m) => (
              <View
                key={m.id}
                className={`max-w-[85%] rounded-2xl sm:max-w-[70%] px-3 pb-1.5 pt-2 shadow-sm ${m.autor === 'eu' ? 'self-end rounded-tr-sm bg-zap-bolha' : 'self-start rounded-tl-sm bg-cartao'} ${m.erro ? 'border-l-4 border-saida' : ''}`}
              >
                <Text className="text-[15px] leading-5 text-tinta">{m.texto}</Text>
                {m.transacao ? (
                  <Pressable disabled={m.desfeito} onPress={() => desfazer(m.id, m.transacao.id)} className="pt-1">
                    <Text className={`text-sm font-bold ${m.desfeito ? 'text-tinta-mudo' : 'text-marca-texto'}`}>{m.desfeito ? 'Desfeito' : 'Desfazer'}</Text>
                  </Pressable>
                ) : null}
                {m.limite ? (
                  <Pressable onPress={assinar} className="mt-2 flex-row items-center justify-center gap-2 self-start rounded-full bg-zap-escuro px-4 py-2 active:opacity-80">
                    <Icone nome="zap" tamanho={14} cor="#ffffff" />
                    <Text className="text-sm font-semibold text-white">Assinar o WESIA Plus</Text>
                  </Pressable>
                ) : null}
                {m.pergunta ? <BotoesPergunta m={m} aoResponder={responder} /> : null}
                {m.guia ? <OpcoesGuia m={m} {...opcoesDoGuia(m)} aoEscolher={escolher} aoMais={setSeletor} aoCancelar={cancelarGuia} /> : null}
                <View className="mt-0.5 flex-row items-center gap-1 self-end">
                  {m.voz ? <Icone nome="mic" tamanho={10} cor="mudo" /> : null}
                  <Text className="text-[10px] text-tinta-mudo">{hora(m.hora)}</Text>
                </View>
              </View>
            ))}
            {enviando ? <Digitando /> : null}
            {/* Exemplos para digitar: só no computador, para não ocupar a tela do celular */}
            {mensagens.length === 2 && !TOQUE && !telaPequena ? (
              <View className="mt-2 flex-row flex-wrap gap-1.5">
                {inicio.sugestoes.map((s) => (
                  <Pressable key={s} onPress={() => { setTexto(s); focar(); }} className="rounded-full border border-borda bg-cartao px-3 py-1.5">
                    <Text className="text-xs text-tinta-2">{s}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </ScrollView>

          {voz.ouvindo ? <Ouvindo aoCancelar={voz.cancelar} /> : null}
          {restam !== null && restam <= 5 ? (
            <Pressable onPress={assinar} className="mx-2 mt-2 flex-row items-center gap-2 rounded-2xl bg-cartao px-3 py-2 active:opacity-80 sm:mx-6">
              <Icone nome="zap" tamanho={14} cor="#2e9d4f" />
              <Text className="flex-1 text-xs text-tinta-2">
                {restam === 0 ? 'Seus comandos grátis deste mês acabaram.' : `Restam ${restam} comando${restam === 1 ? '' : 's'} grátis este mês.`}
              </Text>
              <Text className="text-xs font-bold text-zap-escuro">Assinar Plus</Text>
            </Pressable>
          ) : null}
          <View className="flex-row items-center gap-2 px-2 pt-2 sm:px-6" style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
            <TextInput
              ref={campo}
              value={texto}
              onChangeText={setTexto}
              onSubmitEditing={() => enviar()}
              blurOnSubmit={false}
              editable={!voz.ouvindo}
              placeholder={placeholder}
              placeholderTextColor={cores.mudo}
              inputMode={etapa === 'valor' ? 'decimal' : 'text'}
              returnKeyType="send"
              maxLength={200}
              className="flex-1 rounded-full bg-cartao px-4 py-3 text-[15px] text-tinta"
            />
            {voz.ouvindo ? (
              <Pressable
                onPress={voz.parar}
                accessibilityLabel="Parar e enviar"
                className="h-12 w-12 items-center justify-center rounded-full bg-saida active:opacity-80"
              >
                <Icone nome="square" cor="#ffffff" />
              </Pressable>
            ) : voz.disponivel && !texto.trim() ? (
              <Pressable
                onPress={voz.ouvir}
                disabled={enviando}
                accessibilityLabel={`Falar com ${NOME_WESIA}`}
                className={`h-12 w-12 items-center justify-center rounded-full bg-zap-escuro active:opacity-80 ${enviando ? 'opacity-50' : ''}`}
              >
                <Icone nome="mic" cor="#ffffff" />
              </Pressable>
            ) : (
              <Pressable
                onPress={() => enviar()}
                disabled={enviando}
                accessibilityLabel="Enviar"
                className={`h-12 w-12 items-center justify-center rounded-full bg-zap-escuro active:opacity-80 ${enviando ? 'opacity-50' : ''}`}
              >
                <Icone nome="send" cor="#ffffff" />
              </Pressable>
            )}
          </View>
          {seletor ? (
            <SeletorCategoria
              opcoes={opcoesDoGuia(seletor).mais}
              aoFechar={() => setSeletor(null)}
              aoEscolher={(o) => {
                setSeletor(null);
                escolher(seletor, o);
              }}
            />
          ) : null}
        </KeyboardAvoidingView>
        <HostCelebracao />
      </View>
    </Modal>
  );
}

// Sim / Não da pergunta do robô. Depois de qualquer resposta (aceita ou não) ficam inativos.
function BotoesPergunta({ m, aoResponder }) {
  const ativo = !m.resposta;
  const escolhido = (qual) => m.resposta === qual;
  return (
    <View className="gap-1 pb-1 pt-2.5">
      <View className="flex-row gap-2">
        <Pressable
          disabled={!ativo}
          onPress={() => aoResponder(m, true)}
          className={`min-w-[84px] items-center rounded-full px-4 py-2 ${ativo || escolhido('sim') ? 'bg-marca active:bg-marca-escuro' : 'bg-tinta/5'} ${ativo ? '' : 'opacity-50'}`}
        >
          <Text className={`text-sm font-bold ${ativo || escolhido('sim') ? 'text-white' : 'text-tinta-mudo'}`}>Sim</Text>
        </Pressable>
        <Pressable
          disabled={!ativo}
          onPress={() => aoResponder(m, false)}
          className={`min-w-[84px] items-center rounded-full border px-4 py-2 ${escolhido('nao') ? 'border-saida bg-saida-fundo' : 'border-borda bg-cartao active:bg-fundo'} ${ativo ? '' : 'opacity-50'}`}
        >
          <Text className={`text-sm font-bold ${escolhido('nao') ? 'text-saida-texto' : ativo ? 'text-tinta' : 'text-tinta-mudo'}`}>Não</Text>
        </Pressable>
      </View>
      {m.resposta === 'encerrada' ? <Text className="text-[11px] text-tinta-mudo">Pergunta encerrada</Text> : null}
    </View>
  );
}

// Botões do registro guiado (tipo ou categoria). Depois de respondido ficam inativos,
// com a opção escolhida destacada.
function OpcoesGuia({ m, opcoes, mais = [], aoEscolher, aoMais, aoCancelar }) {
  const ativo = !m.resposta;
  const temDados = Object.values(m.guia.dados).some(Boolean);
  // Escolhida no seletor do "+": aparece destacada no lugar dele.
  const escolhidaNoMais = mais.find((o) => o.valor === m.resposta);
  const botaoMais = mais.length ? (
    <Pressable
      key="mais"
      disabled={!ativo}
      onPress={() => aoMais(m)}
      accessibilityLabel={`Mais ${mais.length} categorias`}
      className={`flex-row items-center gap-1.5 rounded-full border px-3.5 py-2 ${escolhidaNoMais ? 'border-marca bg-marca' : 'border-dashed border-borda bg-cartao active:bg-fundo'} ${ativo || escolhidaNoMais ? '' : 'opacity-50'}`}
    >
      <Icone nome={escolhidaNoMais ? 'check' : 'plus'} tamanho={15} cor={escolhidaNoMais ? '#ffffff' : 'marcaTexto'} />
      <Text className={`text-sm font-semibold ${escolhidaNoMais ? 'text-white' : 'text-tinta'}`}>
        {escolhidaNoMais ? escolhidaNoMais.rotulo : `${mais.length}`}
      </Text>
    </Pressable>
  ) : null;
  return (
    <View className="gap-1.5 pb-1 pt-2.5">
      {opcoes.length ? (
        <View className="flex-row flex-wrap gap-2">
          {opcoes.map((o) => {
            const escolhido = m.resposta === o.valor;
            return (
              <Pressable
                key={o.valor}
                disabled={!ativo}
                onPress={() => aoEscolher(m, o)}
                className={`flex-row items-center gap-1.5 rounded-full border px-3.5 py-2 ${escolhido ? 'border-marca bg-marca' : 'border-borda bg-cartao active:bg-fundo'} ${ativo || escolhido ? '' : 'opacity-50'}`}
              >
                {o.icone ? (
                  <Icone nome={o.icone} tamanho={15} cor={escolhido ? '#ffffff' : o.cor} />
                ) : (
                  <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: o.cor ?? '#898781' }} />
                )}
                <Text className={`text-sm font-semibold ${escolhido ? 'text-white' : 'text-tinta'}`}>{o.rotulo}</Text>
              </Pressable>
            );
          })}
          {botaoMais}
        </View>
      ) : null}
      {ativo && m.guia.etapa !== 'fim' && (temDados || m.guia.etapa !== 'tipo') ? (
        <Pressable onPress={() => aoCancelar(m)} accessibilityLabel="Cancelar lançamento" className="flex-row items-center gap-1 self-start rounded-full border border-borda bg-cartao px-3 py-1.5 active:bg-saida-fundo">
          <Icone nome="x" tamanho={13} cor="saida" />
          <Text className="text-xs font-semibold text-saida-texto">Cancelar</Text>
        </Pressable>
      ) : null}
      {m.resposta === 'encerrada' && opcoes.length ? <Text className="text-[11px] text-tinta-mudo">Pergunta encerrada</Text> : null}
    </View>
  );
}

// Lista das demais categorias (botão "+"), por cima da conversa. Fica dentro do
// chat em vez de abrir outro Modal (no celular um Modal não abre sobre outro).
function SeletorCategoria({ opcoes, aoEscolher, aoFechar }) {
  const cores = useCores();
  const [busca, setBusca] = useState('');
  const termo = normalizar(busca);
  const filtradas = termo ? opcoes.filter((o) => normalizar(o.rotulo).includes(termo)) : opcoes;

  return (
    <View className="absolute inset-0 z-40 justify-end">
      <Pressable className="absolute inset-0 bg-black/40" onPress={aoFechar} accessibilityLabel="Fechar lista de categorias" />
      <View className="max-h-[75%] rounded-t-3xl bg-cartao pb-4 pt-3 shadow-2xl">
        <View className="mb-1 h-1 w-10 self-center rounded-full bg-tinta/15" />
        <View className="flex-row items-center justify-between px-5 py-2">
          <Text className="text-base font-bold text-tinta">Outras categorias</Text>
          <Pressable onPress={aoFechar} accessibilityLabel="Fechar" className="h-9 w-9 items-center justify-center rounded-full active:bg-fundo">
            <Icone nome="x" />
          </Pressable>
        </View>
        {opcoes.length > 8 ? (
          <TextInput
            value={busca}
            onChangeText={setBusca}
            placeholder="Buscar categoria"
            placeholderTextColor={cores.mudo}
            className="mx-5 mb-2 rounded-full border border-borda bg-fundo px-4 py-2.5 text-sm text-tinta"
          />
        ) : null}
        <ScrollView className="px-3" keyboardShouldPersistTaps="handled">
          {filtradas.map((o) => (
            <Pressable key={o.valor} onPress={() => aoEscolher(o)} className="flex-row items-center gap-3 rounded-xl px-3 py-3.5 active:bg-fundo">
              <View className="h-3 w-3 rounded-full" style={{ backgroundColor: o.cor ?? '#898781' }} />
              <Text className="flex-1 text-[15px] text-tinta">{o.rotulo}</Text>
              <Icone nome="chevron-right" tamanho={16} cor="mudo" />
            </Pressable>
          ))}
          {filtradas.length ? null : <Text className="px-3 py-4 text-sm text-tinta-mudo">Nenhuma categoria encontrada.</Text>}
        </ScrollView>
      </View>
    </View>
  );
}

// Faixa acima do campo enquanto o microfone está aberto.
function Ouvindo({ aoCancelar }) {
  const cores = useCores();
  const pulso = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const nativo = Platform.OS !== 'web';
    const laco = Animated.loop(Animated.sequence([
      Animated.timing(pulso, { toValue: 0.25, duration: 500, useNativeDriver: nativo }),
      Animated.timing(pulso, { toValue: 1, duration: 500, useNativeDriver: nativo }),
    ]));
    laco.start();
    return () => laco.stop();
  }, [pulso]);

  return (
    <View className="mx-2 mt-2 flex-row items-center gap-2.5 rounded-2xl bg-cartao px-4 py-2.5 shadow-sm">
      <Animated.View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: cores.saida, opacity: pulso }} />
      <Text className="flex-1 text-sm text-tinta-2">Ouvindo… fale o lançamento e toque em ■ para enviar</Text>
      <Pressable onPress={aoCancelar} className="rounded-full px-2 py-1 active:bg-fundo">
        <Text className="text-sm font-semibold text-tinta-mudo">Cancelar</Text>
      </Pressable>
    </View>
  );
}

// Três pontinhos pulsando enquanto o robô responde.
function Digitando() {
  const cores = useCores();
  const valores = useRef([0, 1, 2].map(() => new Animated.Value(0.3))).current;

  useEffect(() => {
    const nativo = Platform.OS !== 'web';
    const pulso = (v) => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: nativo }),
      Animated.timing(v, { toValue: 0.3, duration: 300, easing: Easing.in(Easing.quad), useNativeDriver: nativo }),
    ]);
    const laco = Animated.loop(Animated.stagger(150, valores.map(pulso)));
    laco.start();
    return () => laco.stop();
  }, [valores]);

  return (
    <View className="self-start flex-row items-center gap-2.5 rounded-2xl rounded-tl-sm bg-cartao px-4 py-3 shadow-sm" accessibilityLabel={`${NOME_WESIA} digitando`}>
      <Text className="text-xs font-semibold text-tinta-2">{NOME_WESIA} digitando</Text>
      <View className="flex-row items-center gap-1 pt-1">
        {valores.map((v, i) => (
          <Animated.View
            key={i}
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: cores.mudo,
              opacity: v,
              transform: [{ translateY: v.interpolate({ inputRange: [0.3, 1], outputRange: [0, -3] }) }],
            }}
          />
        ))}
      </View>
    </View>
  );
}
