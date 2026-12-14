import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Apertavel, BarraAnimada, Bolhas, NumeroAnimado, Pulso, SeloMoeda, Surgir } from '../../components/Animacoes';
import { LogoAnimada } from '../../components/Marca';
import { Avatar, MenuSuspenso } from '../../components/Topo';
import { darBaixa } from '../../components/Transacoes';
import { Botao, BotaoMini, Icone } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { api } from '../../lib/api';
import { MOEDAS, dinheiro, pctTexto } from '../../lib/cambio';
import { brl, dataCurta, periodo, totais, TIPOS } from '../../lib/formato';
import { useTelaLarga } from '../../lib/tela';

const saudacao = (h) => (h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite');
const OCULTO = 'R$ ••••';

function quando(iso) {
  const d = new Date(iso);
  const hoje = new Date();
  const dias = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())) / 86_400_000);
  if (dias < 0) return `Venceu ${dataCurta(d)}`;
  if (dias === 0) return 'Vence hoje';
  if (dias === 1) return 'Vence amanhã';
  return `Vence ${dataCurta(d)}`;
}

// Atalhos em círculos, como nos apps de banco. O primeiro abre o chat da WESIA.
const ATALHOS = [
  { chave: 'chat', titulo: 'Registrar', icone: 'mci:lightning-bolt', fundo: '#2bb35f' },
  { rota: '/painel', titulo: 'Registros', icone: 'mci:swap-vertical', fundo: '#2a78d6' },
  { rota: '/cartoes', titulo: 'Cartões', icone: 'credit-card', fundo: '#6250d6' },
  { rota: '/metas', titulo: 'Metas', icone: 'target', fundo: '#1baf7a' },
  { rota: '/cambio', titulo: 'Câmbio', icone: 'dollar-sign', fundo: '#eda100' },
  { rota: '/fixas', titulo: 'Mensais', icone: 'repeat', fundo: '#eb6834' },
  { rota: '/graficos', titulo: 'Gráficos', icone: 'bar-chart-2', fundo: '#e87ba4' },
];

