import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Botao, BotaoMini, Cabecalho, Campo, Folha, Icone, Opcoes, Pagina, Vazio } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { api } from '../../lib/api';
import { celebrar } from '../../lib/celebrar';
import { confirmar } from '../../lib/confirmar';
import { brl, lerNumero, PALETA } from '../../lib/formato';

// Metas: viagem, reserva de emergência... Guardar cria um investimento ligado à meta
// e resgatar cria uma entrada; o guardado é a soma deles (vem do banco).
export default function Metas() {
  const { conta, versao, avisar } = useApp();
  const [metas, setMetas] = useState(null);
  const [editando, setEditando] = useState(null); // {} = nova
  const [movendo, setMovendo] = useState(null); // { meta, tipo: 'guardar' | 'resgatar' }

  const carregar = useCallback(async () => {
    try { setMetas(await api('/metas')); } catch (e) { avisar(e.message); }
  }, [avisar]);
  useEffect(() => { carregar(); }, [carregar, conta?.id, versao]);

  return (
    <Pagina>
      <Cabecalho
        titulo="Metas"
        subtitulo='Guarde dinheiro para um objetivo. No chat: "guardei 200 viagem".'
        acao={<Botao titulo="Meta" icone="plus" onPress={() => setEditando({})} />}
      />
      {metas === null ? (
        <ActivityIndicator color="#1f7d3b" />
      ) : metas.length ? (
        <View className="flex-row flex-wrap gap-4">
          {metas.map((m) => <MetaItem key={m.id} m={m} aoEditar={() => setEditando(m)} aoMover={(tipo) => setMovendo({ meta: m, tipo })} />)}
        </View>
      ) : (
        <Vazio icone="target" texto="Nenhuma meta ainda. Crie uma com o valor que quer juntar e, se quiser, um prazo." />
      )}

      <FolhaMeta meta={editando} aoFechar={() => setEditando(null)} aoSalvar={carregar} />
      <FolhaMovimento alvo={movendo} aoFechar={() => setMovendo(null)} aoSalvar={carregar} />
    </Pagina>
  );
}

// Quanto guardar por mês para chegar no prazo.
function porMes(m) {
  if (!m.prazo || m.concluida) return null;
  const hoje = new Date();
  const [ano, mes] = m.prazo.split('-').map(Number);
  const meses = (ano - hoje.getFullYear()) * 12 + (mes - 1 - hoje.getMonth());
  return meses > 0 ? m.falta / meses : null;
}

function MetaItem({ m, aoEditar, aoMover }) {
  const pct = Math.min(100, Math.round((m.guardado / m.valor_alvo) * 100));
  const mensal = porMes(m);
  return (
    <View className="min-w-[260px] flex-1 gap-4 rounded-3xl border border-borda bg-cartao p-5">
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-full" style={{ backgroundColor: `${m.cor}22` }}>
          <Icone nome={m.concluida ? 'award' : 'target'} tamanho={18} cor={m.cor} />
        </View>
        <View className="flex-1">
          <Text className="text-base font-bold text-tinta" numberOfLines={1}>{m.nome}</Text>
          <Text className="text-xs text-tinta-mudo">
            {m.prazo ? `Até ${m.prazo.slice(5, 7)}/${m.prazo.slice(0, 4)}` : 'Sem prazo'}
            {m.concluida ? ' · concluída!' : ''}
          </Text>
        </View>
        <BotaoMini titulo="Editar" onPress={aoEditar} />
      </View>

      <View className="gap-2">
        <View className="flex-row items-baseline justify-between">
          <Text className="text-2xl font-bold text-tinta">{brl(m.guardado)}</Text>
          <Text className="text-sm text-tinta-2">de {brl(m.valor_alvo)}</Text>
        </View>
        <View className="h-2.5 overflow-hidden rounded-full bg-tinta/10">
          <View className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: m.cor }} />
        </View>
        <Text className="text-xs text-tinta-mudo">
          {pct}%{m.concluida ? '' : ` · faltam ${brl(m.falta)}`}
          {mensal ? ` · ${brl(mensal)}/mês para chegar no prazo` : ''}
        </Text>
      </View>

      <View className="flex-row gap-2">
        <Botao className="flex-1" titulo="Guardar" icone="plus" onPress={() => aoMover('guardar')} />
        {m.guardado > 0 ? <Botao titulo="Resgatar" variante="contorno" icone="minus" onPress={() => aoMover('resgatar')} /> : null}
      </View>
    </View>
  );
}

