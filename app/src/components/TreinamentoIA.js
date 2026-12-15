import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { apiAdmin } from '../lib/api';
import { confirmar } from '../lib/confirmar';
import { dataHora } from '../lib/formato';
import { useCores } from '../lib/tema';
import { Botao, BotaoMini, Campo, Cartao, Folha, Opcoes, Segmentado, Vazio } from './ui';
import { IconeWesia } from './Wesia';

// Treinamento da WESIA no /admin: o que cada palavra significa e os textos que ela responde.
export function TreinamentoIA({ avisar }) {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(null);
  const [aba, setAba] = useState('palavras');
  const [resumo, setResumo] = useState(null);

  const carregar = useCallback(async () => {
    try {
      setDados(await apiAdmin('/robo'));
      setErro(null);
    } catch (e) {
      setErro(e.message);
    }
  }, []);
  // Totais da fila de aprendizado (o número de pendentes fica em destaque na aba).
  const carregarResumo = useCallback(async () => {
    try {
      setResumo(await apiAdmin('/robo/fila/resumo'));
    } catch {
      setResumo(null);
    }
  }, []);
  useEffect(() => { carregar(); carregarResumo(); }, [carregar, carregarResumo]);
  const pendentes = resumo?.por_status?.pendente ?? 0;
  const { width: largura } = useWindowDimensions();

  return (
    <View className="gap-5">
      <View className="flex-row flex-wrap items-center gap-3">
        <View className="h-12 w-12 items-center justify-center rounded-2xl bg-[#0f1f15]">
          <IconeWesia tamanho={28} cor="#6cc24a" />
        </View>
        <View className="min-w-[220px] flex-1">
          <Text className="text-2xl font-bold tracking-tight text-tinta">Treinamento da IA</Text>
          <Text className="text-sm text-tinta-2">O que a WESIA entende e responde. As mudanças valem na próxima mensagem.</Text>
        </View>
      </View>

      <Segmentado
        className="w-full max-w-[560px]"
        valor={aba}
        onChange={setAba}
        opcoes={[
          { valor: 'palavras', rotulo: 'Vocabulário' },
          { valor: 'respostas', rotulo: 'Respostas' },
          { valor: 'fila', rotulo: `${largura < 600 ? 'Fila' : 'Fila de aprendizado'}${pendentes ? ` (${pendentes})` : ''}` },
        ]}
      />

      {aba === 'fila' ? (
        <FilaAprendizado
          resumo={resumo}
          significados={dados?.significados}
          aoMudar={() => { carregarResumo(); carregar(); }}
          avisar={avisar}
        />
      ) : erro ? (
        <View className="gap-2 rounded-3xl border border-saida/40 bg-saida-fundo p-5">
          <Text className="font-semibold text-saida-texto">Não foi possível carregar o treinamento</Text>
          <Text className="text-sm text-tinta-2">{erro}</Text>
        </View>
      ) : !dados ? (
        <Text className="text-sm text-tinta-mudo">Carregando…</Text>
      ) : aba === 'palavras' ? (
        <Vocabulario dados={dados} recarregar={carregar} avisar={avisar} />
      ) : (
        <Respostas dados={dados} recarregar={carregar} avisar={avisar} />
      )}
    </View>
  );
}

// ---------- Vocabulário (robo_palavras) ----------

