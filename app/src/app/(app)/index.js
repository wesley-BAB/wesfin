import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LogoAnimada } from '../../components/Marca';
import { Avatar, MenuSuspenso } from '../../components/Topo';
import { darBaixa } from '../../components/Transacoes';
import { BotaoMini, Icone } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { api } from '../../lib/api';
import { brl, dataCurta, periodo, totais, TIPOS } from '../../lib/formato';

const saudacao = (h) => (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite');

function quando(iso) {
  const d = new Date(iso);
  const hoje = new Date();
  const dias = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 86_400_000);
  if (dias < 0) return `Venceu ${dataCurta(d)}`;
  if (dias === 0) return 'Vence hoje';
  if (dias === 1) return 'Vence amanhã';
  return `Vence ${dataCurta(d)}`;
}

// Contas e faturas vencendo nos próximos dias (e as atrasadas). Conta: dá baixa ali mesmo;
// fatura: abre a tela de cartões.
function Lembretes({ itens }) {
  const { avisar, atualizarDados } = useApp();
  return (
    <View className="overflow-hidden rounded-2xl border border-borda bg-cartao">
      <View className="flex-row items-center gap-2 px-5 pb-1 pt-4">
        <Icone nome="bell" tamanho={16} cor="pendente" />
        <Text className="font-bold text-tinta">Vence em breve</Text>
      </View>
      {itens.map((l) => (
        <View key={l.id} className="flex-row items-center gap-3 px-5 py-3">
          <Icone nome={l.tipo === 'fatura' ? 'credit-card' : l.tipo === 'receber' ? 'arrow-down-left' : 'file-text'} tamanho={16} cor="tinta2" />
          <View className="min-w-0 flex-1">
            <Text className="font-semibold text-tinta" numberOfLines={1}>{l.descricao}</Text>
            <Text className={`text-xs ${l.atrasado ? 'font-semibold text-saida-texto' : 'text-tinta-mudo'}`}>
              {quando(l.vencimento)} · {brl(l.valor)}
            </Text>
          </View>
          {l.tipo === 'fatura' ? (
            <BotaoMini titulo="Ver" onPress={() => router.push('/cartoes')} />
          ) : (
            <BotaoMini
              titulo={l.tipo === 'receber' ? 'Recebi' : 'Pagar'}
              icone="check"
              tom="ok"
              onPress={() => darBaixa({ id: l.id, tipo: l.tipo === 'receber' ? 'entrada' : 'saida' }, avisar, atualizarDados)}
            />
          )}
        </View>
      ))}
    </View>
  );
}

