import '../../global.css';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { HostCelebracao } from '../components/Celebracao';
import { HostConfirmacao } from '../components/Confirmacao';
import { AppProvider, useApp } from '../contexto/AppContexto';
import { registrarServiceWorker } from '../lib/compartilhado';
import { useCores } from '../lib/tema';

// Web: página em português e sem tradução automática do navegador (no build isso já
// vem no index.html, ver scripts/ajustar-html.mjs; aqui cobre o `expo start`).
if (typeof document !== 'undefined') {
  document.documentElement.lang = 'pt-BR';
  document.documentElement.setAttribute('translate', 'no');
}
// Web/PWA: service worker que recebe o "Compartilhar com o WESFIN" (no celular não faz nada).
registrarServiceWorker();

function Aviso() {
  const { aviso } = useApp();
  if (!aviso) return null;
  return (
    <View pointerEvents="none" className="absolute bottom-24 left-0 right-0 items-center px-4">
      <View className="rounded-2xl bg-tinta px-5 py-3 shadow-lg">
        <Text className="text-sm text-fundo">{aviso}</Text>
      </View>
    </View>
  );
}

function Telas() {
  const { tema } = useApp();
  const cores = useCores();
  return (
    <>
      <StatusBar style={tema === 'escuro' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: cores.fundo } }} />
      <Aviso />
      <HostCelebracao />
      <HostConfirmacao />
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Telas />
      </AppProvider>
    </SafeAreaProvider>
  );
}
