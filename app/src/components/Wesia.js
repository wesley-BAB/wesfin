import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useCores } from '../lib/tema';

// WESIA: a assistente do registro rápido.
export const NOME_WESIA = 'WESIA';

// Olhos no desenho de 24x24 (centro e raio), animados por cima do SVG.
const OLHOS = [{ x: 9, y: 11.5 }, { x: 15, y: 11.5 }];
const RAIO_OLHO = 1.8;

// Ícone de robô (aceita nome de cor do tema ou hexadecimal, como Icone).
// Só os olhos piscam, de tempos em tempos; `piscar={false}` deixa parado.
// Com "reduzir movimento" ligado no aparelho, também fica parado.
export function IconeWesia({ tamanho = 22, cor = '#ffffff', piscar = true }) {
  const cores = useCores();
  const tinta = cores[cor] ?? cor;
  const olho = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!piscar) return undefined;
    const nativo = Platform.OS !== 'web';
    const fechar = (duracao) => Animated.timing(olho, { toValue: 0.1, duration: duracao, easing: Easing.in(Easing.quad), useNativeDriver: nativo });
    const abrir = (duracao) => Animated.timing(olho, { toValue: 1, duration: duracao, easing: Easing.out(Easing.quad), useNativeDriver: nativo });
    // Pisca, espera, pisca duas vezes seguidas, espera...
    const laco = Animated.loop(
      Animated.sequence([
        Animated.delay(2200),
        fechar(70), abrir(110),
        Animated.delay(2600),
        fechar(60), abrir(90), Animated.delay(90), fechar(60), abrir(110),
      ]),
    );
    let ativo = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .catch(() => false)
      .then((reduzir) => {
        if (ativo && !reduzir) laco.start();
      });
    return () => {
      ativo = false;
      laco.stop();
    };
  }, [piscar, olho]);

  const escala = tamanho / 24;
  const diametro = RAIO_OLHO * 2 * escala;
  return (
    <View style={{ width: tamanho, height: tamanho }}>
      <Svg width={tamanho} height={tamanho} viewBox="0 0 24 24">
        {/* antena */}
        <Line x1={12} y1={2.6} x2={12} y2={5} stroke={tinta} strokeWidth={1.8} strokeLinecap="round" />
        <Circle cx={12} cy={2.2} r={1.4} fill={tinta} />
        {/* cabeça */}
        <Rect x={4} y={5} width={16} height={14.5} rx={4.2} stroke={tinta} strokeWidth={1.9} fill="none" />
        {/* orelhas */}
        <Rect x={1.3} y={10} width={2} height={4.5} rx={1} fill={tinta} />
        <Rect x={20.7} y={10} width={2} height={4.5} rx={1} fill={tinta} />
        {/* sorriso */}
        <Path d="M9 15.6 Q12 17.9 15 15.6" stroke={tinta} strokeWidth={1.6} strokeLinecap="round" fill="none" />
      </Svg>
      {OLHOS.map((o) => (
        <Animated.View
          key={o.x}
          style={{
            position: 'absolute',
            left: (o.x - RAIO_OLHO) * escala,
            top: (o.y - RAIO_OLHO) * escala,
            width: diametro,
            height: diametro,
            borderRadius: diametro / 2,
            backgroundColor: tinta,
            transform: [{ scaleY: olho }],
          }}
        />
      ))}
    </View>
  );
}

// Avatar redondo com a bolinha verde de "online", como nos mensageiros.
export function AvatarWesia({ tamanho = 40, online = true }) {
  const bolinha = Math.round(tamanho * 0.3);
  return (
    <View style={{ width: tamanho, height: tamanho }}>
      <View className="flex-1 items-center justify-center rounded-full bg-[#0f1f15]">
        <IconeWesia tamanho={tamanho * 0.58} cor="#6cc24a" />
      </View>
      {online ? (
        <View
          className="absolute rounded-full border-2 border-zap-escuro bg-[#4be07a]"
          style={{ width: bolinha, height: bolinha, right: -1, bottom: -1 }}
        />
      ) : null}
    </View>
  );
}
