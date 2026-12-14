import { useWindowDimensions } from 'react-native';

// A partir desta largura o app usa o layout de computador (barra lateral e
// painel em grade). Abaixo dela fica igual ao celular.
export const LARGURA_COMPUTADOR = 1024;

export function useTelaLarga() {
  const { width } = useWindowDimensions();
  return width >= LARGURA_COMPUTADOR;
}
