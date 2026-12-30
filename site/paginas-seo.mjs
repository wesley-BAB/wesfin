// Páginas públicas de intenção e calculadoras (rodada SEO 2).
// Conteúdo editorial próprio, sem promessa de posição no Google e sem
// inventar recurso: os exemplos refletem o que o WESFIN/WESIA já fazem.

export const PUBLICADO_SEO2 = '2026-12-30';

export const PAGINAS_INTENCAO = [
  {
    slug: 'app-para-controlar-gastos-pelo-celular',
    titulo: 'App para controlar gastos pelo celular sem planilha',
    descricao: 'Controle gastos pelo celular registrando por texto ou voz, acompanhando categorias, cartões, faturas, contas e metas no WESFIN. Comece grátis.',
    resumo: 'O celular está na mão na hora da compra. O WESFIN transforma esse momento em um registro de poucos segundos, sem abrir planilha nem conectar o banco.',
    exemplos: ['gastei 52 no mercado', 'recebi 3500 de salário', 'luz 180 mensal a pagar', 'saldo'],
    secoes: [
      ['Por que o registro precisa acontecer na hora', [
        'A maior parte dos controles de gastos falha por atraso, não por falta de gráficos. Quando a anotação fica para a noite ou para o fim de semana, entram só os valores grandes e somem delivery, transporte, farmácia e compras pequenas. No fim do mês, a soma não fecha e a pessoa conclui que “não sabe para onde o dinheiro foi”.',
        'Um app de celular resolve esse ponto quando o caminho é curto: abrir, dizer o que aconteceu e voltar para a vida. No WESFIN, a WESIA recebe frases naturais por texto ou voz e organiza categoria, tipo de lançamento e, quando houver, cartão e parcelas.',
      ]],
      ['O que acompanhar além da lista de gastos', [
        'Anotar é só o começo. Para decidir, você precisa enxergar saldo livre, gastos por categoria, contas que ainda vencem, faturas em aberto e progresso das metas. Esses números precisam estar juntos, porque uma compra no cartão, uma conta fixa e uma meta disputam a mesma renda.',
        'Também ajuda separar contas pessoais, casa e empresa quando a rotina pede. Assim, o gasto do mercado da casa não se mistura com uma despesa de trabalho, e cada visão mostra o total certo.',
      ]],
      ['Um começo simples de sete dias', [
        'Não tente reconstruir o ano inteiro. Comece hoje, registre tudo por sete dias e revise as categorias no fim da semana. Depois cadastre contas recorrentes e cartões com fechamento e vencimento. Esse diagnóstico curto já mostra onde o dinheiro escapa e cria o hábito sem virar uma segunda jornada.',
      ]],
    ],
    faq: [
      ['Preciso conectar minha conta bancária?', 'Não. O WESFIN não pede senha de banco nem acessa sua conta. Você registra entradas, gastos, cartões e metas manualmente ou conversando com a WESIA.'],
      ['Funciona no navegador do celular?', 'Sim. Você entra com a conta Google e usa no navegador do celular ou do computador, sem depender de uma planilha aberta em outro aparelho.'],
      ['O plano grátis serve para começar?', 'Sim. Ele permite lançamentos pela tela, cartões, faturas, metas, gráficos e uma quantidade mensal de comandos da WESIA. O Plus amplia a assistente e libera conta compartilhada.'],
    ],
    relacionados: [
      ['/guias/como-controlar-gastos-mensais/', 'Como controlar os gastos mensais em 5 passos'],
      ['/controle-financeiro-por-voz/', 'Controle financeiro por voz: anotar gastos falando'],
      ['/calculadoras/regra-50-30-20/', 'Calculadora da regra 50-30-20'],
    ],
  },
  {
    slug: 'app-financeiro-para-casal',
    titulo: 'App financeiro para casal: contas da casa sem confusão',
    descricao: 'Organize as finanças do casal com lançamentos compartilhados, contas da casa, faturas e metas comuns no WESFIN com a WESIA.',
    resumo: 'Quando os dois enxergam os mesmos números, a conversa muda: sai a cobrança de memória e entra o combinado sobre contas, faturas e objetivos.',
    exemplos: ['mercado 430', 'aluguel 1800 mensal a pagar', 'guardei 300 viagem', 'faturas'],
    secoes: [
      ['O problema não é só dividir, é enxergar junto', [
        'Casais costumam misturar três coisas: despesas da casa, gastos pessoais e objetivos comuns. Se tudo fica em contas, cartões e anotações separadas, ninguém sabe quanto já foi comprometido no mês. A fatura chega, uma conta vence e a discussão começa porque cada um estava olhando uma parte diferente da realidade.',
        'Um app financeiro para casal precisa deixar claro o que é comum, o que é pessoal e quanto falta para as metas. No WESFIN Plus, a conta pode ser compartilhada com outro Gmail; os dois lançam e acompanham os mesmos saldos, categorias, cartões e objetivos.',
      ]],
      ['Modelos de divisão que funcionam', [
        'Não existe um único modelo certo. Alguns casais juntam tudo; outros dividem proporcionalmente à renda; outros mantêm o dinheiro pessoal separado e contribuem para uma conta da casa. O importante é registrar o combinado e revisar quando renda ou despesas mudarem.',
        'Separar uma conta “Casa” das contas pessoais ajuda nos três modelos. Mercado, aluguel, condomínio, energia, internet e filhos ficam visíveis para os dois, enquanto gastos pessoais não precisam virar pauta da reunião do mês.',
      ]],
      ['Uma reunião curta, com números na tela', [
        'Uma conversa mensal de quinze minutos basta para olhar categorias, faturas futuras e metas. Em vez de perguntar “quem gastou mais?”, o casal decide o que ajustar: limite de delivery, valor da reserva, próxima viagem ou uma parcela que está pesando.',
        'Como cada lançamento pode ser feito por texto ou voz, registrar na hora fica mais fácil para os dois. Isso reduz o esquecimento e evita que um só vire o “contador oficial” da casa.',
      ]],
    ],
    faq: [
      ['Os dois precisam usar a mesma senha?', 'Não. O compartilhamento é feito com outro Gmail, e cada pessoa entra com a própria conta Google.'],
      ['Dá para separar casa e gastos pessoais?', 'Sim. Você pode manter contas separadas para casa, pessoal ou empresa e acompanhar cada visão sem misturar os totais.'],
      ['A conta compartilhada é gratuita?', 'A conta compartilhada faz parte do WESIA Plus. O plano grátis permite começar o controle individual e conhecer o app antes de assinar.'],
    ],
    relacionados: [
      ['/guias/controle-financeiro-casal/', 'Controle financeiro a dois: modelos de divisão'],
      ['/calculadoras/reserva-de-emergencia/', 'Calculadora de reserva de emergência'],
      ['/calculadoras/meta-mensal/', 'Calculadora de meta mensal'],
    ],
  },
  {
    slug: 'controle-financeiro-por-voz',
    titulo: 'Controle financeiro por voz: anote gastos falando',
    descricao: 'Anote gastos falando ou escrevendo frases simples para a WESIA e acompanhe saldo, faturas, categorias e metas no WESFIN.',
    resumo: 'Falar “gastei 30 no Uber” é mais rápido do que preencher formulário. A WESIA transforma a frase em lançamento organizado.',
    exemplos: ['gastei 30 no uber', 'celular 1200 no nubank em 10x', 'guardei 200 reserva', 'relatório do mês'],
    secoes: [
      ['Menos formulário, mais constância', [
        'Formulários com valor, data, categoria, conta e observação parecem completos, mas criam atrito. Na rua, no mercado ou saindo do restaurante, quase ninguém quer tocar em seis campos. A voz reduz o registro a uma frase e aumenta a chance de o gasto entrar no controle no momento certo.',
        'No WESFIN, você também pode escrever. Isso importa porque nem sempre dá para falar em voz alta. O objetivo não é obrigar um jeito único, e sim oferecer o caminho mais curto para cada situação.',
      ]],
      ['O que a WESIA entende da frase', [
        'A assistente interpreta valor, descrição e contexto. Em uma compra parcelada no cartão, ela cria as parcelas e coloca cada uma na fatura correspondente ao fechamento cadastrado. Em contas recorrentes, a frase pode indicar repetição mensal e vencimento. Em metas, o valor guardado entra ligado ao objetivo.',
        'Ela também responde consultas como saldo, faturas, metas e relatório. Assim, a conversa serve tanto para registrar quanto para conferir rapidamente como está o mês.',
      ]],
      ['Voz não elimina a revisão', [
        'Controle financeiro continua pedindo uma revisão curta por semana. É nela que você percebe categoria errada, assinatura esquecida ou limite estourado. A diferença é que revisar lançamentos já registrados é muito mais fácil do que tentar lembrar tudo no fim do mês.',
        'Se uma frase for ambígua, vale confirmar valor e categoria antes de seguir. A tecnologia deve reduzir trabalho, não esconder decisão importante atrás de um registro automático.',
      ]],
    ],
    faq: [
      ['Preciso falar de um jeito robótico?', 'Não. Frases como “gastei 52 no mercado” e “recebi 3500 de salário” são o uso esperado. Também é possível digitar quando falar não for conveniente.'],
      ['A WESIA registra compra parcelada?', 'Sim. Ao informar valor, cartão e número de parcelas, ela distribui as parcelas pelas faturas conforme o fechamento cadastrado.'],
      ['Ela acessa meu banco para confirmar o gasto?', 'Não. O registro é feito a partir do que você informa; o WESFIN não pede senha bancária nem conecta sua conta.'],
    ],
    relacionados: [
      ['/app-para-controlar-gastos-pelo-celular/', 'App para controlar gastos pelo celular'],
      ['/controlar-fatura-do-cartao-pelo-app/', 'Controlar a fatura do cartão pelo app'],
      ['/guias/como-controlar-gastos-mensais/', 'Guia para controlar os gastos mensais'],
    ],
  },
  {
    slug: 'alternativa-a-planilha-de-gastos',
    titulo: 'Alternativa à planilha de gastos: controle sem fórmulas',
    descricao: 'Troque a planilha de gastos por um app com registro por texto e voz, categorias, faturas, parcelas, contas e metas calculados automaticamente.',
    resumo: 'Planilha é flexível, mas exige manutenção. Se o registro atrasa e as fórmulas quebram, um app pode manter o controle vivo com menos esforço.',
    exemplos: ['gastei 85 na farmácia', 'internet 119 mensal a pagar', 'meta viagem', 'relatório de dezembro'],
    secoes: [
      ['Quando a planilha começa a atrapalhar', [
        'A planilha funciona bem para quem gosta de montar análises e tem disciplina para atualizar. O problema aparece no celular: abrir o arquivo, achar a linha certa, digitar valor e categoria e ainda lembrar de ajustar fórmulas. Parcelas, fechamento de cartão e contas recorrentes viram trabalho manual.',
        'Com o tempo, surgem abas duplicadas, categorias inconsistentes e meses incompletos. O arquivo continua existindo, mas deixa de responder à pergunta principal: quanto ainda posso gastar sem comprometer o mês?',
      ]],
      ['O que um app automatiza de verdade', [
        'Um aplicativo de finanças já nasce com categorias, relatórios, recorrências, cartões e metas. No WESFIN, a WESIA registra por texto ou voz, compras parceladas caem nas faturas certas e contas mensais se repetem. Os gráficos e o saldo livre são atualizados a partir dos lançamentos.',
        'Isso não significa abandonar toda planilha para sempre. Quem faz simulações próprias pode continuar usando uma para cenários específicos. A troca inteligente é tirar da planilha a tarefa diária de registrar e deixar nela apenas análises ocasionais.',
      ]],
      ['Como migrar sem reconstruir o passado', [
        'Comece pelo mês atual. Cadastre cartões, contas fixas e metas; registre os gastos a partir de hoje. Se houver uma fatura aberta, informe as compras e parcelas que ainda afetam os próximos meses. Não é necessário importar anos de histórico para o controle voltar a ser útil.',
        'Depois de um mês completo, compare categorias e ajuste limites. A consistência de um mês real vale mais do que uma planilha histórica cheia de buracos.',
      ]],
    ],
    faq: [
      ['Preciso importar minha planilha antiga?', 'Não para começar. O caminho mais simples é iniciar no mês atual, cadastrar contas e cartões e registrar daí em diante.'],
      ['O WESFIN substitui fórmulas de cartão e parcelas?', 'Ele organiza cartões, fechamento, vencimento, faturas e parcelas a partir dos lançamentos, reduzindo o cálculo manual da planilha.'],
      ['E se eu gostar de análises próprias?', 'Você pode manter a planilha para simulações específicas e usar o app para o registro diário e a visão do mês.'],
    ],
    relacionados: [
      ['/guias/planilha-de-gastos-ou-aplicativo/', 'Planilha de gastos ou aplicativo: comparação completa'],
      ['/calculadoras/regra-50-30-20/', 'Calculadora da regra 50-30-20'],
      ['/app-para-controlar-gastos-pelo-celular/', 'Controlar gastos pelo celular'],
    ],
  },
  {
    slug: 'controlar-fatura-do-cartao-pelo-app',
    titulo: 'Controlar a fatura do cartão pelo app, sem surpresa',
    descricao: 'Acompanhe fatura atual, parcelas futuras, limite usado e vencimento registrando compras no WESFIN por texto ou voz.',
    resumo: 'A fatura não deveria ser descoberta no vencimento. Registrar cada compra e enxergar parcelas futuras mostra o compromisso antes de ele virar problema.',
    exemplos: ['celular 1200 no nubank em 10x', 'mercado 430 no cartão', 'faturas', 'saldo'],
    secoes: [
      ['Compra feita é gasto assumido', [
        'Um erro comum é tratar o cartão como se o gasto só existisse no dia de pagar a fatura. Na prática, a compra compromete a renda no momento em que é feita. Se várias compras pequenas e parcelas antigas não são somadas, o vencimento vira surpresa.',
        'Controlar pelo app significa registrar a compra na hora e ver em qual fatura ela cai. Com fechamento e vencimento cadastrados, o WESFIN separa fatura atual, próximas faturas e limite usado.',
      ]],
      ['Parcelas precisam aparecer juntas', [
        'Uma parcela isolada parece pequena. Cinco compras parceladas ao mesmo tempo podem ocupar uma parte grande da renda por muitos meses. Antes de parcelar de novo, é importante somar o que já está comprometido nos próximos ciclos.',
        'Ao dizer valor, cartão e número de parcelas para a WESIA, cada parcela entra no mês correspondente. Isso ajuda a decidir se a nova compra cabe ou se vale esperar uma parcela terminar.',
      ]],
      ['Pagamento mínimo não é estratégia', [
        'Pagar só o mínimo mantém parte da dívida e gera juros altos no ciclo seguinte. Se não der para pagar o total, compare o custo de parcelar a fatura, buscar crédito mais barato e cortar gastos temporariamente. A calculadora de juros ajuda a visualizar o tamanho do saldo que continua devendo, mas a taxa e as regras exatas são as do seu banco.',
        'O objetivo do controle é evitar chegar a esse ponto: acompanhar a fatura durante o mês, revisar assinaturas e ajustar compras antes do fechamento.',
      ]],
    ],
    faq: [
      ['O WESFIN lê automaticamente a fatura do banco?', 'Não. Você registra as compras ou importa informações quando usar os recursos disponíveis; o app organiza faturas e parcelas a partir dos dados informados, sem pedir senha do banco.'],
      ['Como ele sabe em qual fatura a compra cai?', 'Pelo dia de fechamento cadastrado para cada cartão. Compras depois do fechamento entram no ciclo seguinte.'],
      ['Dá para acompanhar mais de um cartão?', 'Sim. Cada cartão pode ter fechamento, vencimento e limite próprios, e as faturas ficam separadas para conferência.'],
    ],
    relacionados: [
      ['/guias/fatura-do-cartao-de-credito/', 'Fatura do cartão: fechamento, vencimento e rotativo'],
      ['/calculadoras/juros-da-fatura/', 'Calculadora de juros da fatura'],
      ['/controle-financeiro-por-voz/', 'Anotar compras falando com a WESIA'],
    ],
  },
];

