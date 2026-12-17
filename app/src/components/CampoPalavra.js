import { Text, View } from 'react-native';
import { Campo } from './ui';

// Campo de palavra do treinamento da WESIA com o limite à vista: passar do limite mostra o
// erro e trava o botão (nada é cortado em silêncio). O servidor valida de novo, com a mesma regra.
export const LIMITE_PALAVRA = 100;
export const palavraValida = (t) => t.trim().length > 0 && t.trim().length <= LIMITE_PALAVRA;

export function CampoPalavra({ valor, aoMudar, rotulo = 'Palavra ou expressão', className = '', ...props }) {
  const n = valor.trim().length;
  const passou = n > LIMITE_PALAVRA;
  return (
    <View className={`gap-1 ${className}`}>
      <Campo rotulo={rotulo} value={valor} onChangeText={aoMudar} autoCapitalize="none" {...props} />
      <View className="flex-row justify-between gap-2">
        <Text className="flex-1 text-[11px] text-saida-texto">{passou ? `Passou ${n - LIMITE_PALAVRA} caractere${n - LIMITE_PALAVRA === 1 ? '' : 's'} do limite. Encurte antes de salvar.` : ''}</Text>
        <Text className={`text-[11px] ${passou ? 'font-semibold text-saida-texto' : 'text-tinta-mudo'}`}>{n}/{LIMITE_PALAVRA}</Text>
      </View>
    </View>
  );
}
