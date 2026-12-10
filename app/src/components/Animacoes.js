import { cssInterop } from 'nativewind';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, Text, View } from 'react-native';
import { MOEDAS } from '../lib/cambio';

// Efeitos da tela inicial. Com "reduzir movimento" ligado no aparelho, tudo
// aparece direto no lugar, sem animar.
const nativo = Platform.OS !== 'web';

// Animated.View não entende className por padrão no NativeWind: registra uma vez.
cssInterop(Animated.View, { className: 'style' });

export function useReduzirMovimento() {
  const [reduzir, setReduzir] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then(setReduzir).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduzir);
    return () => sub?.remove?.();
  }, []);
  return reduzir;
}

// Entra subindo e aparecendo, `atraso` ms depois de montar (para cascata).
export function Surgir({ atraso = 0, distancia = 18, children, style, className }) {
  const reduzir = useReduzirMovimento();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduzir) { v.setValue(1); return; }
    Animated.timing(v, { toValue: 1, duration: 520, delay: atraso, easing: Easing.bezier(0.16, 1, 0.3, 1), useNativeDriver: nativo }).start();
  }, [reduzir]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View
      className={className}
      style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distancia, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

// Número que conta até o valor (e anima de novo quando o valor muda).
export function NumeroAnimado({ valor, formatar, duracao = 900, className, style }) {
  const reduzir = useReduzirMovimento();
  const [mostrado, setMostrado] = useState(reduzir ? valor : 0);
  const anterior = useRef(0);
  useEffect(() => {
    if (valor === null || valor === undefined) return undefined;
    if (reduzir) { setMostrado(valor); anterior.current = valor; return undefined; }
    const de = anterior.current;
    const inicio = Date.now();
    let quadro;
    const passo = () => {
      const t = Math.min(1, (Date.now() - inicio) / duracao);
      const suave = 1 - (1 - t) ** 3; // desacelera no fim
      setMostrado(de + (valor - de) * suave);
      if (t < 1) quadro = requestAnimationFrame(passo);
      else anterior.current = valor;
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [valor, reduzir, duracao]);
  return <Text className={className} style={style}>{formatar(mostrado)}</Text>;
}

// Botão que afunda ao tocar e volta com mola.
export function Apertavel({ onPress, children, className, style, escala = 0.94, ...props }) {
  const v = useRef(new Animated.Value(1)).current;
  const ir = (para) => Animated.spring(v, { toValue: para, friction: 5, tension: 260, useNativeDriver: nativo }).start();
  return (
    <Pressable onPress={onPress} onPressIn={() => ir(escala)} onPressOut={() => ir(1)} {...props}>
      <Animated.View className={className} style={[style, { transform: [{ scale: v }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

// Barra de progresso que enche ao aparecer.
export function BarraAnimada({ pct, cor, className = 'h-2', atraso = 0, fundo = 'bg-tinta/10' }) {
  const reduzir = useReduzirMovimento();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const alvo = Math.max(0, Math.min(100, pct || 0));
    if (reduzir) { v.setValue(alvo); return; }
    Animated.timing(v, { toValue: alvo, duration: 900, delay: atraso, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [pct, reduzir]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View className={`overflow-hidden rounded-full ${fundo} ${className}`}>
      <Animated.View
        className="h-full rounded-full"
        style={{ backgroundColor: cor, width: v.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }}
      />
    </Animated.View>
  );
}

// Bolhas claras flutuando devagar atrás do conteúdo (faixa verde do topo).
export function Bolhas() {
  const reduzir = useReduzirMovimento();
  const bolhas = useRef([
    { tamanho: 220, topo: -70, lado: { right: -60 }, dx: -26, dy: 18, tempo: 7000, v: new Animated.Value(0) },
    { tamanho: 150, topo: 120, lado: { left: -50 }, dx: 30, dy: -16, tempo: 9000, v: new Animated.Value(0) },
    { tamanho: 90, topo: 40, lado: { left: '42%' }, dx: 18, dy: 22, tempo: 6000, v: new Animated.Value(0) },
  ]).current;
  useEffect(() => {
    if (reduzir) return undefined;
    const lacos = bolhas.map((b) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(b.v, { toValue: 1, duration: b.tempo, easing: Easing.inOut(Easing.sin), useNativeDriver: nativo }),
          Animated.timing(b.v, { toValue: 0, duration: b.tempo, easing: Easing.inOut(Easing.sin), useNativeDriver: nativo }),
        ]),
      ),
    );
    lacos.forEach((l) => l.start());
    return () => lacos.forEach((l) => l.stop());
  }, [reduzir]); // eslint-disable-line react-hooks/exhaustive-deps
  return bolhas.map((b, i) => (
    <Animated.View
      key={i}
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: b.topo,
        ...b.lado,
        width: b.tamanho,
        height: b.tamanho,
        borderRadius: b.tamanho / 2,
        backgroundColor: 'rgba(255,255,255,0.12)',
        transform: [
          { translateX: b.v.interpolate({ inputRange: [0, 1], outputRange: [0, b.dx] }) },
          { translateY: b.v.interpolate({ inputRange: [0, 1], outputRange: [0, b.dy] }) },
          { scale: b.v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) },
        ],
      }}
    />
  ));
}

// Selo redondo da moeda ($, €, R$).
export function SeloMoeda({ moeda, tamanho = 22 }) {
  const m = MOEDAS[moeda];
  return (
    <View className="items-center justify-center rounded-full" style={{ width: tamanho, height: tamanho, backgroundColor: m.cor }}>
      <Text className="font-bold text-white" style={{ fontSize: tamanho * (m.selo.length > 1 ? 0.36 : 0.5) }}>{m.selo}</Text>
    </View>
  );
}

// Ponto pulsando ("ao vivo").
export function Pulso({ cor = '#1baf7a', tamanho = 8 }) {
  const reduzir = useReduzirMovimento();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduzir) return undefined;
    const laco = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: nativo }));
    laco.start();
    return () => laco.stop();
  }, [reduzir]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View style={{ width: tamanho, height: tamanho }}>
      <Animated.View
        style={{
          position: 'absolute', width: tamanho, height: tamanho, borderRadius: tamanho, backgroundColor: cor,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }],
        }}
      />
      <Animated.View style={{ width: tamanho, height: tamanho, borderRadius: tamanho, backgroundColor: cor }} />
    </Animated.View>
  );
}