function Vocabulario({ dados, recarregar, avisar }) {
  const cores = useCores();
  const significados = Object.entries(dados.significados).map(([valor, rotulo]) => ({ valor, rotulo }));
  const [novoSignificado, setNovoSignificado] = useState('tipo_saida');
  const [novaPalavra, setNovaPalavra] = useState('');
  const [busca, setBusca] = useState('');
  const [editando, setEditando] = useState(null);

  async function executar(acao, sucesso) {
    try {
      await acao();
      if (sucesso) avisar(sucesso);
      await recarregar();
      return true;
    } catch (e) {
      avisar(e.message);
      return false;
    }
  }

  const adicionar = () =>
    executar(async () => {
      await apiAdmin('/robo/palavras', { metodo: 'POST', corpo: { significado: novoSignificado, palavra: novaPalavra } });
      setNovaPalavra('');
    }, 'Palavra adicionada');

  const alternar = (p) => executar(() => apiAdmin(`/robo/palavras/${p.id}`, { metodo: 'PATCH', corpo: { ativo: !p.ativo } }));

  async function excluir(p) {
    const ok = await confirmar('Excluir palavra?', `A WESIA deixa de entender "${p.palavra}" como ${dados.significados[p.significado].toLowerCase()}.`, 'Excluir');
    if (ok) executar(() => apiAdmin(`/robo/palavras/${p.id}`, { metodo: 'DELETE' }), 'Palavra excluída');
  }

  const termo = busca.trim().toLowerCase();
  const filtradas = dados.palavras.filter((p) => !termo || p.palavra.includes(termo) || dados.significados[p.significado].toLowerCase().includes(termo));

  return (
    <View className="gap-5">
      <Cartao className="gap-4">
        <Text className="text-base font-semibold text-tinta">Ensinar uma palavra</Text>
        <Opcoes rotulo="Significado" opcoes={significados} valor={novoSignificado} onChange={setNovoSignificado} />
        <View className="flex-row flex-wrap items-end gap-3">
          <Campo
            className="min-w-[220px] flex-1"
            rotulo="Palavra ou expressão"
            value={novaPalavra}
            onChangeText={setNovaPalavra}
            placeholder='Ex.: torrei, "a pagar"'
            maxLength={80}
            autoCapitalize="none"
            onSubmitEditing={adicionar}
          />
          <Botao titulo="Adicionar" icone="plus" onPress={adicionar} disabled={!novaPalavra.trim()} />
        </View>
      </Cartao>

      <TextInput
        value={busca}
        onChangeText={setBusca}
        placeholder="Buscar palavra ou significado"
        placeholderTextColor={cores.mudo}
        className="w-full max-w-[360px] rounded-full border border-borda bg-cartao px-4 py-2.5 text-sm text-tinta"
      />
      <Text className="-mt-3 px-1 text-xs text-tinta-mudo">
        {termo ? `${filtradas.length} de ` : ''}
        {(dados.total_palavras ?? dados.palavras.length).toLocaleString('pt-BR')} palavras no vocabulário
        {dados.total_palavras != null && dados.total_palavras !== dados.palavras.length ? ` (só ${dados.palavras.length} carregadas)` : ''}
      </Text>

      {filtradas.length ? (
        significados
          .map((s) => ({ ...s, itens: filtradas.filter((p) => p.significado === s.valor) }))
          .filter((g) => g.itens.length)
          .map((g) => (
            <View key={g.valor} className="gap-2">
              <View className="flex-row items-baseline justify-between px-1">
                <Text className="text-xs font-semibold uppercase tracking-wider text-tinta-mudo">{g.rotulo}</Text>
                <Text className="text-xs text-tinta-mudo">{g.itens.length}</Text>
              </View>
              {g.itens.map((p) => (
                <View key={p.id} className={`flex-row flex-wrap items-center gap-3 rounded-2xl border border-borda bg-cartao px-4 py-3 ${p.ativo ? '' : 'opacity-60'}`}>
                  <Text className="min-w-[120px] flex-1 font-semibold text-tinta">{p.palavra}</Text>
                  <Interruptor ligado={p.ativo} aoMudar={() => alternar(p)} />
                  <BotaoMini titulo="Alterar" icone="edit-2" onPress={() => setEditando(p)} />
                  <BotaoMini titulo="Excluir" icone="trash-2" tom="perigo" onPress={() => excluir(p)} />
                </View>
              ))}
            </View>
          ))
      ) : (
        <Vazio icone="book-open" texto={dados.palavras.length ? 'Nenhuma palavra encontrada.' : 'Nenhuma palavra cadastrada ainda.'} />
      )}

      <FolhaPalavra
        palavra={editando}
        significados={significados}
        aoFechar={() => setEditando(null)}
        aoSalvar={(corpo) =>
          executar(() => apiAdmin(`/robo/palavras/${editando.id}`, { metodo: 'PATCH', corpo }), 'Palavra alterada').then((ok) => ok && setEditando(null))
        }
      />
    </View>
  );
}