// Tela inicial: faixa verde animada com o saldo, resumo do mês, atalhos, câmbio,
// o que vence em breve e as metas. O registro rápido também é o botão flutuante.
export default function Inicio() {
  const { usuario, conta, versao, avisar, ocultar, setOcultar, setChatAberto, plano } = useApp();
  const insets = useSafeAreaInsets();
  const [menu, setMenu] = useState(false);
  const [t, setT] = useState(null);
  const [lancamentos, setLancamentos] = useState(null);
  const largo = useTelaLarga();
  const [lembretes, setLembretes] = useState([]);
  const [metas, setMetas] = useState([]);
  const [cotacoes, setCotacoes] = useState(null);
  const primeiroNome = usuario?.nome?.split(' ')[0];
  const mes = periodo('mes', new Date());
  const nomeMes = mes.rotulo.split(' ')[0].toLowerCase();

  useEffect(() => {
    if (!conta) return;
    const consulta = `inicio=${encodeURIComponent(mes.inicio.toISOString())}&fim=${encodeURIComponent(mes.fim.toISOString())}`;
    api(`/transacoes?${consulta}`)
      .then((lista) => {
        setT(totais(lista));
        setLancamentos(lista);
      })
      .catch((e) => avisar(e.message));
    api('/lembretes').then((r) => setLembretes(r.itens)).catch(() => setLembretes([]));
    api('/metas').then(setMetas).catch(() => setMetas([]));
  }, [conta, versao]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    api('/cotacoes').then(setCotacoes).catch(() => setCotacoes([]));
  }, []);

  const valor = (n, formatar = brl) => (ocultar ? OCULTO : formatar(n));
  const linhas = [
    { tipo: 'saida', destaque: 'Gastos', valor: t?.saidas, detalhe: t?.aPagar ? `+ ${valor(t.aPagar)} a pagar` : null },
    { tipo: 'entrada', destaque: 'Entradas', valor: t?.entradas, detalhe: t?.aReceber ? `+ ${valor(t.aReceber)} a receber` : null },
    { tipo: 'investimento', destaque: 'Investimentos', valor: t?.investimentos, detalhe: null },
  ];
  const saldo = t ? t.entradas - t.saidas - t.investimentos : null;
  const usoPct = t?.entradas > 0 ? Math.round(((t.saidas + t.investimentos) / t.entradas) * 100) : null;

  function abrir(a) {
    if (a.chave === 'chat') setChatAberto(true);
    else router.push(a.rota);
  }

  if (largo) {
    return (
      <InicioComputador
        {...{ usuario, conta, ocultar, setOcultar, setChatAberto, plano, linhas, saldo, usoPct, nomeMes, lembretes, metas, cotacoes, lancamentos, valor, abrir }}
      />
    );
  }

  return (
    <ScrollView className="flex-1 bg-fundo" contentContainerClassName="pb-28">
      <LinearGradient
        colors={['#7bd04f', '#2bb35f', '#1f9a52']}
        start={{ x: 1, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={{ paddingTop: insets.top + 12, paddingBottom: 120, overflow: 'hidden' }}
      >
        <Bolhas />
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
              onPress={() => setOcultar(!ocultar)}
              accessibilityLabel={ocultar ? 'Mostrar valores' : 'Esconder valores'}
              className="h-10 w-10 items-center justify-center rounded-full active:bg-white/20"
            >
              <Icone nome={ocultar ? 'eye-off' : 'eye'} tamanho={22} cor="#ffffff" />
            </Pressable>
          </View>

          <Surgir atraso={150} className="items-center pt-8">
            <Text className="text-center text-[26px] font-light leading-[34px] text-white">
              {saudacao(new Date().getHours())}, <Text className="font-bold">{primeiroNome ?? 'você'}</Text>!
            </Text>
          </Surgir>

          <Surgir atraso={280} className="items-center gap-1 pt-4">
            <Text className="text-xs font-semibold uppercase tracking-[2px] text-white/80">Saldo livre de {nomeMes}</Text>
            {ocultar || saldo === null ? (
              <Text className="text-[40px] font-bold tracking-tight text-white">{ocultar ? OCULTO : '…'}</Text>
            ) : (
              <NumeroAnimado valor={saldo} formatar={brl} duracao={1100} className="text-[40px] font-bold tracking-tight text-white" />
            )}
            {usoPct !== null ? (
              <View className="mt-2 w-full max-w-[280px] gap-1.5">
                <BarraAnimada pct={usoPct} cor="#ffffff" fundo="bg-white/25" atraso={500} />
                <Text className="text-center text-xs text-white/90">
                  {usoPct > 100 ? 'Gastou mais do que entrou este mês' : `${usoPct}% do que entrou já foi gasto ou investido`}
                </Text>
              </View>
            ) : null}
          </Surgir>
        </View>
      </LinearGradient>

      <View className="mx-auto -mt-[84px] w-full max-w-[480px] gap-5 px-5">
        {/* Resumo do mês */}
        <Surgir atraso={350}>
          <View className="overflow-hidden rounded-3xl bg-cartao shadow-lg shadow-black/10">
            {linhas.map((l, i) => {
              const v = TIPOS[l.tipo];
              return (
                <Pressable
                  key={l.tipo}
                  onPress={() => router.push('/painel')}
                  className={`flex-row items-center gap-4 px-5 py-4 active:bg-fundo ${i ? 'border-t border-borda' : ''}`}
                >
                  <View className={`h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${v.fundo}`}>
                    <Icone nome={v.icone} tamanho={20} cor={v.tom} />
                  </View>
                  <View className="min-w-0 flex-1">
                    <Text className="text-[15px] text-tinta-2" numberOfLines={1}>
                      <Text className="font-bold text-tinta">{l.destaque}</Text> do mês
                    </Text>
                    {l.detalhe ? <Text className="text-xs text-tinta-mudo" numberOfLines={1}>{l.detalhe}</Text> : null}
                  </View>
                  {l.valor === undefined ? (
                    <Text className="text-base font-bold text-tinta">…</Text>
                  ) : ocultar ? (
                    <Text className="text-base font-bold text-tinta">{OCULTO}</Text>
                  ) : (
                    <NumeroAnimado valor={l.valor} formatar={brl} duracao={900 + i * 150} className="shrink-0 text-base font-bold text-tinta" />
                  )}
                  <Icone nome="chevron-right" tamanho={18} cor="mudo" />
                </Pressable>
              );
            })}
          </View>
        </Surgir>

        {/* Atalhos */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-4 px-1 py-1">
          {ATALHOS.map((a, i) => (
            <Surgir key={a.titulo} atraso={450 + i * 60} distancia={12}>
              <Apertavel onPress={() => abrir(a)} accessibilityRole="button" accessibilityLabel={a.titulo} className="w-[66px] items-center gap-1.5">
                <View className="h-14 w-14 items-center justify-center rounded-2xl shadow-md shadow-black/10" style={{ backgroundColor: a.fundo }}>
                  <Icone nome={a.icone} tamanho={22} cor="#ffffff" />
                </View>
                <Text className="text-center text-xs font-medium text-tinta-2" numberOfLines={1}>{a.titulo}</Text>
              </Apertavel>
            </Surgir>
          ))}
        </ScrollView>

        {plano && !plano.plus ? (
          <Surgir atraso={520}>
            <ConvitePlusInicio uso={plano.uso} />
          </Surgir>
        ) : <PlusVencendo plano={plano} />}

        {lembretes.length ? (
          <Surgir atraso={550}>
            <Lembretes itens={lembretes} valor={valor} />
          </Surgir>
        ) : null}

        {cotacoes?.length ? (
          <Surgir atraso={620}>
            <CambioAgora cotacoes={cotacoes} />
          </Surgir>
        ) : null}

        {metas.length ? (
          <Surgir atraso={700}>
            <SuasMetas metas={metas} valor={valor} />
          </Surgir>
        ) : null}
      </View>

      <MenuSuspenso aberto={menu} aoFechar={() => setMenu(false)} lado="esquerda" />
    </ScrollView>
  );
}

// Computador: o mesmo conteúdo em painel. Saldo e resumo no alto, atalhos em linha,
// lançamentos do mês à esquerda e plano, lembretes, câmbio e metas à direita.
function InicioComputador({
  usuario, conta, ocultar, setOcultar, setChatAberto, plano, linhas, saldo, usoPct, nomeMes,
  lembretes, metas, cotacoes, lancamentos, valor, abrir,
}) {
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const primeiroNome = usuario?.nome?.split(' ')[0];
  const recentes = [...(lancamentos ?? [])].sort((a, b) => new Date(b.data) - new Date(a.data)).slice(0, 8);

  return (
    <ScrollView className="flex-1 bg-fundo" contentContainerClassName="mx-auto w-full max-w-[1240px] gap-6 px-8 pb-28 pt-8">
      <Surgir className="flex-row flex-wrap items-end justify-between gap-4">
        <View className="gap-1">
          <Text className="text-[30px] font-bold tracking-tight text-tinta">
            {saudacao(new Date().getHours())}, {primeiroNome ?? 'você'}!
          </Text>
          <Text className="text-sm text-tinta-2">{hoje.charAt(0).toUpperCase() + hoje.slice(1)} · {conta?.nome}</Text>
        </View>
        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => setOcultar(!ocultar)}
            accessibilityLabel={ocultar ? 'Mostrar valores' : 'Esconder valores'}
            className="h-11 w-11 items-center justify-center rounded-full border border-borda bg-cartao hover:bg-fundo"
          >
            <Icone nome={ocultar ? 'eye-off' : 'eye'} tamanho={18} />
          </Pressable>
          <Botao titulo="Registrar com a WESIA" icone="zap" onPress={() => setChatAberto(true)} />
        </View>
      </Surgir>

      {/* Saldo e resumo do mês */}
      <View className="flex-row gap-4">
        <Surgir atraso={80} className="flex-[1.5]">
          <LinearGradient
            colors={['#7bd04f', '#2bb35f', '#1f9a52']}
            start={{ x: 1, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={{ borderRadius: 28, padding: 28, overflow: 'hidden', minHeight: 196, justifyContent: 'space-between', gap: 12 }}
          >
            <Bolhas />
            <Text className="text-xs font-semibold uppercase tracking-[2px] text-white/85">Saldo livre de {nomeMes}</Text>
            {ocultar || saldo === null ? (
              <Text className="text-[44px] font-bold tracking-tight text-white">{ocultar ? OCULTO : '…'}</Text>
            ) : (
              <NumeroAnimado valor={saldo} formatar={brl} duracao={1100} className="text-[44px] font-bold tracking-tight text-white" />
            )}
            <View className="gap-1.5">
              <BarraAnimada pct={usoPct ?? 0} cor="#ffffff" fundo="bg-white/25" atraso={400} />
              <Text className="text-xs text-white/90">
                {usoPct === null ? 'Nenhuma entrada no mês ainda' : usoPct > 100 ? 'Gastou mais do que entrou este mês' : `${usoPct}% do que entrou já foi gasto ou investido`}
              </Text>
            </View>
          </LinearGradient>
        </Surgir>
        {linhas.map((l, i) => {
          const v = TIPOS[l.tipo];
          return (
            <Surgir key={l.tipo} atraso={140 + i * 60} className="flex-1">
              <Apertavel onPress={() => router.push('/painel')} escala={0.98} className="h-full justify-between gap-4 rounded-3xl border border-borda bg-cartao p-5">
                <View className="flex-row items-center gap-3">
                  <View className={`h-10 w-10 items-center justify-center rounded-2xl ${v.fundo}`}>
                    <Icone nome={v.icone} tamanho={18} cor={v.tom} />
                  </View>
                  <Text className="flex-1 font-semibold text-tinta-2">{l.destaque}</Text>
                </View>
                <View className="gap-1">
                  {l.valor === undefined ? (
                    <Text className="text-2xl font-bold text-tinta">…</Text>
                  ) : ocultar ? (
                    <Text className="text-2xl font-bold text-tinta">{OCULTO}</Text>
                  ) : (
                    <NumeroAnimado valor={l.valor} formatar={brl} duracao={900 + i * 150} className="text-2xl font-bold tracking-tight text-tinta" />
                  )}
                  <Text className="text-xs text-tinta-mudo" numberOfLines={1}>{l.detalhe ?? 'no mês'}</Text>
                </View>
              </Apertavel>
            </Surgir>
          );
        })}
      </View>

      {/* Atalhos */}
      <View className="flex-row gap-3">
        {ATALHOS.map((a, i) => (
          <Surgir key={a.titulo} atraso={260 + i * 40} distancia={10} className="flex-1">
            <Apertavel onPress={() => abrir(a)} accessibilityRole="button" accessibilityLabel={a.titulo} className="flex-row items-center gap-3 rounded-2xl border border-borda bg-cartao p-3">
              <View className="h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: a.fundo }}>
                <Icone nome={a.icone} tamanho={18} cor="#ffffff" />
              </View>
              <Text className="flex-1 text-sm font-semibold text-tinta" numberOfLines={1}>{a.titulo}</Text>
            </Apertavel>
          </Surgir>
        ))}
      </View>

      <View className="flex-row items-start gap-6">
        <Surgir atraso={380} className="flex-[1.7]">
          <View className="overflow-hidden rounded-3xl border border-borda bg-cartao">
            <View className="flex-row items-center gap-2 px-6 pb-2 pt-5">
              <Text className="flex-1 text-lg font-bold text-tinta">Lançamentos do mês</Text>
              <Pressable onPress={() => router.push('/painel')} className="flex-row items-center gap-1 rounded-full px-3 py-1.5 hover:bg-fundo">
                <Text className="text-sm font-semibold text-marca-texto">Ver todos</Text>
                <Icone nome="chevron-right" tamanho={15} cor="marcaTexto" />
              </Pressable>
            </View>
            {lancamentos === null ? (
              <Text className="px-6 pb-6 text-sm text-tinta-mudo">Carregando…</Text>
            ) : recentes.length ? (
              recentes.map((x, i) => <LinhaLancamento key={x.id} x={x} valor={valor} primeira={!i} />)
            ) : (
              <View className="items-center gap-3 px-6 pb-8 pt-4">
                <Icone nome="inbox" tamanho={28} cor="mudo" />
                <Text className="text-center text-sm text-tinta-2">Nenhum lançamento neste mês. Conte para a WESIA o primeiro gasto.</Text>
                <Botao titulo="Registrar agora" icone="zap" variante="contorno" onPress={() => setChatAberto(true)} />
              </View>
            )}
          </View>
        </Surgir>

        <View className="flex-1 gap-4">
          {plano && !plano.plus ? (
            <Surgir atraso={420}>
              <ConvitePlusInicio uso={plano.uso} />
            </Surgir>
          ) : <PlusVencendo plano={plano} />}
          {lembretes.length ? (
            <Surgir atraso={460}>
              <Lembretes itens={lembretes} valor={valor} />
            </Surgir>
          ) : null}
          {cotacoes?.length ? (
            <Surgir atraso={500}>
              <CambioAgora cotacoes={cotacoes} />
            </Surgir>
          ) : null}
          {metas.length ? (
            <Surgir atraso={540}>
              <SuasMetas metas={metas} valor={valor} />
            </Surgir>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

function LinhaLancamento({ x, valor, primeira }) {
  const v = TIPOS[x.tipo];
  const tom = { entrada: 'text-entrada-texto', saida: 'text-saida-texto', investimento: 'text-investimento-texto' }[x.tipo];
  const detalhe = [x.categoria?.nome, dataCurta(x.data), x.cartao?.nome, x.parcelas ? `${x.parcela}/${x.parcelas}` : null].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={() => router.push('/painel')} className={`flex-row items-center gap-4 px-6 py-3 hover:bg-fundo ${primeira ? '' : 'border-t border-borda'}`}>
      <View className={`h-10 w-10 items-center justify-center rounded-2xl ${v.fundo}`}>
        <Icone nome={v.icone} tamanho={17} cor={v.tom} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-semibold text-tinta" numberOfLines={1}>{x.descricao}</Text>
        <Text className="text-xs text-tinta-mudo" numberOfLines={1}>{detalhe}</Text>
      </View>
      {x.status === 'a_pagar' ? (
        <Text className="rounded-full bg-pendente-fundo px-2.5 py-1 text-[11px] font-semibold text-pendente-texto">
          {x.tipo === 'entrada' ? 'a receber' : 'a pagar'}
        </Text>
      ) : null}
      <Text className={`w-[130px] text-right font-bold ${tom}`}>{v.sinal} {valor(Number(x.valor))}</Text>
    </Pressable>
  );
}

// Plano grátis: quanto da WESIA já foi usado no mês e o convite para o Plus.
function ConvitePlusInicio({ uso }) {
  const restam = uso ? Math.max(0, uso.limite - uso.usados) : null;
  return (
    <Apertavel onPress={() => router.push('/assinatura')} escala={0.98} accessibilityLabel="Conhecer o WESIA Plus">
      <LinearGradient colors={['#1f7d3b', '#2bb35f']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 24, padding: 20, gap: 10 }}>
        <View className="flex-row items-center gap-2">
          <Icone nome="zap" tamanho={16} cor="#ffffff" />
          <Text className="flex-1 font-bold text-white">WESIA Plus</Text>
          <Text className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-semibold text-white">R$ 9,99/mês no anual</Text>
        </View>
        <Text className="text-sm leading-5 text-white/90">
          {restam === 0
            ? 'Seus comandos grátis da WESIA acabaram este mês. Com o Plus ela fica ilimitada.'
            : 'WESIA ilimitada por texto e voz, e conta compartilhada com quem você quiser.'}
        </Text>
        {uso ? (
          <View className="gap-1.5">
            <BarraAnimada pct={(uso.usados / uso.limite) * 100} cor="#ffffff" fundo="bg-white/25" atraso={600} />
            <Text className="text-xs text-white/85">{uso.usados} de {uso.limite} comandos grátis usados este mês</Text>
          </View>
        ) : null}
      </LinearGradient>
    </Apertavel>
  );
}

// Plus pago no Pix não renova sozinho: avisa na última semana.
function PlusVencendo({ plano }) {
  if (!plano?.plus || plano.motivo !== 'pago' || plano.renova || !plano.pago_ate) return null;
  const dias = Math.ceil((new Date(plano.pago_ate) - Date.now()) / 86_400_000);
  if (dias > 7) return null;
  return (
    <Surgir atraso={520}>
      <Apertavel onPress={() => router.push('/assinatura')} escala={0.98} className="flex-row items-center gap-3 rounded-3xl border border-pendente/40 bg-pendente-fundo p-4">
        <Icone nome="star" tamanho={18} cor="pendente" />
        <Text className="flex-1 text-sm text-pendente-texto">
          Seu WESIA Plus vence {dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${dias} dias`}. Renove com Pix para não perder a WESIA ilimitada.
        </Text>
        <Icone nome="chevron-right" tamanho={16} cor="pendente" />
      </Apertavel>
    </Surgir>
  );
}

// Contas e faturas vencendo nos próximos dias (e as atrasadas). Conta: dá baixa ali mesmo;
// fatura: abre a tela de cartões.
function Lembretes({ itens, valor }) {
  const { avisar, atualizarDados } = useApp();
  return (
    <View className="overflow-hidden rounded-3xl border border-borda bg-cartao">
      <View className="flex-row items-center gap-2 px-5 pb-1 pt-4">
        <Icone nome="bell" tamanho={16} cor="pendente" />
        <Text className="font-bold text-tinta">Vence em breve</Text>
      </View>
      {itens.map((l) => (
        <View key={l.id} className="flex-row items-center gap-3 px-5 py-3">
          <View className={`h-9 w-9 items-center justify-center rounded-xl ${l.atrasado ? 'bg-saida-fundo' : 'bg-tinta/5'}`}>
            <Icone
              nome={l.tipo === 'fatura' ? 'credit-card' : l.tipo === 'receber' ? 'arrow-down-left' : 'file-text'}
              tamanho={16}
              cor={l.atrasado ? 'saida' : 'tinta2'}
            />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="font-semibold text-tinta" numberOfLines={1}>{l.descricao}</Text>
            <Text className={`text-xs ${l.atrasado ? 'font-semibold text-saida-texto' : 'text-tinta-mudo'}`}>
              {quando(l.vencimento)} · {valor(l.valor)}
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

// Cotação do dólar e do euro: atalho para a calculadora.
function CambioAgora({ cotacoes }) {
  return (
    <Apertavel onPress={() => router.push('/cambio')} escala={0.98} accessibilityLabel="Abrir calculadora de câmbio" className="gap-3 rounded-3xl border border-borda bg-cartao p-5">
      <View className="flex-row items-center gap-2">
        <Pulso cor={cotacoes.some((c) => c.desatualizada) ? '#eda100' : '#1baf7a'} />
        <Text className="flex-1 font-bold text-tinta">Câmbio agora</Text>
        <Text className="text-xs font-semibold text-marca-texto">Calcular</Text>
        <Icone nome="chevron-right" tamanho={16} cor="marcaTexto" />
      </View>
      <View className="flex-row gap-3">
        {cotacoes.map((c) => {
          const sobe = c.variacao >= 0;
          return (
            <View key={c.moeda} className="flex-1 gap-1 rounded-2xl bg-fundo p-3">
              <View className="flex-row items-center gap-1.5">
                <SeloMoeda moeda={c.moeda} tamanho={18} />
                <Text className="text-xs text-tinta-2">{MOEDAS[c.moeda].nome}</Text>
              </View>
              <NumeroAnimado valor={c.venda} formatar={(v) => dinheiro(v, 'BRL', 2)} className="text-lg font-bold text-tinta" />
              <View className="flex-row items-center gap-1">
                <Icone nome={sobe ? 'arrow-up-right' : 'arrow-down-right'} tamanho={12} cor={sobe ? 'saida' : 'entrada'} />
                <Text className={`text-xs font-semibold ${sobe ? 'text-saida-texto' : 'text-entrada-texto'}`}>{pctTexto(c.variacao)} hoje</Text>
              </View>
            </View>
          );
        })}
      </View>
    </Apertavel>
  );
}

function SuasMetas({ metas, valor }) {
  return (
    <Apertavel onPress={() => router.push('/metas')} escala={0.98} accessibilityLabel="Abrir metas" className="gap-4 rounded-3xl border border-borda bg-cartao p-5">
      <View className="flex-row items-center gap-2">
        <Icone nome="target" tamanho={16} cor="entrada" />
        <Text className="flex-1 font-bold text-tinta">Suas metas</Text>
        <Icone nome="chevron-right" tamanho={16} cor="mudo" />
      </View>
      {metas.slice(0, 3).map((m, i) => {
        const pct = Math.min(100, Math.round((m.guardado / m.valor_alvo) * 100));
        return (
          <View key={m.id} className="gap-1.5">
            <View className="flex-row items-baseline justify-between gap-2">
              <Text className="flex-1 text-sm font-semibold text-tinta" numberOfLines={1}>{m.concluida ? '🏆 ' : ''}{m.nome}</Text>
              <Text className="text-xs text-tinta-mudo">{valor(m.guardado)} · {pct}%</Text>
            </View>
            <BarraAnimada pct={pct} cor={m.cor} atraso={800 + i * 120} />
          </View>
        );
      })}
    </Apertavel>
  );
}
