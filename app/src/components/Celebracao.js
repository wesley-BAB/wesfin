import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { registrarHostCelebracao } from '../lib/celebrar';

// Animação rápida de tela inteira quando um lançamento é registrado:
//   entrada: fundo verde, moedas subindo
//   saída: fundo vermelho, moedas caindo
//   investimento: fundo azul, seta subindo como um raio
// Não bloqueia toques (pointerEvents none). Com "reduzir movimento" ligado no
// aparelho, mostra só o fundo colorido.
const FUNDO = { entrada: '#1baf7a', saida: '#e34948', investimento: '#2a78d6' };
const DURACAO = 1300;
const nativo = Platform.OS !== 'web';

export function HostCelebracao() {
  const [atual, setAtual] = useState(null);
  const [semMovimento, setSemMovimento] = useState(false);

  useEffect(() => registrarHostCelebracao((tipo) => setAtual({ tipo, id: Date.now() })), []);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then(setSemMovimento).catch(() => {});
  }, []);

  if (!atual || !FUNDO[atual.tipo]) return null;
  return <Celebracao key={atual.id} tipo={atual.tipo} semMovimento={semMovimento} aoTerminar={() => setAtual(null)} />;
}

function Celebracao({ tipo, semMovimento, aoTerminar }) {
  const { width, height } = useWindowDimensions();
  const fundo = useRef(new Animated.Value(0)).current;
  const progresso = useRef(new Animated.Value(0)).current;

  // Moedas: posição, tamanho e atraso sorteados uma vez por animação.
  const moedas = useMemo(
    () => Array.from({ length: 16 }, () => ({
      x: Math.random() * Math.max(width - 44, 1),
      tamanho: 26 + Math.random() * 18,
      atraso: Math.random() * 0.35,
      giro: (Math.random() > 0.5 ? 1 : -1) * (180 + Math.random() * 360),
    })),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    Animated.parallel([
      Animated.sequence([
        Animated.timing(fundo, { toValue: 1, duration: 150, useNativeDriver: nativo }),
        Animated.delay(DURACAO - 550),
        Animated.timing(fundo, { toValue: 0, duration: 400, useNativeDriver: nativo }),
      ]),
      Animated.timing(progresso, { toValue: 1, duration: DURACAO, easing: Easing.linear, useNativeDriver: nativo }),
    ]).start(aoTerminar);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, overflow: 'hidden' }}>
      <Animated.View
        style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: FUNDO[tipo],
          opacity: fundo.interpolate({ inputRange: [0, 1], outputRange: [0, 0.82] }),
        }}
      />
      {semMovimento ? null : tipo === 'investimento' ? (
        <Raio progresso={progresso} width={width} height={height} />
      ) : (
        moedas.map((m, i) => <Moeda key={i} moeda={m} progresso={progresso} subindo={tipo === 'entrada'} height={height} />)
      )}
    </View>
  );
}

function Moeda({ moeda, progresso, subindo, height }) {
  const { x, tamanho, atraso, giro } = moeda;
  // Cada moeda anda na sua fatia do tempo (começa depois do atraso).
  const t = progresso.interpolate({ inputRange: [0, atraso, 1], outputRange: [0, 0, 1], extrapolate: 'clamp' });
  const inicio = subindo ? height + 40 : -tamanho - 40;
  const fim = subindo ? -tamanho - 40 : height + 40;
  const curva = subindo ? Easing.out(Easing.quad) : Easing.in(Easing.quad); // subir desacelerando, cair acelerando
  const y = t.interpolate({ inputRange: [0, 1], outputRange: [inicio, fim], easing: curva });

  return (
    <Animated.View
      style={{
        position: 'absolute', left: x, top: 0, width: tamanho, height: tamanho, borderRadius: tamanho / 2,
        backgroundColor: '#f6c945', borderWidth: 2, borderColor: '#d4a017',
        alignItems: 'center', justifyContent: 'center',
        transform: [{ translateY: y }, { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${giro}deg`] }) }],
      }}
    >
      <Text style={{ color: '#8a5d00', fontWeight: '800', fontSize: tamanho * 0.5, lineHeight: tamanho * 0.62 }}>$</Text>
    </Animated.View>
  );
}

// Seta em zigue-zague (raio) que cruza a tela de baixo à esquerda para cima à direita.
function Raio({ progresso, width, height }) {
  const tamanho = Math.min(width, height) * 0.55;
  const t = progresso.interpolate({ inputRange: [0, 0.1, 0.75, 1], outputRange: [0, 0, 1, 1], extrapolate: 'clamp' });
  const x = t.interpolate({ inputRange: [0, 1], outputRange: [-tamanho, width], easing: Easing.inOut(Easing.cubic) });
  const y = t.interpolate({ inputRange: [0, 1], outputRange: [height, -tamanho], easing: Easing.inOut(Easing.cubic) });
  const escala = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.6, 1.15, 0.9] });
  const clarao = progresso.interpolate({ inputRange: [0, 0.3, 0.42, 0.6, 1], outputRange: [0, 0, 0.45, 0, 0] });

  return (
    <>
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#ffffff', opacity: clarao }} />
      <Animated.View style={{ position: 'absolute', left: 0, top: 0, width: tamanho, height: tamanho, transform: [{ translateX: x }, { translateY: y }, { scale: escala }] }}>
        <Svg width={tamanho} height={tamanho} viewBox="0 0 100 100">
          {/* rastro do raio */}
          <Path d="M4 96 L34 60 L48 72 L80 30" stroke="#ffffff" strokeOpacity={0.35} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Path d="M4 96 L34 60 L48 72 L80 30" stroke="#ffffff" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          {/* ponta da seta */}
          <Path d="M66 22 L96 4 L88 38 Z" fill="#ffffff" />
        </Svg>
      </Animated.View>
    </>
  );
}