function FolhaPalavra({ palavra, significados, aoFechar, aoSalvar }) {
  const [texto, setTexto] = useState('');
  const [significado, setSignificado] = useState('');
  useEffect(() => {
    if (palavra) {
      setTexto(palavra.palavra);
      setSignificado(palavra.significado);
    }
  }, [palavra]);

  return (
    <Folha visivel={Boolean(palavra)} aoFechar={aoFechar} titulo="Alterar palavra">
      <Campo rotulo="Palavra ou expressão" value={texto} onChangeText={setTexto} maxLength={80} autoCapitalize="none" autoFocus />
      <Opcoes rotulo="Significado" opcoes={significados} valor={significado} onChange={setSignificado} />
      <View className="flex-row justify-end gap-2 pt-2">
        <Botao titulo="Cancelar" variante="fantasma" onPress={aoFechar} />
        <Botao titulo="Salvar" onPress={() => aoSalvar({ palavra: texto, significado })} disabled={!texto.trim()} />
      </View>
    </Folha>
  );
}

const Interruptor = ({ ligado, aoMudar }) => (
  <Pressable onPress={aoMudar} accessibilityRole="switch" accessibilityState={{ checked: ligado }} className="flex-row items-center gap-2">
    <Text className="text-xs text-tinta-mudo">{ligado ? 'Ativa' : 'Inativa'}</Text>
    <View className={`h-6 w-11 justify-center rounded-full px-0.5 ${ligado ? 'items-end bg-marca' : 'items-start bg-tinta/20'}`}>
      <View className="h-5 w-5 rounded-full bg-white shadow-sm" />
    </View>
  </Pressable>
);

// ---------- Fila de aprendizado (robo_fila) ----------

const EVENTOS = {
  nao_entendi: 'Não entendeu',
  faltou_tipo: 'Faltou o tipo',
  faltou_valor: 'Faltou o valor',
  faltou_descricao: 'Faltou a descrição',
  categoria_desconhecida: 'Categoria nova',
  correcao_ortografica: 'Correção de palavra',
  ambiguidade: 'Confirmação',
};
const STATUS = [
  { valor: 'pendente', rotulo: 'Pendentes' },
  { valor: 'aprovada', rotulo: 'Aprovadas' },
  { valor: 'rejeitada', rotulo: 'Rejeitadas' },
  { valor: 'promovida', rotulo: 'Promovidas' },
];
const TIPO_ROTULO = { saida: 'saída', entrada: 'entrada', investimento: 'investimento' };
const reais = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// "saída · R$ 400,00 · Mercado · ontem · 72% · LLM"
function resumoParcial(p) {
  if (!p) return null;
  const partes = [
    p.tipo && TIPO_ROTULO[p.tipo],
    p.valor && reais(p.valor),
    p.categoria,
    p.data,
    p.confianca != null && `confiança ${Math.round(p.confianca * 100)}%`,
    p.origem === 'llm' && 'sugerido pelo LLM',
    p.motivo,
  ].filter(Boolean);
  return partes.length ? partes.join(' · ') : null;
}

