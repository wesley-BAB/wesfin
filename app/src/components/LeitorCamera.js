import { createElement, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Botao, Folha } from './ui';

// Web/PWA: lê QR Code do Pix e código de barras do boleto pela câmera, com o leitor
// nativo do navegador (BarcodeDetector: Chrome no Android, ChromeOS e macOS). Sem
// biblioteca extra. Onde não existe, a tela mostra só o campo para colar o código.

export const cameraDisponivel = () =>
  typeof window !== 'undefined' && 'BarcodeDetector' in window && Boolean(navigator.mediaDevices?.getUserMedia);

// Boleto: código de barras ITF com 44 números; Pix: texto que começa com 000201.
const codigoValido = (v) => /^000201/.test(v) || [44, 47, 48].includes(String(v).replace(/\D/g, '').length);

export function LeitorCamera({ aoLer, aoFechar }) {
  const video = useRef(null);
  const [erro, setErro] = useState('');
  const aoLerAtual = useRef(aoLer);
  aoLerAtual.current = aoLer;

  useEffect(() => {
    let fluxo = null;
    let parar = false;
    let timer = null;
    (async () => {
      try {
        const suportados = await window.BarcodeDetector.getSupportedFormats();
        const detector = new window.BarcodeDetector({ formats: ['qr_code', 'itf', 'code_128'].filter((f) => suportados.includes(f)) });
        fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (parar) return;
        video.current.srcObject = fluxo;
        await video.current.play();
        const ciclo = async () => {
          if (parar) return;
          try {
            const achado = (await detector.detect(video.current)).map((c) => c.rawValue).find(codigoValido);
            if (achado) { parar = true; aoLerAtual.current(achado); return; }
          } catch { /* quadro ruim: tenta o próximo */ }
          timer = setTimeout(ciclo, 250);
        };
        ciclo();
      } catch (e) {
        setErro(e?.name === 'NotAllowedError' ? 'Permita o uso da câmera para ler o código, ou feche e cole o código.' : 'Não consegui abrir a câmera neste aparelho. Feche e cole o código.');
      }
    })();
    return () => {
      parar = true;
      clearTimeout(timer);
      fluxo?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <Folha visivel aoFechar={aoFechar} titulo="Ler pela câmera">
      <Text className="text-sm text-tinta-2">Aponte para o QR Code do Pix ou para o código de barras do boleto (deitado, ocupando a largura).</Text>
      <View className="overflow-hidden rounded-2xl bg-black">
        {createElement('video', { ref: video, playsInline: true, muted: true, style: { width: '100%', height: 300, objectFit: 'cover', display: 'block' } })}
      </View>
      {erro ? <Text className="text-sm text-saida-texto">{erro}</Text> : <Text className="text-xs text-tinta-mudo">A imagem da câmera não é gravada nem enviada; só o código lido.</Text>}
      <Botao titulo="Fechar" variante="contorno" onPress={aoFechar} />
    </Folha>
  );
}
