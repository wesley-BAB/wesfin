import { Redirect, Slot, usePathname } from 'expo-router';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Chat } from '../../components/Chat';
import { BarraLateral, Topo } from '../../components/Topo';
import { IconeWesia } from '../../components/Wesia';
import { useApp } from '../../contexto/AppContexto';
import { useTelaLarga } from '../../lib/tela';

// Área logada: topo com menu suspenso, conteúdo e o chat de registro rápido.
// A tela inicial tem o próprio topo (faixa verde), por isso fica sem a barra.
// No computador, a barra lateral fixa substitui o topo em todas as telas.
export default function LayoutApp() {
  const { usuario, carregando, setChatAberto } = useApp();
  const caminho = usePathname();
  const inicio = caminho === '/';
  const largo = useTelaLarga();

  if (carregando) {
    return (
      <View className="flex-1 items-center justify-center bg-fundo">
        <ActivityIndicator color="#1f7d3b" />
      </View>
    );
  }
  if (!usuario) return <Redirect href="/login" />;

  return (
    <View className={`flex-1 bg-fundo ${largo ? 'flex-row' : ''}`}>
      {largo ? <BarraLateral /> : inicio ? null : <Topo />}
      <View className="flex-1">
        <Slot />
      </View>

      {/* Registro rápido com a WESIA: flutuando no canto em todas as telas */}
      <Pressable
        onPress={() => setChatAberto(true)}
        accessibilityLabel="Registre rápido com WESIA"
        className="absolute bottom-6 right-5 h-16 w-16 items-center justify-center rounded-full bg-marca shadow-lg active:scale-95"
      >
        <IconeWesia tamanho={32} />
      </Pressable>

      <Chat />
    </View>
  );
}
