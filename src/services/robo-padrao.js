// Conhecimento padrão da WESIA (o robô do registro rápido). A fonte de verdade é
// o banco (robo_palavras e robo_respostas, migração 005); isto só é usado se as
// tabelas não existirem ainda e pelos testes. Mantenha igual ao que a migração insere.

export const VOCABULARIO_PADRAO = {
  tipo_saida: ['saida', 'saidas', 's', 'gasto', 'gastei', 'gastar', 'despesa', 'paguei', 'pago', 'pagar', 'comprei', 'compra', '-'],
  tipo_entrada: ['entrada', 'entradas', 'e', 'receita', 'recebi', 'receber', 'ganho', 'ganhei', 'vendi', '+'],
  tipo_investimento: ['investimento', 'investimentos', 'investi', 'investir', 'invest', 'i', 'aporte', 'aportei', 'apliquei', 'aplicacao'],
  mensal: ['mensal', 'fixa', 'fixo'],
  pendente: ['pendente', 'apagar', 'areceber', 'a pagar', 'a receber'],
  ontem: ['ontem'],
  anteontem: ['anteontem'],
  hoje: ['hoje'],
  sim: ['sim', 's', 'ss', 'pode', 'claro', 'ok', 'confirmo', 'yes'],
  nao: ['nao', 'n', 'cancela', 'cancelar', 'no'],
  ajuda: ['ajuda', 'help', '?', 'oi', 'ola'],
  saldo: ['saldo', 'resumo'],
  // Pronomes e palavras a mais, tirados da frase antes de interpretar.
  ignorar: [
    'eu', 'me', 'mim', 'meu', 'minha', 'meus', 'minhas', 'voce', 'vc', 'ele', 'ela', 'eles', 'elas', 'a gente',
    'acabei', 'agora', 'ai', 'ne', 'entao', 'ja', 'so', 'foi', 'oi', 'ola', 'por favor', 'pfv', 'pf', 'wesia',
    'registra', 'registre', 'registrar', 'lanca', 'lance', 'lancar', 'anota', 'anote', 'anotar', 'coloca', 'coloque', 'colocar', 'bota', 'botar',
  ],
};

export const TEXTOS_PADRAO = {
  boas_vindas: 'Olá! Eu sou a WESIA, sua assistente do registro rápido.\nEscreva o lançamento como uma mensagem.\nSempre tipo + descrição + valor.\nEx.: "Saida Futebol 50" ou "Entrada Salário 3500".',
  sugestoes: 'Saida Futebol 50\nEntrada Salário 3500\nInvestimento Tesouro 500\nSaida Luz 180 mensal pendente\nsaldo',
  ajuda: [
    'Envie sempre tipo + descrição + valor:',
    '• Saida Futebol 50',
    '• Entrada Salário 3500',
    '• Investimento Tesouro 500',
    '• Saida Luz 180 mensal pendente  (conta mensal a pagar)',
    '• Saida Mercado 120,50 #Alimentação  (força a categoria)',
    '• Saida Pizza 60 ontem',
    'Comandos: "saldo" mostra o resumo do mês.',
  ].join('\n'),
  faltou: 'Faltou {itens}. Use tipo + descrição + valor, ex.: "Saida Futebol 50"',
  faltou_tipo: 'o tipo no início (saida, entrada ou investimento)',
  faltou_descricao: 'a descrição',
  faltou_valor: 'o valor',
  pergunta_categoria: 'A categoria "{categoria}" não existe nas suas categorias.\nDeseja criar a categoria e registrar o lançamento?',
  cancelado: 'Lançamento cancelado.',
  // Registro guiado (botões): quando a mensagem não é entendida e ao abrir o chat.
  guia_nao_entendi: 'Não consegui entender tudo. Vamos por partes?',
  guia_tipo: 'O que você quer registrar?',
  guia_valor: 'Qual o valor? Digite só o número, ex.: 50 ou 32,90',
  guia_valor_invalido: 'Não entendi o valor. Digite só o número, ex.: 50 ou 32,90',
  guia_categoria: 'Em qual categoria? Toque em uma ou digite o nome de uma nova.',
  guia_fim: 'Quer fazer outro lançamento?',
  // Palavras parecidas: pergunta e aviso de que aprendeu.
  pergunta_correcao: 'Não conheço todas essas palavras. Você quis dizer "{frase}"?',
  aprendi: 'Aprendi! Da próxima vez entendo {palavras}.',
};

// Descrição de cada texto, mostrada no /admin (a mesma da migração).
export const DESCRICOES_PADRAO = {
  guia_nao_entendi: 'Registro guiado: quando a mensagem não é entendida',
  guia_tipo: 'Registro guiado: pergunta do tipo (botões Gasto/Entrada/Investimento)',
  guia_valor: 'Registro guiado: pergunta do valor',
  guia_valor_invalido: 'Registro guiado: valor digitado não entendido',
  guia_categoria: 'Registro guiado: pergunta da categoria (botões)',
  guia_fim: 'Depois de registrar: botões Novo lançamento / Encerrar',
  pergunta_correcao: 'Palavra parecida com uma conhecida; {frase} = a mensagem corrigida',
  aprendi: 'Depois do Sim na correção; {palavras} = as palavras aprendidas',
};