function FilaAprendizado({ resumo, significados, aoMudar, avisar }) {
  const [status, setStatus] = useState('pendente');
  const [lista, setLista] = useState(null);
  const [erro, setErro] = useState(null);
  const [aprovando, setAprovando] = useState(null);
  const [rejeitando, setRejeitando] = useState(null);
  const [promocoes, setPromocoes] = useState([]);

  const carregar = useCallback(async (pagina = 1) => {
    try {
      const r = await apiAdmin(`/robo/fila?status=${status}&pagina=${pagina}`);
      setLista((atual) => (pagina > 1 && atual ? { ...r, itens: [...atual.itens, ...r.itens] } : r));
      setErro(null);
    } catch (e) {
      setErro(e.message);
    }
  }, [status]);
  const carregarPromocoes = useCallback(async () => {
    try {
      setPromocoes((await apiAdmin('/robo/promocoes')).candidatas);
    } catch {
      setPromocoes([]);
    }
  }, []);
  useEffect(() => { setLista(null); carregar(); }, [carregar]);
  useEffect(() => { carregarPromocoes(); }, [carregarPromocoes]);

  async function executar(acao, sucesso) {
    try {
      await acao();
      avisar(sucesso);
      await Promise.all([carregar(), carregarPromocoes()]);
      aoMudar();
      return true;
    } catch (e) {
      avisar(e.message);
      return false;
    }
  }

  const promover = (p) =>
    executar(() => apiAdmin('/robo/promocoes', { metodo: 'POST', corpo: { significado: p.significado, palavra: p.palavra } }), `"${p.palavra}" vale para todos agora`);

  const opcoesSignificado = Object.entries(significados ?? {}).map(([valor, rotulo]) => ({ valor, rotulo }));
  const pendentes = resumo?.por_status?.pendente ?? 0;
  const temMais = lista && lista.itens.length < lista.total;

  return (
    <View className="gap-5">
      <View className="flex-row flex-wrap items-center gap-4 rounded-3xl border border-marca/30 bg-marca-claro p-5">
        <Text className="text-4xl font-bold text-marca-texto">{pendentes.toLocaleString('pt-BR')}</Text>
        <View className="min-w-[200px] flex-1">
          <Text className="font-semibold text-tinta">{pendentes === 1 ? 'frase pendente de revisão' : 'frases pendentes de revisão'}</Text>
          <Text className="text-sm text-tinta-2">
            {resumo?.ocorrencias_pendentes ? `${resumo.ocorrencias_pendentes.toLocaleString('pt-BR')} vezes que alguém escreveu uma delas. ` : ''}
            As que mais se repetem aparecem primeiro. Aprovar ensina a palavra a todos os usuários.
          </Text>
        </View>
      </View>

      {promocoes.length ? (
        <Cartao className="gap-3">
          <Text className="text-base font-semibold text-tinta">Sugestões de promoção</Text>
          <Text className="-mt-2 text-sm text-tinta-2">Palavras que 3 ou mais usuários ensinaram à WESIA com o mesmo significado. Promover faz valer para todos.</Text>
          {promocoes.map((p) => (
            <View key={`${p.significado}|${p.palavra}`} className="flex-row flex-wrap items-center gap-3 rounded-2xl border border-borda px-4 py-3">
              <View className="min-w-[160px] flex-1">
                <Text className="font-semibold text-tinta">{p.palavra}</Text>
                <Text className="text-xs text-tinta-mudo">{significados?.[p.significado] ?? p.significado} · {p.usuarios} usuários</Text>
              </View>
              <BotaoMini titulo="Promover" icone="arrow-up-circle" tom="ok" onPress={() => promover(p)} />
            </View>
          ))}
        </Cartao>
      ) : null}

      <Segmentado className="w-full max-w-[520px]" valor={status} onChange={setStatus} opcoes={STATUS} />

      {erro ? (
        <View className="gap-2 rounded-3xl border border-saida/40 bg-saida-fundo p-5">
          <Text className="font-semibold text-saida-texto">Não foi possível carregar a fila</Text>
          <Text className="text-sm text-tinta-2">{erro}</Text>
        </View>
      ) : !lista ? (
        <Text className="text-sm text-tinta-mudo">Carregando…</Text>
      ) : !lista.itens.length ? (
        <Vazio icone="inbox" texto={status === 'pendente' ? 'Nada pendente. A WESIA está entendendo tudo!' : 'Nenhum item aqui.'} />
      ) : (
        <View className="gap-3">
          <Text className="px-1 text-xs text-tinta-mudo">{lista.total.toLocaleString('pt-BR')} itens</Text>
          {lista.itens.map((item) => (
            <ItemFila
              key={item.id}
              item={item}
              significados={significados}
              aoAprovar={status === 'pendente' ? () => setAprovando(item) : null}
              aoRejeitar={status === 'pendente' ? () => setRejeitando(item) : null}
            />
          ))}
          {temMais ? <Botao titulo="Carregar mais" variante="fantasma" onPress={() => carregar(lista.pagina + 1)} className="self-center" /> : null}
        </View>
      )}

      <FolhaAprovar
        item={aprovando}
        opcoes={opcoesSignificado}
        aoFechar={() => setAprovando(null)}
        aoSalvar={(corpo) =>
          executar(() => apiAdmin(`/robo/fila/${aprovando.id}/aprovar`, { metodo: 'POST', corpo }), 'Aprovada: a WESIA aprendeu a palavra').then((ok) => ok && setAprovando(null))
        }
      />
      <FolhaRejeitar
        item={rejeitando}
        aoFechar={() => setRejeitando(null)}
        aoSalvar={(observacao) =>
          executar(() => apiAdmin(`/robo/fila/${rejeitando.id}/rejeitar`, { metodo: 'POST', corpo: { observacao } }), 'Rejeitada').then((ok) => ok && setRejeitando(null))
        }
      />
    </View>
  );
}

