import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Apertavel } from './Animacoes';
import { Icone } from './ui';

// Convite para o WESIA Plus onde um recurso é só do plano pago.
export function ConvitePlus({ titulo, texto, botao = 'Conhecer o WESIA Plus' }) {
  return (
    <View className="gap-3 overflow-hidden rounded-3xl border border-marca/30 bg-marca-claro p-5">
      <View className="flex-row items-center gap-2">
        <View className="h-8 w-8 items-center justify-center rounded-full bg-marca">
          <Icone nome="lock" tamanho={15} cor="#ffffff" />
        </View>
        <Text className="flex-1 text-base font-bold text-marca-texto">{titulo}</Text>
      </View>
      <Text className="text-sm leading-5 text-tinta-2">{texto}</Text>
      <Apertavel onPress={() => router.push('/assinatura')} className="flex-row items-center gap-2 self-start rounded-full bg-marca px-4 py-2.5">
        <Icone nome="zap" tamanho={15} cor="#ffffff" />
        <Text className="text-sm font-semibold text-white">{botao}</Text>
      </Apertavel>
    </View>
  );
}
