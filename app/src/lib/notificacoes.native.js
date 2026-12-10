import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { brl } from './formato';

// Android/iOS: notificações locais agendadas no próprio aparelho, a partir dos
// lembretes que vêm do banco (/lembretes). Não precisa de servidor de push.
// São refeitas toda vez que o app abre ou um lançamento muda.
export const temNotificacoes = true;
const HORA = 9; // avisos às 9h

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

async function permitido() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('lembretes', {
      name: 'Contas a vencer',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  const atual = await Notifications.getPermissionsAsync();
  if (atual.granted) return true;
  if (!atual.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

export async function cancelarLembretes() {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

// Um aviso na véspera e outro no dia do vencimento, às 9h (só os que ainda não passaram).
export async function agendarLembretes(itens) {
  if (!(await permitido())) return false;
  await cancelarLembretes();
  const agora = new Date();
  for (const l of itens) {
    if (l.atrasado) continue;
    const venc = new Date(l.vencimento);
    const avisos = [
      { dias: 1, titulo: `Vence amanhã: ${l.descricao}` },
      { dias: 0, titulo: `Vence hoje: ${l.descricao}` },
    ];
    for (const a of avisos) {
      const quando = new Date(venc.getFullYear(), venc.getMonth(), venc.getDate() - a.dias, HORA);
      if (quando <= agora) continue;
      await Notifications.scheduleNotificationAsync({
        content: { title: a.titulo, body: `${brl(l.valor)}${l.tipo === 'receber' ? ' a receber' : ''}` },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: quando, channelId: 'lembretes' },
      });
    }
  }
  return true;
}
