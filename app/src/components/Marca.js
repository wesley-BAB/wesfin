import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useApp } from '../contexto/AppContexto';
import { ARREDONDAR, CAIXA, FAIXA, GRADIENTES, SETA, caminho } from '../lib/marca';

const PROPORCAO = CAIXA.largura / CAIXA.altura;

// Símbolo da marca. `faixa`: 'auto' (grafite no tema claro, branca no escuro),
// 'clara' (para fundos escuros/verdes) ou 'grafite'.
export function Marca({ altura = 32, faixa = 'auto' }) {
  const { tema } = useApp() ?? {};
  const tom = faixa === 'auto' ? (tema === 'escuro' ? 'claro' : 'grafite') : faixa === 'clara' ? 'claro' : 'grafite';
  const [v0, v1, v2] = GRADIENTES.verde;
  const [c0, c1] = GRADIENTES[tom];
  const baixo = CAIXA.y + CAIXA.altura;
  const contorno = (cor) => ({ fill: cor, stroke: cor, strokeWidth: ARREDONDAR, strokeLinejoin: 'round' });

  return (
    <Svg width={altura * PROPORCAO} height={altura} viewBox={`${CAIXA.x} ${CAIXA.y} ${CAIXA.largura} ${CAIXA.altura}`}>
      {/* ids por variante: na web os gradientes de todos os SVGs dividem o mesmo documento */}
      <Defs>
        <LinearGradient id={`verde-${tom}`} gradientUnits="userSpaceOnUse" x1={CAIXA.x} y1={baixo} x2={CAIXA.x + CAIXA.largura * 0.4} y2={CAIXA.y}>
          <Stop offset="0" stopColor={v0} />
          <Stop offset="0.45" stopColor={v1} />
          <Stop offset="1" stopColor={v2} />
        </LinearGradient>
        <LinearGradient id={`faixa-${tom}`} gradientUnits="userSpaceOnUse" x1="0" y1={CAIXA.y} x2="0" y2={baixo}>
          <Stop offset="0" stopColor={c0} />
          <Stop offset="1" stopColor={c1} />
        </LinearGradient>
      </Defs>
      {FAIXA.map((s, i) => (
        <Path key={i} d={caminho(s.pontos)} {...contorno(s.cor === 'verde' ? `url(#verde-${tom})` : `url(#faixa-${tom})`)} />
      ))}
      <Path d={caminho(SETA)} {...contorno(`url(#verde-${tom})`)} />
    </Svg>
  );
}

// Nome escrito: "WES" na cor do texto + "FIN" em verde.
export function NomeMarca({ tamanho = 16, clara = false }) {
  return (
    <Text className={`font-extrabold ${clara ? 'text-white' : 'text-tinta'}`} style={{ fontSize: tamanho, letterSpacing: tamanho * 0.12 }}>
      WES<Text className={clara ? 'text-white/80' : 'text-marca'}>FIN</Text>
    </Text>
  );
}

// Entrada da logo: o W vem da lateral como um raio, com rastro, e para no meio com um
// quique; depois o nome aparece. Uma vez por sessão do app em cada tela (`chave`).
// Com "reduzir movimento" ligado, já aparece parada.
const jaAnimou = new Set();

function useEntradaRaio(chave) {
  const animar = useRef(!jaAnimou.has(chave)).current;
  const fora = useRef(new Animated.Value(animar ? 1 : 0)).current; // 1 = fora da tela, 0 = no lugar
  const quique = useRef(new Animated.Value(animar ? 0 : 1)).current;
  const nome = useRef(new Animated.Value(animar ? 0 : 1)).current;

  useEffect(() => {
    if (!animar) return;
    jaAnimou.add(chave);
    const nativo = Platform.OS !== 'web';
    AccessibilityInfo.isReduceMotionEnabled?.()
      .catch(() => false)
      .then((reduzir) => {
        if (reduzir) {
          fora.setValue(0);
          quique.setValue(1);
          nome.setValue(1);
          return;
        }
        Animated.sequence([
          Animated.delay(200),
          // Curva de freada forte que termina exatamente no fim (Easing.exp deixava o rastro levemente visível).
          Animated.timing(fora, { toValue: 0, duration: 380, easing: Easing.bezier(0.16, 1, 0.3, 1), useNativeDriver: nativo }),
          Animated.parallel([
            Animated.spring(quique, { toValue: 1, friction: 3.5, tension: 180, useNativeDriver: nativo }),
            Animated.timing(nome, { toValue: 1, duration: 320, delay: 80, easing: Easing.out(Easing.cubic), useNativeDriver: nativo }),
          ]),
        ]).start();
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return { fora, quique, nome };
}

// O W em movimento: desliza de fora da tela (esquerda), inclinado, com dois traços de rastro.
function RaioW({ fora, quique, tamanho, corRastro, children }) {
  const { width } = useWindowDimensions();
  const rastro = (largura, topo, espessura) => (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute', right: tamanho * 0.6, top: topo, width: largura, height: espessura, borderRadius: espessura,
        backgroundColor: corRastro,
        opacity: fora.interpolate({ inputRange: [0, 0.04, 0.3, 1], outputRange: [0, 0.25, 0.85, 0.85] }),
      }}
    />
  );
  return (
    <Animated.View
      style={{
        transform: [
          { translateX: fora.interpolate({ inputRange: [0, 1], outputRange: [0, -width * 0.75] }) },
          { skewX: fora.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-18deg'] }) },
          { scale: quique.interpolate({ inputRange: [0, 1], outputRange: [1.25, 1] }) },
        ],
      }}
    >
      {rastro(tamanho * 2.4, tamanho * 0.3, Math.max(3, tamanho * 0.05))}
      {rastro(tamanho * 1.6, tamanho * 0.62, Math.max(2, tamanho * 0.035))}
      {children}
    </Animated.View>
  );
}

// Logo da faixa verde da tela inicial: selo + nome na mesma linha.
export function LogoAnimada({ tamanho = 30 }) {
  const { fora, quique, nome } = useEntradaRaio('inicio');
  return (
    <View className="flex-row items-center gap-2" accessibilityRole="header" accessibilityLabel="WESFIN">
      <RaioW fora={fora} quique={quique} tamanho={tamanho} corRastro="#ffffff">
        <Selo tamanho={tamanho} />
      </RaioW>
      <Animated.View
        style={{ opacity: nome, transform: [{ translateX: nome.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }] }}
      >
        <NomeMarca tamanho={tamanho / 2} clara />
      </Animated.View>
    </View>
  );
}

// Logo grande das telas de entrada (login): símbolo e, embaixo, o nome subindo.
export function MarcaAnimada({ altura = 80, chave = 'login' }) {
  const { fora, quique, nome } = useEntradaRaio(chave);
  return (
    <View className="items-center" accessibilityRole="header" accessibilityLabel="WESFIN">
      <RaioW fora={fora} quique={quique} tamanho={altura} corRastro="#2bb35f">
        <Marca altura={altura} />
      </RaioW>
      <Animated.View
        style={{ marginTop: altura * 0.2, opacity: nome, transform: [{ translateY: nome.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}
      >
        <NomeMarca tamanho={altura * 0.4} />
      </Animated.View>
    </View>
  );
}

// Selo: símbolo branco/verde sobre o fundo escuro do ícone do app (para fundos verdes).
export function Selo({ tamanho = 32 }) {
  return (
    <View className="items-center justify-center bg-[#0f1f15]" style={{ width: tamanho, height: tamanho, borderRadius: tamanho * 0.28 }}>
      <Marca altura={tamanho * 0.56} faixa="clara" />
    </View>
  );
}
