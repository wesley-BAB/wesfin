// Conhecimento padrão da WESIA (o robô do registro rápido). A fonte de verdade é
// o banco (robo_palavras e robo_respostas, migração 005); isto só é usado se as
// tabelas não existirem ainda e pelos testes. Mantenha igual ao que a migração insere.

export const VOCABULARIO_PADRAO = {
  tipo_saida: ['saida', 'saidas', 's', 'gasto', 'gastos', 'gastei', 'gastar', 'despesa', 'despesas', 'paguei', 'pago', 'pagar', 'comprei', 'compra', '-'],
  tipo_entrada: ['entrada', 'entradas', 'e', 'receita', 'receitas', 'recebi', 'receber', 'ganho', 'ganhos', 'ganhei', 'vendi', '+'],
  tipo_investimento: ['investimento', 'investimentos', 'investi', 'investir', 'invest', 'i', 'aporte', 'aportei', 'apliquei', 'aplicacao', 'guardei', 'guardar', 'reservei', 'poupei'],
  mensal: ['mensal', 'fixa', 'fixo'],
  pendente: ['pendente', 'apagar', 'areceber', 'a pagar', 'a receber'],
  ontem: ['ontem'],
  anteontem: ['anteontem'],
  hoje: ['hoje'],
  sim: ['sim', 's', 'ss', 'pode', 'claro', 'ok', 'confirmo', 'yes'],
  nao: ['nao', 'n', 'cancela', 'cancelar', 'no'],
  ajuda: ['ajuda', 'help', '?', 'oi', 'ola'],
  saldo: ['saldo', 'resumo'],
  // Consultas: "gerar relatório de dezembro", "relatório anual", "mostrar entradas de dezembro".
  relatorio: ['relatorio', 'relatorios', 'resumo', 'balanco', 'extrato', 'fechamento'],
  listar: ['mostrar', 'mostra', 'mostre', 'listar', 'lista', 'liste', 'ver', 'veja', 'quais', 'exibir', 'exibe', 'consultar', 'consulta'],
  ano_passado: ['ano passado', 'ultimo ano'],
  periodo_ano: ['anual', 'ano', 'este ano', 'esse ano', 'ano todo'],
  mes_atual: ['este mes', 'esse mes', 'mes atual', 'mensal'],
  mes_passado: ['mes passado', 'ultimo mes'],
  mes_01: ['janeiro', 'jan'],
  mes_02: ['fevereiro', 'fev'],
  mes_03: ['marco', 'mar'],
  mes_04: ['abril', 'abr'],
  mes_05: ['maio', 'mai'],
  mes_06: ['junho', 'jun'],
  mes_07: ['julho', 'jul'],
  mes_08: ['agosto', 'ago'],
  mes_09: ['setembro', 'set'],
  mes_10: ['outubro', 'out'],
  mes_11: ['novembro', 'nov'],
  mes_12: ['dezembro', 'dez'],
  // Cartão e parcelas no meio da frase ("gastei 300 celular no nubank em 3x").
  cartao: ['cartao', 'credito', 'cartao de credito'],
  parcelas: ['x', 'vezes', 'vez', 'parcelas', 'parcela', 'parcelado', 'parcelada'],
  // Comandos (mensagem inteira).
  fatura: ['fatura', 'faturas', 'cartoes', 'meus cartoes', 'limite'],
  metas: ['metas', 'meta', 'objetivos'],
  cotacao: ['dolar', 'euro', 'cotacao', 'cotacoes', 'cambio', 'dolar hoje', 'euro hoje'],
  // Previsão e alertas (migração 018). posso_gastar é o começo da frase, seguido do valor.
  previsao: ['como vou fechar o mes', 'como vai fechar o mes', 'como fecho o mes', 'como termina o mes', 'previsao', 'previsao do mes', 'fechamento do mes', 'vou fechar no azul', 'vou fechar no vermelho'],
  gasto_diario: ['quanto posso gastar por dia', 'quanto posso gastar hoje', 'quanto posso gastar', 'quanto da pra gastar por dia', 'quanto da para gastar por dia', 'gasto diario', 'limite diario', 'quanto posso gastar por dia ate o fim do mes'],
  posso_gastar: ['posso gastar', 'da pra gastar', 'da para gastar', 'consigo gastar', 'posso comprar'],
  fatura_alta: ['minha fatura esta alta', 'minha fatura ta alta', 'a fatura esta alta', 'a fatura ta alta', 'fatura esta alta', 'fatura alta', 'como esta minha fatura', 'como esta a fatura', 'minhas faturas estao altas'],
  meta_ritmo: ['vou bater minha meta', 'vou bater a meta', 'vou bater minhas metas', 'vou bater as metas', 'vou atingir minha meta', 'vou conseguir bater a meta', 'quando bato minha meta', 'ritmo das metas', 'previsao das metas'],
  alertas: ['alertas', 'alerta', 'avisos', 'tem algum alerta', 'algum alerta', 'meus alertas'],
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
  // Consultas (relatório do mês/ano e lista por tipo).
  relatorio_titulo: 'Relatório de {periodo}',
  lista_titulo: '{tipo} de {periodo}',
  consulta_vazia: 'Nenhum lançamento em {periodo}.',
  // Cartões, metas e lembretes.
  cartao_qual: 'Em qual cartão? Diga o nome junto, ex.: "{exemplo}". Seus cartões: {cartoes}.',
  sem_cartao: 'Você ainda não tem cartão cadastrado. Cadastre em Cartões, no menu, e me mande de novo.',
  sem_metas: 'Nenhuma meta ainda. Crie em Metas, no menu.',
  lembrete_inicio: 'Fique de olho:\n{itens}',
  escolher_categoria: 'Tudo bem, não vou criar a categoria. Quer usar uma das suas? Toque em uma delas ou em Cancelar.',
  // Confiança média, frase ambígua ou leitura sugerida pelo LLM: confirma antes de gravar.
  confirmar_lancamento: 'Entendi {lancamento}. Confirma?',
  // Conflito ou dúvida explicada (fase 3) e gasto fora do padrão (fase 7).
  duvida_conflito: 'Fiquei em dúvida: {duvida}. Não gravei nada. Entendi {lancamento}. Está certo?',
  fora_do_padrao: 'Esse gasto está muito acima do seu padrão em {categoria} (média de {media}). Entendi {lancamento}. Confirmo mesmo assim?',
  // Plano grátis.
  limite_wesia: 'Você usou os {limite} comandos grátis da WESIA deste mês.\nCom o WESIA Plus ela fica ilimitada, por texto e voz. Enquanto isso, dá para lançar normalmente pela tela de Registros. Seus comandos grátis voltam em {renova}.',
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
  relatorio_titulo: 'Título do relatório ("gerar relatório de dezembro", "relatório anual"); {periodo} = mês ou ano',
  lista_titulo: 'Título da lista ("mostrar entradas de dezembro"); {tipo} = Entradas/Gastos/Investimentos/Lançamentos',
  consulta_vazia: 'Relatório ou lista sem nenhum lançamento no período',
  cartao_qual: 'Disse "cartão" sem dizer qual, e há mais de um; {exemplo} e {cartoes}',
  sem_cartao: 'Disse "cartão" sem nenhum cartão cadastrado',
  sem_metas: 'Comando "metas" sem nenhuma meta',
  lembrete_inicio: 'Ao abrir o chat, se há contas ou faturas vencendo; {itens} = a lista',
  escolher_categoria: 'Depois do Não a criar a categoria: oferece as categorias existentes (botões)',
  limite_wesia: 'Plano grátis sem comandos da WESIA no mês; {limite} e {renova} (data)',
  confirmar_lancamento: 'Confiança média ou frase ambígua: confirma antes de gravar; {lancamento} = "saída de R$ 400,00 em Mercado"',
  duvida_conflito: 'Conflito na frase (dois tipos, palavra que costuma errar, classificador discordando); {duvida} e {lancamento}',
  fora_do_padrao: 'Valor muito acima da média da categoria; {categoria}, {media} e {lancamento}',
};
