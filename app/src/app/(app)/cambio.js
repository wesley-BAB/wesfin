import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Apertavel, NumeroAnimado, Pulso, SeloMoeda, Surgir } from '../../components/Animacoes';
import { Cabecalho, Icone, Pagina, Segmentado } from '../../components/ui';
import { useApp } from '../../contexto/AppContexto';
import { api } from '../../lib/api';
import { dinheiro, MOEDAS, pctTexto } from '../../lib/cambio';
import { dataHora, lerNumero } from '../../lib/formato';
import { useCores } from '../../lib/tema';

// Calculadora de dólar e euro com a cotação comercial do dia (vem do banco, que a
// busca na AwesomeAPI a cada 5 minutos). Moeda -> real usa a compra; real -> moeda
// usa a venda. Com IOF, usa a venda + 3,5% (cartão no exterior / compra de moeda).
const IOF = 0.035;
const RAPIDOS = [1, 10, 50, 100, 500, 1000];

export default function Cambio() {
  const { avisar } = useApp();
  const cores = useCores();
  const [cotacoes, setCotacoes] = useState(null);
  const [moeda, setMoeda] = useState('USD');
  const [sentido, setSentido] = useState('moeda'); // 'moeda' = moeda -> real; 'real' = real -> moeda
  const [valor, setValor] = useState('100');
  const [comIof, setComIof] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const giro = useRef(new Animated.Value(0)).current;

  const carregar = useCallback(async () => {
    setCarregando(true);
    try { setCotacoes(await api('/cotacoes')); } catch (e) { avisar(e.message); } finally { setCarregando(false); }
  }, [avisar]);
  useEffect(() => { carregar(); }, [carregar]);

  const c = cotacoes?.find((x) => x.moeda === moeda);
  const n = lerNumero(valor || '0') || 0;
  const taxa = c ? (comIof ? c.venda * (1 + IOF) : sentido === 'moeda' ? c.compra : c.venda) : 0;
  const resultado = !c ? 0 : sentido === 'moeda' ? n * taxa : n / taxa;
  const de = sentido === 'moeda' ? moeda : 'BRL';
  const para = sentido === 'moeda' ? 'BRL' : moeda;

  function inverter() {
    Animated.timing(giro, { toValue: 1, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' })
      .start(() => giro.setValue(0));
    setSentido((s) => (s === 'moeda' ? 'real' : 'moeda'));
    if (c) setValor(String(Math.round(resultado * 100) / 100).replace('.', ','));
  }

  return (
    <Pagina>
      <Cabecalho titulo="Câmbio" subtitulo="Dólar e euro com a cotação comercial do dia. No chat: “100 dólares” ou “dólar”." />

      <Segmentado
        valor={moeda}
        onChange={setMoeda}
        opcoes={['USD', 'EUR'].map((k) => ({ valor: k, rotulo: `${MOEDAS[k].simbolo}  ${MOEDAS[k].nome}` }))}
      />

      <Surgir>
        <View className="gap-3 rounded-3xl border border-borda bg-cartao p-5">
          <Text className="text-xs font-semibold uppercase tracking-wider text-tinta-mudo">Você tem</Text>
          <View className="flex-row items-center gap-3">
            <View className="flex-row items-center gap-2 rounded-full bg-tinta/5 py-1.5 pl-1.5 pr-3">
              <SeloMoeda moeda={de} tamanho={26} />
              <Text className="font-bold text-tinta">{MOEDAS[de].simbolo}</Text>
            </View>
            <TextInput
              value={valor}
              onChangeText={setValor}
              keyboardType="decimal-pad"
              placeholder="0,00"
              placeholderTextColor={cores.mudo}
              accessibilityLabel="Valor"
              className="min-w-0 flex-1 text-right text-3xl font-bold text-tinta"
            />
          </View>

          <View className="flex-row items-center gap-3">
            <View className="h-px flex-1 bg-borda" />
            <Apertavel onPress={inverter} accessibilityLabel="Inverter conversão" className="h-11 w-11 items-center justify-center rounded-full bg-marca">
              <Animated.View style={{ transform: [{ rotate: giro.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>
                <Icone nome="mci:swap-vertical" tamanho={20} cor="#ffffff" />
              </Animated.View>
            </Apertavel>
            <View className="h-px flex-1 bg-borda" />
          </View>

          <Text className="text-xs font-semibold uppercase tracking-wider text-tinta-mudo">{comIof && sentido === 'moeda' ? 'Custa em reais' : 'Você recebe'}</Text>
          {c ? (
            <NumeroAnimado valor={resultado} formatar={(v) => dinheiro(v, para)} duracao={450} className="text-right text-4xl font-bold tracking-tight text-marca-texto" />
          ) : (
            <ActivityIndicator color="#1f7d3b" />
          )}
          {c ? (
            <Text className="text-right text-xs text-tinta-mudo">
              1 {MOEDAS[moeda].simbolo} = {dinheiro(taxa, 'BRL', 4)}{comIof ? ' (venda + IOF 3,5%)' : sentido === 'moeda' ? ' (compra)' : ' (venda)'}
            </Text>
          ) : null}

          <View className="flex-row flex-wrap gap-2 pt-1">
            {RAPIDOS.map((r) => (
              <Apertavel key={r} onPress={() => setValor(String(r))} className="rounded-full border border-borda px-3.5 py-1.5">
                <Text className="text-sm font-medium text-tinta-2">{r.toLocaleString('pt-BR')}</Text>
              </Apertavel>
            ))}
          </View>

          <Pressable onPress={() => setComIof((x) => !x)} accessibilityRole="switch" accessibilityState={{ checked: comIof }} className="flex-row items-center gap-3 pt-2">
            <View className={`h-6 w-11 justify-center rounded-full px-0.5 ${comIof ? 'items-end bg-marca' : 'items-start bg-tinta/20'}`}>
              <View className="h-5 w-5 rounded-full bg-white shadow-sm" />
            </View>
            <Text className="flex-1 text-sm text-tinta-2">Incluir IOF de 3,5% (compra no cartão no exterior ou compra da moeda)</Text>
          </Pressable>
        </View>
      </Surgir>

      <View className="flex-row items-center justify-between pt-2">
        <View className="flex-row items-center gap-2">
          <Pulso cor={cotacoes?.some((x) => x.desatualizada) ? '#eda100' : '#1baf7a'} />
          <Text className="text-lg font-bold text-tinta">Cotações de hoje</Text>
        </View>
        <Pressable onPress={carregar} disabled={carregando} accessibilityLabel="Atualizar cotações" className="h-9 w-9 items-center justify-center rounded-full active:bg-fundo">
          {carregando ? <ActivityIndicator color="#1f7d3b" /> : <Icone nome="refresh-cw" tamanho={16} />}
        </Pressable>
      </View>
      {cotacoes?.some((x) => x.desatualizada) ? (
        <Text className="text-xs text-pendente-texto">A fonte de cotações está fora do ar; mostrando a última salva.</Text>
      ) : null}

      <View className="flex-row flex-wrap gap-3">
        {(cotacoes ?? []).map((x, i) => {
          const sobe = x.variacao >= 0;
          return (
            <Surgir key={x.moeda} atraso={120 + i * 90} className="min-w-[220px] flex-1">
              <Apertavel onPress={() => setMoeda(x.moeda)} escala={0.97} className={`gap-2 rounded-3xl border bg-cartao p-5 ${x.moeda === moeda ? 'border-marca' : 'border-borda'}`}>
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2">
                    <SeloMoeda moeda={x.moeda} tamanho={26} />
                    <Text className="text-base font-bold text-tinta">{MOEDAS[x.moeda].nome}</Text>
                  </View>
                  <View className={`flex-row items-center gap-1 rounded-full px-2 py-0.5 ${sobe ? 'bg-saida-fundo' : 'bg-entrada-fundo'}`}>
                    <Icone nome={sobe ? 'trending-up' : 'trending-down'} tamanho={12} cor={sobe ? 'saida' : 'entrada'} />
                    <Text className={`text-xs font-semibold ${sobe ? 'text-saida-texto' : 'text-entrada-texto'}`}>{pctTexto(x.variacao)}</Text>
                  </View>
                </View>
                <NumeroAnimado valor={x.venda} formatar={(v) => dinheiro(v, 'BRL', 4)} className="text-2xl font-bold text-tinta" />
                <Text className="text-xs text-tinta-mudo">
                  Compra {dinheiro(x.compra, 'BRL', 4)} · venda {dinheiro(x.venda, 'BRL', 4)}
                </Text>
                {x.maxima ? (
                  <Text className="text-xs text-tinta-mudo">Mín. {dinheiro(x.minima, 'BRL', 4)} · máx. {dinheiro(x.maxima, 'BRL', 4)}</Text>
                ) : null}
                <Text className="text-[11px] text-tinta-mudo">Cotado em {dataHora(x.cotado_em)}</Text>
              </Apertavel>
            </Surgir>
          );
        })}
      </View>

      <Text className="text-xs leading-5 text-tinta-mudo">
        Cotação comercial (AwesomeAPI). Bancos, cartões e casas de câmbio cobram spread além do IOF, então o valor real pode ser um pouco maior.
      </Text>
    </Pagina>
  );
}