// Tela inicial: faixa verde com saudação, cartão com o mês e o atalho para os registros.
// O registro rápido com a WESIA é o botão flutuante (layout da área logada).
export default function Inicio() {
  const { usuario, conta, versao, avisar } = useApp();
  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const [t, setT] = useState(null);
  const [lembretes, setLembretes] = useState([]);
  const primeiroNome = usuario?.nome?.split(' ')[0];
  const mes = periodo('mes', new Date());

  useEffect(() => {
    if (!conta) return;
    const consulta = `inicio=${encodeURIComponent(mes.inicio.toISOString())}&fim=${encodeURIComponent(mes.fim.toISOString())}`;
    api(`/transacoes?${consulta}`).then((lista) => setT(totais(lista))).catch((e) => avisar(e.message));
    api('/lembretes').then((r) => setLembretes(r.itens)).catch(() => setLembretes([]));
  }, [conta, versao]); // eslint-disable-line react-hooks/exhaustive-deps

  const linhas = [
    { tipo: 'saida', destaque: 'Gastos', resto: 'do mês', valor: t?.saidas, detalhe: t?.aPagar ? `+ ${brl(t.aPagar)} a pagar` : null },
    { tipo: 'entrada', destaque: 'Entradas', resto: 'do mês', valor: t?.entradas, detalhe: t?.aReceber ? `+ ${brl(t.aReceber)} a receber` : null },
    { tipo: 'investimento', destaque: 'Investimentos', resto: 'do mês', valor: t?.investimentos, detalhe: null },
  ];
  const saldo = t ? t.entradas - t.saidas - t.investimentos : null;

  return (
    <ScrollView className="flex-1 bg-fundo" contentContainerClassName="pb-28">
      <LinearGradient
        colors={['#6cc24a', '#2bb35f']}
        start={{ x: 1, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={{ paddingTop: insets.top + 12, paddingBottom: 120 }}
      >
        <View className="mx-auto w-full max-w-[480px] px-5">
          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={() => setMenu(true)}
              accessibilityLabel="Abrir menu"
              className="h-11 w-11 items-center justify-center rounded-full border-2 border-white active:opacity-80"
            >
              <Avatar usuario={usuario} tamanho={38} />
            </Pressable>
            <LogoAnimada />
            <Pressable
              onPress={() => router.push('/graficos')}
              accessibilityLabel="Gráficos"
              className="h-10 w-10 items-center justify-center rounded-full active:bg-white/20"
            >
              <Icone nome="bar-chart-2" tamanho={24} cor="#ffffff" />
            </Pressable>
          </View>

          <View className="items-center pt-10">
            <Text className="text-center text-[30px] font-light leading-[38px] text-white">
              {saudacao(new Date().getHours())},{'\n'}
              <Text className="font-bold">{primeiroNome ?? 'você'}</Text>!
            </Text>
            <Text className="mt-3 text-sm text-white/90">
              Saldo livre de {mes.rotulo.split(' ')[0].toLowerCase()}:{' '}
              <Text className="font-semibold text-white">{saldo === null ? '…' : brl(saldo)}</Text>
            </Text>
          </View>
        </View>
      </LinearGradient>

      <View className="mx-auto -mt-[84px] w-full max-w-[480px] gap-5 px-5">
        <View className="overflow-hidden rounded-2xl bg-cartao shadow-lg shadow-black/10">
          {linhas.map((l, i) => {
            const v = TIPOS[l.tipo];
            return (
              <Pressable
                key={l.tipo}
                onPress={() => router.push('/painel')}
                className={`flex-row items-center gap-4 px-5 py-5 active:bg-fundo ${i ? 'border-t border-borda' : ''}`}
              >
                <View className={`h-10 w-10 shrink-0 items-center justify-center rounded-xl ${v.fundo}`}>
                  <Icone nome={v.icone} tamanho={20} cor={v.tom} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[15px] text-tinta-2" numberOfLines={1}>
                    <Text className="font-bold text-tinta">{l.destaque}</Text> {l.resto}
                  </Text>
                  {l.detalhe ? <Text className="text-xs text-tinta-mudo" numberOfLines={1}>{l.detalhe}</Text> : null}
                </View>
                <Text className="shrink-0 text-base font-bold text-tinta">{l.valor === undefined ? '…' : brl(l.valor)}</Text>
                <Icone nome="chevron-right" tamanho={18} cor="mudo" />
              </Pressable>
            );
          })}
        </View>

        {lembretes.length ? <Lembretes itens={lembretes} /> : null}

        {/* Botão flexível: qualquer texto (ou tradução) quebra linha dentro dele, que
            cresce na altura; o ícone não encolhe. O registro rápido é o botão flutuante. */}
        <View className="gap-3">
          <Pressable
            onPress={() => router.push('/painel')}
            accessibilityRole="button"
            className="min-h-[64px] flex-row items-center justify-center gap-3 rounded-[32px] border border-borda bg-cartao px-6 py-4 active:scale-[0.98] active:bg-fundo"
          >
            <View className="shrink-0">
              <Icone nome="mci:swap-vertical" tamanho={22} cor="tinta" />
            </View>
            <Text className="shrink text-center text-lg font-semibold leading-6 text-tinta">Registros</Text>
          </Pressable>
        </View>
      </View>

      <MenuSuspenso aberto={menu} aoFechar={() => setMenu(false)} lado="esquerda" />
    </ScrollView>
  );
}