function FolhaMovimento({ alvo, aoFechar, aoSalvar }) {
  const { avisar, atualizarDados } = useApp();
  const [valor, setValor] = useState('');
  useEffect(() => { if (alvo) setValor(''); }, [alvo]);
  const guardar = alvo?.tipo === 'guardar';

  async function salvar() {
    const n = lerNumero(valor);
    if (!(n > 0)) return avisar('Informe um valor válido');
    try {
      await api(`/metas/${alvo.meta.id}/${alvo.tipo}`, { metodo: 'POST', corpo: { valor: n } });
      avisar(guardar ? 'Guardado na meta' : 'Resgatado da meta');
      atualizarDados();
      aoSalvar();
      aoFechar();
      if (guardar) celebrar('investimento');
    } catch (e) { avisar(e.message); }
  }

  return (
    <Folha visivel={Boolean(alvo)} aoFechar={aoFechar} titulo={alvo ? `${guardar ? 'Guardar em' : 'Resgatar de'} ${alvo.meta.nome}` : ''}>
      <Campo rotulo="Valor (R$)" value={valor} onChangeText={setValor} keyboardType="decimal-pad" placeholder="0,00" autoFocus onSubmitEditing={salvar} />
      <Text className="text-xs leading-5 text-tinta-mudo">
        {guardar
          ? 'Entra como investimento do mês, ligado à meta.'
          : `Volta como entrada do mês. Guardado agora: ${brl(alvo?.meta.guardado)}.`}
      </Text>
      <View className="flex-row justify-end gap-2">
        <Botao titulo="Cancelar" variante="fantasma" onPress={aoFechar} />
        <Botao titulo={guardar ? 'Guardar' : 'Resgatar'} onPress={salvar} />
      </View>
    </Folha>
  );
}

// "06/2027" <-> "2027-06-30" (último dia do mês)
const prazoParaCampo = (p) => (p ? `${p.slice(5, 7)}/${p.slice(0, 4)}` : '');
function lerPrazo(texto) {
  const m = /^(\d{1,2})\/(\d{4})$/.exec(texto.trim());
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) return undefined;
  const ultimo = new Date(Number(m[2]), Number(m[1]), 0).getDate();
  return `${m[2]}-${m[1].padStart(2, '0')}-${ultimo}`;
}

function FolhaMeta({ meta, aoFechar, aoSalvar }) {
  const { avisar } = useApp();
  const [f, setF] = useState({});
  const nova = !meta?.id;
  useEffect(() => {
    if (!meta) return;
    setF({
      nome: meta.nome ?? '',
      alvo: meta.valor_alvo ? String(meta.valor_alvo).replace('.', ',') : '',
      prazo: prazoParaCampo(meta.prazo),
      cor: meta.cor ?? PALETA[2],
    });
  }, [meta]);
  const mudar = (c) => (v) => setF((x) => ({ ...x, [c]: v }));

  async function salvar() {
    const prazo = f.prazo.trim() ? lerPrazo(f.prazo) : null;
    if (prazo === undefined) return avisar('Prazo inválido. Use mm/aaaa');
    const corpo = { nome: f.nome, valor_alvo: lerNumero(f.alvo), prazo, cor: f.cor };
    try {
      if (nova) await api('/metas', { metodo: 'POST', corpo });
      else await api(`/metas/${meta.id}`, { metodo: 'PATCH', corpo });
      avisar(nova ? 'Meta criada' : 'Meta atualizada');
      aoSalvar();
      aoFechar();
    } catch (e) { avisar(e.message); }
  }

  async function excluir() {
    const ok = await confirmar('Excluir meta', `Excluir "${meta.nome}"? Os lançamentos continuam, só deixam de estar ligados à meta.`, 'Excluir', { icone: 'trash-2' });
    if (!ok) return;
    try {
      await api(`/metas/${meta.id}`, { metodo: 'DELETE' });
      avisar('Meta excluída');
      aoSalvar();
      aoFechar();
    } catch (e) { avisar(e.message); }
  }

  return (
    <Folha visivel={Boolean(meta)} aoFechar={aoFechar} titulo={nova ? 'Nova meta' : 'Editar meta'}>
      <Campo rotulo="Nome" value={f.nome} onChangeText={mudar('nome')} maxLength={40} placeholder="Ex.: Viagem, Reserva de emergência" autoFocus={nova} />
      <Campo rotulo="Quanto quer juntar (R$)" value={f.alvo} onChangeText={mudar('alvo')} keyboardType="decimal-pad" placeholder="0,00" />
      <Campo rotulo="Prazo (opcional)" value={f.prazo} onChangeText={mudar('prazo')} placeholder="mm/aaaa" maxLength={7} />
      <Opcoes rotulo="Cor" opcoes={PALETA.map((cor) => ({ valor: cor, rotulo: ' ', cor }))} valor={f.cor} onChange={mudar('cor')} />
      <View className="flex-row items-center gap-2 pt-2">
        {!nova ? <Botao titulo="Excluir" variante="perigo" icone="trash-2" onPress={excluir} /> : null}
        <View className="flex-1" />
        <Botao titulo="Cancelar" variante="fantasma" onPress={aoFechar} />
        <Botao titulo="Salvar" onPress={salvar} />
      </View>
    </Folha>
  );
}
