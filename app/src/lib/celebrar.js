// Animação de "lançamento registrado" (components/Celebracao.js).
// Como em confirmar(): quem mostra é o host montado mais recentemente — o da raiz
// do app ou, com o chat aberto, o que fica dentro dele (um Modal cobre a raiz).
const hosts = [];

export function registrarHostCelebracao(mostrar) {
  hosts.push(mostrar);
  return () => {
    const i = hosts.lastIndexOf(mostrar);
    if (i >= 0) hosts.splice(i, 1);
  };
}

// tipo: 'entrada' | 'saida' | 'investimento'
export function celebrar(tipo) {
  hosts.at(-1)?.(tipo);
}
