import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

// Formulário de cartão do Mercado Pago (Card Payment Brick), dentro do site.
// Os campos do cartão ficam em iframes do Mercado Pago: o número nunca passa
// pelo WESFIN. Ao enviar, o Brick devolve um token de uso único que vai para a API.
const SDK = 'https://sdk.mercadopago.com/js/v2';
let carregandoSdk = null;

function carregarSdk() {
  if (window.MercadoPago) return Promise.resolve();
  carregandoSdk ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SDK;
    s.onload = resolve;
    s.onerror = () => { carregandoSdk = null; reject(new Error('Não foi possível carregar o formulário do Mercado Pago')); };
    document.head.appendChild(s);
  });
  return carregandoSdk;
}

let proximo = 1;

export function CartaoMercadoPago({ publicKey, valor, email, escuro, aoEnviar }) {
  const id = useRef(`mp-cartao-${proximo++}`).current;
  const [estado, setEstado] = useState('carregando'); // carregando | pronto | erro
  const enviar = useRef(aoEnviar);
  enviar.current = aoEnviar;

  useEffect(() => {
    let brick = null;
    let ativo = true;
    setEstado('carregando');
    carregarSdk()
      .then(() => {
        if (!ativo) return null;
        const mp = new window.MercadoPago(publicKey, { locale: 'pt-BR' });
        return mp.bricks().create('cardPayment', id, {
          initialization: { amount: valor, payer: { email } },
          customization: {
            visual: { style: { theme: escuro ? 'dark' : 'default' }, texts: { formTitle: 'Cartão de crédito' } },
            // Assinatura: só crédito, sem parcelar.
            paymentMethods: { maxInstallments: 1, types: { excluded: ['debit_card', 'prepaid_card'] } },
          },
          callbacks: {
            onReady: () => ativo && setEstado('pronto'),
            onSubmit: (dados) => enviar.current(dados),
            onError: (e) => console.warn('[mercado pago]', e),
          },
        });
      })
      .then((b) => {
        if (!b) return;
        if (ativo) brick = b;
        else b.unmount();
      })
      .catch(() => ativo && setEstado('erro'));
    return () => {
      ativo = false;
      brick?.unmount();
    };
  }, [publicKey, valor, email, escuro, id]);

  return (
    <View>
      {estado === 'carregando' ? <ActivityIndicator color="#1f7d3b" className="py-6" /> : null}
      {estado === 'erro' ? (
        <Text className="py-4 text-sm text-saida-texto">Não foi possível carregar o formulário do cartão. Recarregue a página.</Text>
      ) : null}
      <View nativeID={id} />
    </View>
  );
}