export const CALCULADORAS = [
  {
    slug: 'regra-50-30-20',
    titulo: 'Calculadora da regra 50-30-20',
    descricao: 'Calcule quanto da renda líquida pode ir para necessidades, desejos e objetivos pela regra 50-30-20 e compare com seus gastos atuais.',
    resumo: 'Informe a renda líquida e, se quiser, seus gastos atuais. A calculadora mostra os limites de referência e onde há folga ou excesso.',
    campos: [
      ['renda', 'Renda líquida mensal (R$)', '4000', true],
      ['necessidadesAtuais', 'Necessidades atuais por mês (R$)', '2100', false],
      ['desejosAtuais', 'Desejos atuais por mês (R$)', '1100', false],
      ['objetivosAtuais', 'Valor guardado ou investido por mês (R$)', '800', false],
    ],
    formula: 'Necessidades = renda × 50%; desejos = renda × 30%; objetivos = renda × 20%. A comparação subtrai seus valores atuais desses limites.',
    explicacao: [
      'A regra 50-30-20 é uma referência de organização, não uma lei. Necessidades incluem moradia, contas, mercado, transporte, saúde e parcelas. Desejos são gastos de escolha, como lazer e restaurantes. Objetivos incluem reserva, investimentos e quitação acelerada de dívidas.',
      'Se as necessidades passam de metade da renda, não significa fracasso. Em muitas cidades, aluguel e transporte pesam mais. Nesse caso, proteja algum percentual para objetivos, reduza desejos e ataque os maiores custos fixos no médio prazo.',
    ],
    faq: [
      ['Uso salário bruto ou líquido?', 'Use o valor que realmente cai na conta, depois dos descontos. É esse dinheiro que precisa cobrir o mês.'],
      ['Parcela de dívida entra onde?', 'A parcela obrigatória entra em necessidades. Pagamentos extras para quitar mais rápido podem entrar em objetivos.'],
      ['Preciso seguir exatamente 50-30-20?', 'Não. Use como ponto de partida e adapte à sua realidade, mantendo visível quanto vai para cada grupo.'],
    ],
    relacionados: [
      ['/guias/regra-50-30-20/', 'Guia completo da regra 50-30-20'],
      ['/calculadoras/reserva-de-emergencia/', 'Calculadora de reserva de emergência'],
      ['/app-para-controlar-gastos-pelo-celular/', 'Controlar gastos pelo celular'],
    ],
  },
  {
    slug: 'reserva-de-emergencia',
    titulo: 'Calculadora de reserva de emergência',
    descricao: 'Calcule a meta da reserva de emergência pelo custo mensal, veja quanto falta e estime o prazo com seu aporte mensal.',
    resumo: 'A meta parte do seu custo de vida mensal, não do salário. Informe quantos meses quer cobrir e quanto já guardou.',
    campos: [
      ['custoMensal', 'Custo de vida mensal (R$)', '3500', true],
      ['meses', 'Meses de reserva desejados', '6', true],
      ['jaGuardado', 'Valor já guardado (R$)', '5000', false],
      ['aporteMensal', 'Aporte mensal (R$)', '700', false],
    ],
    formula: 'Meta = custo mensal × meses de reserva. Falta = meta − valor já guardado. Prazo estimado = falta ÷ aporte mensal, arredondado para cima.',
    explicacao: [
      'Quem tem renda estável costuma mirar de três a seis meses de custo de vida. Autônomos e pessoas com renda variável podem precisar de seis a doze meses. O número certo depende de dependentes, estabilidade do trabalho, seguros e outras redes de apoio.',
      'A reserva deve priorizar segurança e liquidez: estar disponível rapidamente quando o imprevisto acontece. Rentabilidade importa, mas não deve colocar o dinheiro em risco ou travado por prazo. Esta página não recomenda um produto específico.',
    ],
    faq: [
      ['Uso renda ou gasto mensal?', 'Use o custo de vida mensal: quanto você precisa para manter moradia, alimentação, transporte, saúde e compromissos essenciais.'],
      ['A calculadora considera rendimento?', 'Não. Ela estima aportes sem juros para manter a conta simples e conservadora. Rendimentos podem encurtar o prazo.'],
      ['Posso começar com uma meta menor?', 'Sim. Um mês de custo de vida já é uma primeira meta útil; depois você amplia para três ou seis meses.'],
    ],
    relacionados: [
      ['/guias/reserva-de-emergencia/', 'Guia da reserva de emergência'],
      ['/calculadoras/meta-mensal/', 'Calculadora de meta mensal'],
      ['/app-financeiro-para-casal/', 'App financeiro para casal'],
    ],
  },
  {
    slug: 'juros-da-fatura',
    titulo: 'Calculadora de juros da fatura do cartão',
    descricao: 'Estime quanto continua devendo ao pagar parte da fatura e quanto de juros pode entrar no próximo ciclo do cartão.',
    resumo: 'Informe fatura, valor que pretende pagar e taxa mensal do rotativo ou parcelamento. O resultado é uma estimativa educacional.',
    campos: [
      ['fatura', 'Valor total da fatura (R$)', '2000', true],
      ['pagamento', 'Valor que você pretende pagar (R$)', '300', true],
      ['taxaMensal', 'Taxa de juros ao mês (%)', '12', true],
    ],
    formula: 'Saldo restante = fatura − pagamento. Juros estimados = saldo restante × taxa mensal. Próximo saldo = saldo restante + juros estimados.',
    explicacao: [
      'Pagar menos que o total da fatura deixa um saldo devedor. Dependendo do contrato e das regras do banco, esse valor pode entrar no rotativo por um ciclo e depois ser parcelado, com juros, impostos e encargos que variam. Por isso, o resultado não substitui a simulação oficial da instituição.',
      'A utilidade da calculadora é comparar cenários: pagar o mínimo, pagar metade ou quitar o total. Pequenas diferenças no pagamento podem reduzir bastante o saldo sobre o qual os juros incidem.',
    ],
    faq: [
      ['Onde encontro a taxa mensal?', 'Na fatura, no aplicativo do banco ou no contrato do cartão. Use a taxa do rotativo ou do parcelamento que está avaliando.'],
      ['O resultado é o valor exato da próxima fatura?', 'Não. Novas compras, parcelas, IOF, encargos e regras do banco podem alterar o total. É uma estimativa para decisão.'],
      ['Vale pagar só o mínimo?', 'Em geral, o mínimo mantém dívida cara. Se não puder quitar, compare parcelamento da fatura e outras opções de crédito com custo total menor.'],
    ],
    relacionados: [
      ['/guias/fatura-do-cartao-de-credito/', 'Como organizar a fatura e fugir dos juros'],
      ['/controlar-fatura-do-cartao-pelo-app/', 'Controlar a fatura pelo app'],
      ['/calculadoras/regra-50-30-20/', 'Calculadora da regra 50-30-20'],
    ],
  },
  {
    slug: 'meta-mensal',
    titulo: 'Calculadora de meta mensal: quanto guardar por mês',
    descricao: 'Calcule quanto guardar por mês para atingir um objetivo, quanto falta e se o aporte atual chega no prazo desejado.',
    resumo: 'Informe objetivo, valor já guardado, prazo e aporte atual. A calculadora mostra o aporte necessário sem considerar rendimento.',
    campos: [
      ['objetivo', 'Valor do objetivo (R$)', '12000', true],
      ['jaGuardado', 'Valor já guardado (R$)', '2000', false],
      ['meses', 'Prazo em meses', '10', true],
      ['aporteMensal', 'Aporte mensal atual (R$)', '800', false],
    ],
    formula: 'Falta = objetivo − valor guardado. Aporte necessário = falta ÷ prazo. Valor projetado = guardado + aporte atual × prazo.',
    explicacao: [
      'Metas ficam mais fáceis quando viram um valor mensal. Viagem, reserva, curso, carro ou entrada de um imóvel deixam de ser um número distante e passam a caber — ou não — no orçamento do mês.',
      'A conta não considera rendimento nem inflação. Isso é intencional: ela mostra o esforço de poupança necessário. Se o dinheiro estiver aplicado, o rendimento pode ajudar; se o objetivo encarecer, talvez seja preciso ajustar prazo ou aporte.',
    ],
    faq: [
      ['E se o aporte necessário não couber?', 'Aumente o prazo, reduza o objetivo, busque renda extra ou revise gastos. A calculadora ajuda a testar essas combinações.'],
      ['Considera juros de investimento?', 'Não. É uma estimativa simples e conservadora baseada só nos aportes.'],
      ['Como acompanho a meta no WESFIN?', 'Crie a meta e registre cada valor guardado conversando com a WESIA; o app mostra o progresso e quanto falta.'],
    ],
    relacionados: [
      ['/calculadoras/reserva-de-emergencia/', 'Calculadora de reserva de emergência'],
      ['/guias/como-controlar-gastos-mensais/', 'Como controlar os gastos mensais'],
      ['/app-financeiro-para-casal/', 'Metas e contas do casal no mesmo app'],
    ],
  },
];

export const ROTAS_SEO2 = [
  ...PAGINAS_INTENCAO.map((p) => `/${p.slug}/`),
  '/calculadoras/',
  ...CALCULADORAS.map((c) => `/calculadoras/${c.slug}/`),
];
