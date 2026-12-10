// Moedas da calculadora de câmbio (tela Câmbio e atalho da tela inicial).
// Selo com o símbolo em vez de bandeira: emoji de bandeira não aparece no Windows.
export const MOEDAS = {
  USD: { nome: 'Dólar', simbolo: 'US$', selo: '$', cor: '#1baf7a' },
  EUR: { nome: 'Euro', simbolo: '€', selo: '€', cor: '#2a78d6' },
  BRL: { nome: 'Real', simbolo: 'R$', selo: 'R$', cor: '#2bb35f' },
};

export const dinheiro = (v, moeda = 'BRL', casas = 2) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: moeda, minimumFractionDigits: casas, maximumFractionDigits: casas });

export const pctTexto = (n) => `${Math.abs(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