function ItemFila({ item, significados, aoAprovar, aoRejeitar }) {
  const parcial = resumoParcial(item.interpretacao_parcial);
  const rotulos = item.confirmacoes || item.negacoes ? `${item.confirmacoes} sim · ${item.negacoes} não` : null;
  return (
    <View className="gap-2.5 rounded-2xl border border-borda bg-cartao p-4">
      <View className="flex-row flex-wrap items-start gap-3">
        <Text className="min-w-[200px] flex-1 text-base font-semibold text-tinta">“{item.frase_original}”</Text>
        <View className="rounded-full bg-marca-claro px-3 py-1">
          <Text className="text-xs font-bold text-marca-texto">{item.ocorrencias}×</Text>
        </View>
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Text className="rounded-full bg-fundo px-2.5 py-1 text-xs text-tinta-2">{EVENTOS[item.tipo_evento] ?? item.tipo_evento}</Text>
        {rotulos ? <Text className="rounded-full bg-fundo px-2.5 py-1 text-xs text-tinta-2">{rotulos}</Text> : null}
        <Text className="px-1 py-1 text-xs text-tinta-mudo">desde {dataHora(item.criado_em)}</Text>
      </View>
      {parcial ? <Text className="text-sm text-tinta-2">Entendido: {parcial}</Text> : null}
      {item.sugestao_palavra ? (
        <Text className="text-sm text-tinta-2">
          Sugestão: “{item.sugestao_palavra}”{item.sugestao_significado ? ` = ${significados?.[item.sugestao_significado] ?? item.sugestao_significado}` : ''}
        </Text>
      ) : null}
      {item.revisado_em ? (
        <Text className="text-xs text-tinta-mudo">
          Revisado por {item.revisado_por} em {dataHora(item.revisado_em)}{item.observacao ? ` · ${item.observacao}` : ''}
        </Text>
      ) : null}
      {aoAprovar ? (
        <View className="flex-row gap-2 pt-1">
          <BotaoMini titulo="Aprovar" icone="check" tom="ok" onPress={aoAprovar} />
          <BotaoMini titulo="Rejeitar" icone="x" tom="perigo" onPress={aoRejeitar} />
        </View>
      ) : null}
    </View>
  );
}

function FolhaAprovar({ item, opcoes, aoFechar, aoSalvar }) {
  const [palavra, setPalavra] = useState('');
  const [significado, setSignificado] = useState('');
  useEffect(() => {
    if (item) {
      setPalavra(item.sugestao_palavra ?? '');
      setSignificado(item.sugestao_significado ?? '');
    }
  }, [item]);

  return (
    <Folha visivel={Boolean(item)} aoFechar={aoFechar} titulo="Aprovar e ensinar">
      {item ? <Text className="text-sm text-tinta-2">Frase: “{item.frase_original}”</Text> : null}
      <Campo
        rotulo="Palavra ou expressão"
        value={palavra}
        onChangeText={setPalavra}
        maxLength={80}
        autoCapitalize="none"
        autoFocus
        placeholder="O trecho da frase que a WESIA deve aprender"
      />
      <Text className="-mt-2 text-right text-[11px] text-tinta-mudo">{palavra.length}/80</Text>
      <Opcoes rotulo="Significado" opcoes={opcoes} valor={significado} onChange={setSignificado} />
      <View className="flex-row justify-end gap-2 pt-2">
        <Botao titulo="Cancelar" variante="fantasma" onPress={aoFechar} />
        <Botao titulo="Aprovar" icone="check" onPress={() => aoSalvar({ palavra, significado })} disabled={!palavra.trim() || !significado} />
      </View>
    </Folha>
  );
}

