// Guias públicos do WESFIN (wesfin.com.br/guias/<slug>/). Cada um responde uma busca
// comum sobre finanças pessoais e termina levando para o app. O HTML final é montado
// por scripts/site-publico.mjs com site/modelo-guia.mjs. Para publicar um guia novo,
// acrescente um item aqui: ele entra sozinho na lista, no sitemap e na página inicial.

export const GUIAS = [
  {
    slug: 'como-controlar-gastos-mensais',
    titulo: 'Como controlar os gastos mensais: guia prático em 5 passos',
    resumo: 'Um método simples para saber para onde vai o seu dinheiro, cortar desperdícios e fechar o mês no azul, sem planilha complicada.',
    publicado: '2026-12-14',
    atualizado: '2026-12-14',
    leitura: 6,
    corpo: `
<p>Controlar os gastos mensais não depende de ganhar mais nem de virar especialista em finanças. Depende de <strong>enxergar</strong> o que acontece com o dinheiro e repetir alguns hábitos todo mês. Este guia mostra um caminho em cinco passos que funciona para quem nunca conseguiu manter uma planilha.</p>

<h2>1. Anote tudo durante 30 dias</h2>
<p>O primeiro mês é de diagnóstico. Registre cada gasto, do aluguel ao cafezinho, no momento em que ele acontece. Gastos pequenos e frequentes (delivery, transporte por aplicativo, lanches) costumam ser os que mais surpreendem no fim do mês, justamente porque ninguém lembra deles.</p>
<p>O segredo é tornar o registro rápido. Se anotar leva mais de alguns segundos, você desiste na segunda semana. Por isso vale usar algo que esteja sempre à mão, como o celular, e que aceite frases simples como "gastei 25 no almoço".</p>

<h2>2. Separe os gastos em categorias</h2>
<p>Com os gastos anotados, agrupe em poucas categorias: moradia, alimentação, transporte, saúde, lazer, educação e assinaturas. Poucas categorias bastam; o objetivo é responder "quanto vai para cada coisa", não criar uma contabilidade.</p>
<p>Ao fim do mês, compare os totais com a sua renda. É comum descobrir que uma categoria que parecia pequena, como lazer ou delivery, consome uma fatia maior do que você imaginava.</p>

<h2>3. Diferencie gastos fixos e variáveis</h2>
<ul>
  <li><strong>Fixos:</strong> se repetem todo mês com valor parecido (aluguel, condomínio, internet, escola, plano de saúde, assinaturas).</li>
  <li><strong>Variáveis:</strong> mudam de um mês para outro (mercado, combustível, restaurantes, compras).</li>
</ul>
<p>Os fixos são previsíveis e devem ser cadastrados uma vez só, com o dia de vencimento, para você nunca ser pego de surpresa. Os variáveis são onde está a maior margem de ajuste.</p>

<h2>4. Defina um limite para cada categoria</h2>
<p>Com o histórico do primeiro mês, estabeleça um teto realista para as categorias variáveis. Uma referência conhecida é a <a href="/guias/regra-50-30-20/">regra 50-30-20</a>: metade da renda para necessidades, 30% para desejos e 20% para objetivos e reserva. Não precisa ser exato; o importante é ter um número para comparar.</p>

<h2>5. Revise toda semana, não só no fim do mês</h2>
<p>Dez minutos por semana para olhar o saldo e as categorias evitam o susto do dia 30. Se uma categoria estourou na segunda semana, ainda dá tempo de compensar nas outras. No fim do mês, compare o planejado com o realizado e ajuste os limites do mês seguinte.</p>

<h2>Erros comuns que atrapalham o controle</h2>
<ul>
  <li><strong>Esquecer o cartão de crédito:</strong> a compra no cartão é um gasto do dia em que foi feita, não do dia em que a fatura vence. Veja <a href="/guias/fatura-do-cartao-de-credito/">como organizar a fatura</a>.</li>
  <li><strong>Ignorar parcelas:</strong> cada parcela compromete a renda dos próximos meses.</li>
  <li><strong>Não ter reserva:</strong> sem uma <a href="/guias/reserva-de-emergencia/">reserva de emergência</a>, qualquer imprevisto vira dívida.</li>
  <li><strong>Desistir depois de um mês ruim:</strong> o controle serve justamente para entender os meses ruins.</li>
</ul>

<h2>Como o WESFIN ajuda</h2>
<p>No WESFIN você registra o gasto conversando com a WESIA, por texto ou voz ("gastei 52 no mercado"), e ela escolhe a categoria. Contas fixas se repetem sozinhas todo mês, o app avisa o que vence nos próximos dias e a tela inicial mostra o saldo livre do mês e quanto da renda já foi gasto.</p>
`,
  },
  {
    slug: 'fatura-do-cartao-de-credito',
    titulo: 'Fatura do cartão de crédito: como organizar e fugir dos juros',
    resumo: 'Entenda fechamento e vencimento, descubra o melhor dia para comprar e veja como evitar o rotativo e o efeito bola de neve das parcelas.',
    publicado: '2026-12-14',
    atualizado: '2026-12-14',
    leitura: 7,
    corpo: `
<p>O cartão de crédito é uma ótima ferramenta quando você sabe exatamente quanto já comprometeu. O problema começa quando a fatura chega maior do que o esperado. Entender como ela funciona é o primeiro passo para usar o cartão a seu favor.</p>

<h2>Fechamento e vencimento: qual a diferença?</h2>
<ul>
  <li><strong>Data de fechamento:</strong> o dia em que o banco "fecha a conta" do mês. Tudo o que foi comprado até a véspera entra na fatura que está para vencer.</li>
  <li><strong>Data de vencimento:</strong> o dia em que a fatura precisa ser paga. Costuma ficar cerca de 7 a 10 dias depois do fechamento.</li>
</ul>
<p>Uma compra feita <strong>no dia do fechamento ou depois</strong> só aparece na fatura do mês seguinte. É por isso que existe o chamado "melhor dia de compra".</p>

<h2>Qual é o melhor dia para comprar no cartão?</h2>
<p>O melhor dia é justamente a data de fechamento. Uma compra feita nesse dia só será cobrada na fatura seguinte, o que dá até cerca de 40 dias até o pagamento. Isso não é dinheiro extra, é só prazo; o gasto continua sendo do mês em que você comprou.</p>

<h2>Por que a fatura sempre vem maior do que o esperado</h2>
<p>Quase sempre por três motivos: compras pequenas que ninguém anotou, assinaturas que renovam sozinhas e parcelas de compras antigas. Cada compra parcelada "rouba" um pedaço das faturas dos meses seguintes. Três compras em 10x feitas no mesmo mês significam dez meses com a renda já comprometida.</p>

<h2>Rotativo e pagamento mínimo: evite</h2>
<p>Pagar só o mínimo da fatura joga o restante no <strong>crédito rotativo</strong>, que costuma ter uma das taxas de juros mais altas do mercado. Pelas regras atuais, o rotativo só pode ser usado por um ciclo, e depois o saldo vira parcelamento, também com juros. Se não for possível pagar a fatura inteira, compare as opções de parcelamento da própria fatura ou um empréstimo com juros menores, e corte gastos até zerar a dívida.</p>

<h2>Como manter a fatura sob controle</h2>
<ol>
  <li><strong>Registre a compra na hora,</strong> já sabendo em qual fatura ela vai cair.</li>
  <li><strong>Acompanhe o limite usado,</strong> não o limite disponível. Limite alto não é renda.</li>
  <li><strong>Some as parcelas futuras</strong> antes de fazer uma nova compra parcelada.</li>
  <li><strong>Concentre em poucos cartões:</strong> quanto mais cartões, mais difícil enxergar o total.</li>
  <li><strong>Revise as assinaturas</strong> a cada poucos meses e cancele o que não usa.</li>
</ol>

<h2>Como o WESFIN ajuda</h2>
<p>No WESFIN você cadastra cada cartão com o dia de fechamento e de vencimento. Ao dizer "celular 1200 no nubank em 10x", a WESIA cria as dez parcelas, cada uma na fatura certa. A tela de cartões mostra a fatura atual, as faturas em aberto e o limite usado, e o app avisa quando a fatura está para vencer.</p>
`,
  },
  {
    slug: 'reserva-de-emergencia',
    titulo: 'Reserva de emergência: quanto guardar e onde deixar o dinheiro',
    resumo: 'Quanto você precisa ter guardado, onde a reserva deve ficar para estar disponível na hora certa e como montá-la mesmo ganhando pouco.',
    publicado: '2026-12-14',
    atualizado: '2026-12-14',
    leitura: 6,
    corpo: `
<p>A reserva de emergência é o dinheiro que separa um imprevisto de uma dívida. Um conserto do carro, uma consulta médica ou alguns meses sem renda deixam de ser uma crise quando existe um valor guardado só para isso.</p>

<h2>Quanto guardar</h2>
<p>A referência mais usada é ter guardado o equivalente a alguns meses do seu <strong>custo de vida</strong> (o que você gasta, não o que você ganha):</p>
<ul>
  <li><strong>Renda estável (CLT, servidor público):</strong> de 3 a 6 meses de custo de vida.</li>
  <li><strong>Renda variável (autônomo, comissionado, empresário):</strong> de 6 a 12 meses.</li>
</ul>
<p>Para saber o seu custo de vida, some os gastos de um mês típico. É aqui que <a href="/guias/como-controlar-gastos-mensais/">controlar os gastos mensais</a> faz diferença: sem esse número, a meta fica no chute.</p>

<h2>Onde deixar a reserva</h2>
<p>A reserva precisa de três características, nesta ordem:</p>
<ol>
  <li><strong>Segurança:</strong> baixo risco de perder valor.</li>
  <li><strong>Liquidez:</strong> poder sacar no mesmo dia ou no dia seguinte, sem multa.</li>
  <li><strong>Rendimento:</strong> render pelo menos perto da inflação.</li>
</ol>
<p>Opções comuns que atendem a esses critérios são o Tesouro Selic, CDBs de liquidez diária de bancos sólidos (cobertos pelo FGC até o limite vigente) e contas remuneradas com rendimento atrelado ao CDI. Ações, criptomoedas e investimentos com prazo de carência não servem para a reserva, porque podem estar em queda ou travados justamente quando você precisar.</p>

<h2>Como montar a reserva ganhando pouco</h2>
<ul>
  <li><strong>Comece pequeno:</strong> a primeira meta pode ser um mês de custo de vida.</li>
  <li><strong>Pague-se primeiro:</strong> separe o valor da reserva assim que o salário cair, não com o que sobrar.</li>
  <li><strong>Use dinheiro extra:</strong> 13º, restituição do imposto de renda e bônus aceleram muito.</li>
  <li><strong>Trate como meta:</strong> com valor e prazo definidos, fica mais fácil manter a constância.</li>
</ul>

<h2>Quando usar (e quando não usar)</h2>
<p>A reserva é para o inesperado e urgente: perda de renda, saúde, consertos essenciais. Viagem, troca de celular e promoções não são emergências; para esses objetivos, crie metas separadas. Se precisar usar a reserva, a prioridade dos meses seguintes é recompô-la.</p>

<h2>Como o WESFIN ajuda</h2>
<p>Crie a meta "Reserva de emergência" com o valor e o prazo. Cada vez que guardar, diga para a WESIA "guardei 200 reserva" e o investimento entra ligado à meta, mostrando quanto falta. Se precisar resgatar, o resgate também fica registrado.</p>
`,
  },
  {
    slug: 'regra-50-30-20',
    titulo: 'Regra 50-30-20: como dividir o salário e ainda guardar dinheiro',
    resumo: 'Como funciona a divisão 50-30-20, um exemplo com números e como adaptar a regra quando o custo fixo já passa da metade da renda.',
    publicado: '2026-12-14',
    atualizado: '2026-12-14',
    leitura: 5,
    corpo: `
<p>A regra 50-30-20 é uma forma simples de decidir para onde vai cada parte da renda líquida (o que cai na conta, depois dos descontos). Ela não exige planilha detalhada, só três números.</p>

<h2>Como funciona</h2>
<ul>
  <li><strong>50% para necessidades:</strong> moradia, contas de consumo, mercado, transporte, saúde, educação e as parcelas de dívidas.</li>
  <li><strong>30% para desejos:</strong> restaurantes, lazer, viagens, compras não essenciais e assinaturas de entretenimento.</li>
  <li><strong>20% para objetivos:</strong> <a href="/guias/reserva-de-emergencia/">reserva de emergência</a>, investimentos e quitação antecipada de dívidas.</li>
</ul>

<h2>Exemplo com números</h2>
<p>Com uma renda líquida de R$ 4.000 por mês:</p>
<ul>
  <li>Necessidades: até R$ 2.000</li>
  <li>Desejos: até R$ 1.200</li>
  <li>Objetivos: R$ 800</li>
</ul>
<p>Se o aluguel, as contas e o mercado já somam R$ 2.400, o excesso de R$ 400 precisa sair dos desejos, não dos objetivos.</p>

<h2>E se as necessidades passam de 50%?</h2>
<p>É comum, principalmente em cidades grandes. Nesse caso, a regra vira um ponto de partida: mantenha a parte dos objetivos o mais perto possível de 20% (mesmo que comece com 10%) e reduza os desejos. No médio prazo, vale atacar os maiores custos fixos, como renegociar o aluguel, trocar de plano de internet ou de celular e rever as assinaturas.</p>

<h2>Variações da regra</h2>
<ul>
  <li><strong>60-20-20:</strong> para quem tem custo fixo alto e não quer abrir mão de guardar.</li>
  <li><strong>70-20-10:</strong> para quem está começando e ainda tem pouca margem.</li>
  <li><strong>Com dívidas caras:</strong> enquanto houver cartão ou cheque especial, praticamente toda a parte dos objetivos deve ir para quitá-las.</li>
</ul>

<h2>Como o WESFIN ajuda</h2>
<p>A tela inicial do WESFIN mostra quanto da renda do mês já foi gasto ou investido, e os gráficos separam os gastos por categoria. Investimentos e metas ficam separados dos gastos, então você enxerga de imediato se a parte dos objetivos está sendo cumprida.</p>
`,
  },
  {
    slug: 'controle-financeiro-casal',
    titulo: 'Controle financeiro a dois: como organizar as contas do casal',
    resumo: 'Três formas de dividir as despesas do casal, como conversar sobre dinheiro sem brigar e como acompanhar tudo juntos.',
    publicado: '2026-12-14',
    atualizado: '2026-12-14',
    leitura: 6,
    corpo: `
<p>Dinheiro é um dos assuntos que mais geram atrito entre casais, quase sempre por falta de combinado, não por falta de dinheiro. Ter um modelo claro de divisão e enxergar os mesmos números evita a maior parte das discussões.</p>

<h2>Três formas de dividir as despesas</h2>
<h3>1. Tudo junto</h3>
<p>As rendas vão para um caixa único e todas as despesas saem dele. Funciona bem para casais com objetivos muito alinhados e rendas parecidas. A desvantagem é a perda de autonomia nos gastos pessoais.</p>
<h3>2. Proporcional à renda</h3>
<p>Cada um contribui para as despesas da casa na proporção do que ganha. Se um ganha R$ 6.000 e o outro R$ 4.000, o primeiro paga 60% das contas comuns e o segundo 40%. É considerado o modelo mais justo quando as rendas são diferentes.</p>
<h3>3. Contas separadas mais uma conjunta</h3>
<p>Cada um mantém o próprio dinheiro e ambos transferem um valor combinado para uma conta conjunta, de onde saem aluguel, mercado e contas. O que sobra é de cada um. Equilibra autonomia e compromisso.</p>

<h2>Como conversar sobre dinheiro sem brigar</h2>
<ul>
  <li><strong>Marque um momento fixo:</strong> uma conversa curta por mês é melhor do que discutir no meio de um problema.</li>
  <li><strong>Mostre números, não acusações:</strong> olhar juntos para os gastos por categoria tira o tom pessoal.</li>
  <li><strong>Defina objetivos comuns:</strong> viagem, casa própria, <a href="/guias/reserva-de-emergencia/">reserva de emergência</a>. Metas em comum motivam os dois.</li>
  <li><strong>Combine um valor livre:</strong> cada um com uma quantia para gastar sem precisar justificar.</li>
</ul>

<h2>O que precisa estar visível para os dois</h2>
<ul>
  <li>Contas fixas da casa e as datas de vencimento.</li>
  <li>Faturas dos cartões usados para despesas comuns.</li>
  <li>Quanto já foi gasto no mês em cada categoria.</li>
  <li>O progresso das metas do casal.</li>
</ul>

<h2>Como o WESFIN ajuda</h2>
<p>No WESIA Plus você compartilha a conta com outro Gmail. Os dois lançam na mesma conta, pelo app ou conversando com a WESIA, e veem os mesmos números, as mesmas faturas e as mesmas metas. Também dá para separar uma conta "Casa" das contas pessoais de cada um.</p>
`,
  },
  {
    slug: 'planilha-de-gastos-ou-aplicativo',
    titulo: 'Planilha de gastos ou aplicativo de finanças: qual escolher?',
    resumo: 'Vantagens e limites da planilha e do aplicativo de controle financeiro, e como escolher o que você vai realmente manter.',
    publicado: '2026-12-14',
    atualizado: '2026-12-14',
    leitura: 5,
    corpo: `
<p>A melhor ferramenta de controle financeiro é a que você usa todos os dias. Planilha e aplicativo resolvem o mesmo problema de formas diferentes, e entender as diferenças ajuda a escolher sem abandonar no meio do caminho.</p>

<h2>Planilha de gastos</h2>
<h3>Vantagens</h3>
<ul>
  <li>Totalmente personalizável: você cria as colunas, fórmulas e gráficos que quiser.</li>
  <li>Gratuita e funciona sem internet.</li>
  <li>Boa para quem gosta de detalhes e de montar análises próprias.</li>
</ul>
<h3>Limites</h3>
<ul>
  <li>Registrar no celular é trabalhoso, então os gastos ficam para depois e acabam esquecidos.</li>
  <li>Cartão de crédito, parcelas e contas recorrentes exigem fórmulas manuais.</li>
  <li>Não avisa vencimentos nem mostra o resumo do mês sem você montar.</li>
</ul>

<h2>Aplicativo de controle financeiro</h2>
<h3>Vantagens</h3>
<ul>
  <li>Registro rápido, na hora do gasto, pelo celular.</li>
  <li>Categorias, gráficos, faturas e parcelas calculados automaticamente.</li>
  <li>Lembretes de contas a vencer.</li>
  <li>Acesso em vários aparelhos e, em alguns apps, compartilhado com outra pessoa.</li>
</ul>
<h3>Limites</h3>
<ul>
  <li>Menos liberdade para criar análises fora do que o app oferece.</li>
  <li>Alguns recursos podem ser pagos.</li>
</ul>

<h2>Como escolher</h2>
<p>Faça uma pergunta: <strong>em qual delas você vai registrar o gasto do almoço de hoje?</strong> Se a resposta é "vou anotar depois", a planilha tende a ficar incompleta. Quem tem dificuldade de manter o hábito costuma se dar melhor com um aplicativo que reduz o registro a poucos segundos. Quem já tem o hábito e quer análises específicas pode ficar com a planilha, ou usar os dois.</p>

<h2>Como o WESFIN ajuda</h2>
<p>O WESFIN foi pensado para o registro ser o mais rápido possível: você escreve ou fala "gastei 30 no uber" e a WESIA registra com a categoria certa. Cartões com fatura e parcelas, contas mensais, metas, gráficos e relatórios já vêm prontos, e o plano grátis é suficiente para começar. Se quiser entender o método por trás, veja <a href="/guias/como-controlar-gastos-mensais/">como controlar os gastos mensais</a>.</p>
`,
  },
];
