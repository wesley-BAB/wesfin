import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { BotaoMini, Cartao, Icone, Vazio } from './ui';
import { apiAdmin } from '../lib/api';
import { dataHora } from '../lib/formato';

const numero = (n) => Number(n || 0).toLocaleString('pt-BR');
const ROTULO_TIPO = {
  direto: 'Direto', busca: 'Busca', rede_social: 'Redes sociais',
  campanha: 'Campanhas', site: 'Outros sites',
};
const rotulo = (nome) => ROTULO_TIPO[nome] || nome || '—';
const tempo = (segundos) => {
  if (segundos === null || segundos === undefined) return 'sem tempo medido';
  const total = Math.max(0, Math.round(Number(segundos) || 0));
  if (total < 60) return `${total}s`;
  const min = Math.floor(total / 60);
  const seg = total % 60;
  if (min < 60) return seg ? `${min}min ${seg}s` : `${min}min`;
  const horas = Math.floor(min / 60);
  return `${horas}h ${min % 60}min`;
};
const diaCurto = (dia) => {
  const [, mes, d] = String(dia || '').split('-');
  return d && mes ? `${d}/${mes}` : dia;
};

export function VisitantesAdmin({ avisar }) {
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try { setDados(await apiAdmin('/visitantes')); }
    catch (e) { avisar(e.message); }
    finally { setCarregando(false); }
  }, [avisar]);
  useEffect(() => { carregar(); }, [carregar]);

  if (carregando && !dados) {
    return <View className="items-center py-16"><ActivityIndicator color="#1f7d3b" /></View>;
  }
  if (!dados) return <Vazio icone="eye" texto="Não consegui carregar os visitantes agora." />;

  const maiorSerie = Math.max(1, ...(dados.serie || []).map((d) => d.visitas));
  return (
    <View className="gap-5">
      <View className="flex-row flex-wrap items-end justify-between gap-3">
        <View className="min-w-[260px] flex-1">
          <Text className="text-2xl font-bold leading-8 tracking-tight text-tinta">Visitantes do site</Text>
          <Text className="text-base leading-6 text-tinta-2">
            Página inicial e guias, sem contar o admin nem bots conhecidos. Visitante único é aproximado e muda todo dia, sem guardar IP. O tempo é o período aproximado com a página visível; visitas antigas sem duração não entram na média.
          </Text>
        </View>
        <BotaoMini titulo="Atualizar" icone="refresh-cw" onPress={carregar} />
      </View>

      {!dados.disponivel ? (
        <Cartao className="gap-2">
          <Text className="text-base font-semibold leading-6 text-tinta">Falta aplicar a migração 020</Text>
          <Text className="text-base leading-6 text-tinta-2">
            A tela e a coleta já estão no ar, mas a contagem começa depois de rodar {dados.migracao || 'supabase/migracao_020_visitantes.sql'} no Supabase ou npm run migrar.
          </Text>
        </Cartao>
      ) : null}

      <View className="flex-row flex-wrap gap-3">
        <Tempo titulo="Tempo médio hoje" dados={dados.hoje} />
        <Tempo titulo="Tempo médio 30 dias" dados={dados.ultimos30} />
        <Tempo titulo="Tempo total 30 dias" dados={dados.ultimos30} total />
      </View>

      <View className="flex-row flex-wrap gap-3">
        <Resumo titulo="Hoje" dados={dados.hoje} />
        <Resumo titulo="Últimos 7 dias" dados={dados.ultimos7} />
        <Resumo titulo="Últimos 30 dias" dados={dados.ultimos30} />
        <Resumo titulo="Total" dados={dados.total} />
      </View>

      <Cartao className="gap-4">
        <View>
          <Text className="text-lg font-semibold leading-7 text-tinta">Visitas por dia</Text>
          <Text className="text-sm leading-5 text-tinta-2">Últimos 30 dias</Text>
        </View>
        {dados.total?.visitas ? (
          <View className="flex-row items-end gap-1" style={{ minHeight: 132 }}>
            {(dados.serie || []).map((d) => (
              <View key={d.dia} className="flex-1 items-center justify-end gap-1">
                <Text className="text-[10px] leading-3 text-tinta-mudo">{d.visitas || ''}</Text>
                <View
                  className="w-full rounded-t-md bg-marca"
                  style={{ height: Math.max(3, Math.round((d.visitas / maiorSerie) * 92)), opacity: d.visitas ? 1 : 0.18 }}
                />
                <Text className="text-[9px] leading-3 text-tinta-mudo">{diaCurto(d.dia)}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text className="text-base leading-6 text-tinta-2">Nenhuma visita registrada ainda. A contagem começa após o deploy desta tela.</Text>
        )}
      </Cartao>

      <View className="flex-row flex-wrap gap-3">
        <Lista titulo="De onde vêm" itens={dados.origens} />
        <Lista titulo="Tipo de origem" itens={dados.tiposOrigem} transformar={rotulo} />
        <Lista titulo="Páginas mais visitadas" itens={dados.paginas} />
        <Lista titulo="Campanhas (UTM)" itens={dados.campanhas} vazio="Nenhuma campanha UTM nos últimos 30 dias." />
        <Lista titulo="Dispositivos" itens={dados.dispositivos} transformar={rotulo} />
        <Lista titulo="Navegadores" itens={dados.navegadores} />
        <Lista titulo="Países" itens={dados.paises} vazio="País aparece quando o provedor envia essa informação." />
      </View>

      <Cartao className="gap-3">
        <Text className="text-lg font-semibold leading-7 text-tinta">Últimos acessos</Text>
        {dados.recentes?.length ? dados.recentes.map((r, i) => (
          <View key={`${r.criado_em}-${i}`} className="flex-row flex-wrap items-center gap-x-4 gap-y-1 border-t border-borda pt-3">
            <Text className="min-w-[150px] text-sm leading-5 text-tinta-2">{dataHora(r.criado_em)}</Text>
            <Text className="min-w-[160px] flex-1 text-base font-medium leading-6 text-tinta">{r.caminho}</Text>
            <Text className="text-sm leading-5 text-tinta-2">{rotulo(r.origem_tipo)} · {r.origem_nome}</Text>
            <Text className="text-sm leading-5 text-tinta-mudo">
              {[r.dispositivo, r.navegador, r.cidade, r.pais].filter(Boolean).join(' · ')}
            </Text>
            <Text className="text-sm font-medium leading-5 text-tinta">
              {r.duracao_segundos === null || r.duracao_segundos === undefined
                ? 'tempo não medido' : `ficou ${tempo(r.duracao_segundos)}`}
            </Text>
          </View>
        )) : <Text className="text-base leading-6 text-tinta-2">Nenhum acesso registrado ainda.</Text>}
      </Cartao>
    </View>
  );
}

function Resumo({ titulo, dados }) {
  return (
    <Cartao className="min-w-[150px] flex-1 gap-1">
      <Text className="text-xs font-semibold uppercase leading-4 tracking-wider text-tinta-mudo">{titulo}</Text>
      <Text className="text-3xl font-bold leading-9 text-tinta">{numero(dados?.visitantes)}</Text>
      <Text className="text-sm leading-5 text-tinta-2">visitantes aprox. · {numero(dados?.visitas)} visitas</Text>
      <Text className="text-sm leading-5 text-tinta-mudo">tempo médio {tempo(dados?.tempoMedioSegundos)}</Text>
    </Cartao>
  );
}

function Tempo({ titulo, dados, total = false }) {
  return (
    <Cartao className="min-w-[180px] flex-1 gap-1">
      <Text className="text-xs font-semibold uppercase leading-4 tracking-wider text-tinta-mudo">{titulo}</Text>
      <Text className="text-3xl font-bold leading-9 text-tinta">
        {tempo(total ? dados?.tempoTotalSegundos : dados?.tempoMedioSegundos)}
      </Text>
      <Text className="text-sm leading-5 text-tinta-2">
        {total
          ? `${numero(dados?.visitasComTempo)} visitas com tempo medido`
          : `mediana ${tempo(dados?.tempoMedianaSegundos)} · ${numero(dados?.visitasComTempo)} visitas medidas`}
      </Text>
    </Cartao>
  );
}

function Lista({ titulo, itens = [], vazio = 'Sem dados nos últimos 30 dias.', transformar = (n) => n }) {
  const maior = Math.max(1, ...itens.map((i) => i.visitas));
  return (
    <Cartao className="min-w-[280px] flex-1 gap-3">
      <Text className="text-lg font-semibold leading-7 text-tinta">{titulo}</Text>
      {itens.length ? itens.map((item) => (
        <View key={item.nome} className="gap-1">
          <View className="flex-row items-baseline justify-between gap-3">
            <Text className="flex-1 text-base leading-6 text-tinta" numberOfLines={1}>{transformar(item.nome)}</Text>
            <Text className="text-sm leading-5 text-tinta-2">
              {numero(item.visitas)} visitas · {numero(item.visitantes)} visitantes · média {tempo(item.tempoMedioSegundos)}
            </Text>
          </View>
          <View className="h-2 overflow-hidden rounded-full bg-borda">
            <View className="h-full rounded-full bg-marca" style={{ width: `${Math.max(4, (item.visitas / maior) * 100)}%` }} />
          </View>
        </View>
      )) : <Text className="text-base leading-6 text-tinta-2">{vazio}</Text>}
    </Cartao>
  );
}