function FolhaRejeitar({ item, aoFechar, aoSalvar }) {
  const [observacao, setObservacao] = useState('');
  useEffect(() => {
    if (item) setObservacao('');
  }, [item]);

  return (
    <Folha visivel={Boolean(item)} aoFechar={aoFechar} titulo="Rejeitar">
      {item ? <Text className="text-sm text-tinta-2">Frase: “{item.frase_original}”</Text> : null}
      <Campo rotulo="Observação (opcional)" value={observacao} onChangeText={setObservacao} maxLength={300} placeholder="Ex.: não é um lançamento" />
      <View className="flex-row justify-end gap-2 pt-2">
        <Botao titulo="Cancelar" variante="fantasma" onPress={aoFechar} />
        <Botao titulo="Rejeitar" onPress={() => aoSalvar(observacao)} />
      </View>
    </Folha>
  );
}

// ---------- Respostas (robo_respostas) ----------

function Respostas({ dados, recarregar, avisar }) {
  const [editando, setEditando] = useState(null);

  async function salvar(chave, corpo, sucesso) {
    try {
      await apiAdmin(`/robo/respostas/${chave}`, { metodo: 'PATCH', corpo });
      avisar(sucesso);
      setEditando(null);
      await recarregar();
    } catch (e) {
      avisar(e.message);
    }
  }

  async function restaurar(r) {
    const ok = await confirmar('Restaurar texto original?', `O texto de "${r.descricao ?? r.chave}" volta a ser o padrão da WESIA.`, 'Restaurar', {
      tom: 'neutro',
      icone: 'rotate-ccw',
    });
    if (ok) salvar(r.chave, { restaurar: true }, 'Texto restaurado');
  }

  return (
    <View className="gap-3">
      <Text className="text-sm text-tinta-2">
        Textos que a WESIA usa nas conversas. Trechos entre chaves, como {'{categoria}'} e {'{itens}'}, são preenchidos por ela.
      </Text>
      {dados.respostas.map((r) => (
        <View key={r.chave} className="gap-3 rounded-2xl border border-borda bg-cartao p-4">
          <View className="flex-row flex-wrap items-start justify-between gap-2">
            <View className="min-w-[200px] flex-1">
              <Text className="font-semibold text-tinta">{r.descricao ?? r.chave}</Text>
              <Text className="text-xs text-tinta-mudo">{r.chave} · {r.atualizado_em ? `alterado em ${dataHora(r.atualizado_em)}` : 'texto padrão'}</Text>
            </View>
            <View className="flex-row gap-2">
              <BotaoMini titulo="Alterar" icone="edit-2" onPress={() => setEditando(r)} />
              <BotaoMini titulo="Restaurar" icone="rotate-ccw" onPress={() => restaurar(r)} />
            </View>
          </View>
          <Text className="rounded-xl bg-fundo px-3 py-2.5 text-sm leading-5 text-tinta-2">{r.texto}</Text>
        </View>
      ))}

      <FolhaResposta resposta={editando} aoFechar={() => setEditando(null)} aoSalvar={(texto) => salvar(editando.chave, { texto }, 'Texto salvo')} />
    </View>
  );
}

function FolhaResposta({ resposta, aoFechar, aoSalvar }) {
  const [texto, setTexto] = useState('');
  useEffect(() => {
    if (resposta) setTexto(resposta.texto);
  }, [resposta]);

  return (
    <Folha visivel={Boolean(resposta)} aoFechar={aoFechar} titulo={resposta?.descricao ?? 'Alterar resposta'}>
      <Campo
        rotulo="Texto"
        value={texto}
        onChangeText={setTexto}
        multiline
        textAlignVertical="top"
        maxLength={2000}
        style={{ minHeight: 160 }}
        autoFocus
      />
      <View className="flex-row justify-end gap-2 pt-2">
        <Botao titulo="Cancelar" variante="fantasma" onPress={aoFechar} />
        <Botao titulo="Salvar" onPress={() => aoSalvar(texto)} disabled={!texto.trim()} />
      </View>
    </Folha>
  );
}
