import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View } from 'react-native';
import { useCores } from '../lib/tema';

// WESIA: a assistente do registro rápido.
export const NOME_WESIA = 'WESIA';

// Ícone de robô (aceita nome de cor do tema ou hexadecimal, como Icone).
// Fica sempre piscando, como uma luz de "ligada"; `piscar={false}` deixa parado.
// Com "reduzir movimento" ligado no aparelho, também fica parado.
export function IconeWesia({ tamanho = 22, cor = '#ffffff', piscar = true }) {
  const cores = useCores();
  const brilho = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!piscar) return undefined;
    const nativo = Platform.OS !== 'web';
    const laco = Animated.loop(
      Animated.sequence([
        Animated.timing(brilho, { toValue: 0.3, duration: 550, easing: Easing.inOut(Easing.quad), useNativeDriver: nativo }),
        Animated.timing(brilho, { toValue: 1, duration: 550, easing: Easing.inOut(Easing.quad), useNativeDriver: nativo }),
        Animated.delay(500),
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
  }, [piscar, brilho]);

  return (
    <Animated.View style={{ opacity: brilho }}>
      <MaterialCommunityIcons name="robot-happy-outline" size={tamanho} color={cores[cor] ?? cor} />
    </Animated.View>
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
