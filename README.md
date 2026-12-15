# WESFIN

App financeiro simples, web e celular: entradas, saídas e investimentos, contas mensais com baixa de pagamento, categorias por usuário, gráficos, compartilhamento entre contas Google, histórico e área de administração.

- **Backend:** Node.js + Express (JavaScript), pasta raiz `src/`
- **App (web + Android + iOS):** Expo + React Native + **NativeWind** (Tailwind), pasta `app/`
- **Banco:** Supabase (PostgreSQL)
- **Login:** Google. Os usuários ficam na tabela própria `usuarios`; o Supabase Auth **não** é usado.
- **Sessões 100% no banco:** tabela `sessoes`. O aparelho guarda só um identificador aleatório (cookie HttpOnly na web, cofre criptografado `SecureStore` no celular); no banco fica o hash dele, com validade, IP e revogação. Preferências (conta atual, visão do período) também ficam no banco.

## Telas

| Tela | O que tem |
|---|---|
| Início | Faixa verde animada com saudação e saldo livre do mês (conta até o valor; olhinho esconde os valores, preferência gravada no banco), resumo do mês, atalhos (Registrar, Registros, Cartões, Metas, Câmbio, Mensais, Gráficos), o que vence em breve, câmbio do dia e progresso das metas. Os efeitos ficam em `components/Animacoes.js` e respeitam o "reduzir movimento" do aparelho |
| Financeiro | Saldo do período, entradas, saídas, a pagar, contas vencidas e lançamentos (dia / semana / mês) |
| Gráficos | Entradas x saídas por dia/hora, gastos por categoria e maiores gastos |
| Contas mensais | Lançamentos fixos que geram um "a pagar" por mês (ou entram na fatura, se forem no cartão) |
| Cartões | Limite, fatura atual e faturas em aberto; abrir a fatura mostra as compras e o botão "Paguei a fatura" |
| Metas | Objetivo com valor e prazo; **Guardar** cria um investimento ligado à meta, **Resgatar** cria uma entrada |
| Câmbio | Calculadora de dólar e euro (moeda ⇄ real, opção com IOF de 3,5%) e cotações do dia. Cotação comercial da [AwesomeAPI](https://docs.awesomeapi.com.br/api-de-moedas) (pública, sem chave), guardada na tabela `cotacoes`: o backend só busca de novo depois de 5 minutos e, se a fonte cair, responde com a última salva. No chat: "dólar", "cotação", "100 dólares", "quanto é 50 euros em reais?" |
| Minhas categorias | Cada usuário tem as suas |
| Compartilhar conta | Convide outro Gmail (WESIA Plus); crie outras contas (Casa, Empresa…) |
| Minha assinatura | Plano atual, planos do WESIA Plus, pagamento com Pix ou cartão dentro do site e histórico de pagamentos |
| Histórico | Quem fez o quê, com data e hora |
| Baixar lançamentos | Escolha o período (ou um atalho: este mês, mês passado, últimos 3 meses, este ano, ano passado) e baixe uma planilha CSV que abre no Excel e no Google Planilhas (`GET /api/transacoes/exportar?inicio=AAAA-MM-DD&fim=AAAA-MM-DD`, até 5 anos). No celular, o arquivo vai pelo compartilhar do sistema |
| `/admin` | Login próprio (tabela `administradores`), lista e exclusão de usuários, Plus de cortesia, Treinamento da IA (vocabulário, respostas e fila de aprendizado) |

### Comandos do registro rápido

Toda mensagem precisa de **tipo + descrição + valor**; sem um deles nada é gravado
("saida 10" e "saida EUA" são recusados, "saida EUA 10" é aceito).
A categoria precisa estar cadastrada (por palavra da frase, `#tag` ou lançamento anterior igual). Se não estiver,
o robô pergunta se deve criar a categoria (a `#tag` ou a primeira palavra da descrição): **Sim** cria e registra; **Não** mostra as categorias que já existem em botões (texto `escolher_categoria`, migração 013), e a escolhida recebe o lançamento com tudo o que a frase dizia (data, cartão, parcelas); **Cancelar** desiste.
Dá para responder pelos botões ou digitando (sim/não); qualquer outra resposta encerra a pergunta.

O que o robô sabe fica no banco: `robo_palavras` (que palavra significa tipo, mensal, a pagar, ontem, sim, não, comandos) e `robo_respostas` (textos, com `{campo}` substituído). Edite pelo /admin → Treinamento da IA (vale na hora) ou pelo Table Editor do Supabase (recarrega em até 1 minuto).

Registro guiado: ao abrir o chat e quando a mensagem não é entendida, a WESIA pergunta em botões o tipo (Gasto/Entrada/Investimento), depois o valor (digitado) e a categoria (botões com as categorias do usuário, ou um nome novo digitado), aproveitando o que já tinha entendido. Os textos ficam em `robo_respostas` (chaves `guia_*`, migração 006).

Frases soltas e aprendizado (migração 007): pronomes e palavras a mais ("eu", "meu", "registra", "anota"...) ficam em `robo_palavras` com o significado `ignorar` e saem da frase; o tipo pode vir em qualquer posição ("eu gastei 50 no monster"). Palavra desconhecida parecida com uma conhecida ("gatei", "mensl", "alimetacao") gera a pergunta "Você quis dizer ...?": no Sim, registra e grava a palavra errada no vocabulário **daquele usuário** com o mesmo significado (fase 3, abaixo); no Não, segue com a frase como veio. Nomes de categoria são corrigidos na frase, mas não entram no vocabulário.

### WESIA que aprende com o uso (migrações 014, 015 e 016)

A WESIA continua determinística (regras + vocabulário no banco). O que ela não entende vira fila de revisão; o admin decide o que entra no vocabulário. Um LLM, se ligado, só sugere, e o usuário confirma.

**Fase 1: fila de aprendizado (`robo_fila`, migração 014).** Toda vez que a WESIA não entende (`nao_entendi`), cai no registro guiado por falta de tipo, valor ou descrição (`faltou_tipo`, `faltou_valor`, `faltou_descricao`), pergunta se cria a categoria (`categoria_desconhecida`), pergunta "Você quis dizer?" (`correcao_ortografica`) ou pede confirmação (`ambiguidade`), a frase vai para a fila com o que deu para entender (`interpretacao_parcial`: tipo, valor, categoria, data, confiança, origem) e a sugestão de palavra/significado quando houver. Frases iguais (sem acento, minúsculas, números trocados por `{n}`: "gastei 50 xpto" = "Gastei 32,90 xpto!") não duplicam enquanto pendentes: somam em `ocorrencias` (índice único parcial + função `robo_fila_registrar`, atômica). Cada Sim/Não às perguntas soma em `confirmacoes`/`negacoes` (dado rotulado). Se gravar na fila falhar, a conversa segue e o erro só vai para o log.

**Fase 2: confiança e confirmação.** O parser devolve `confianca` (0 a 1) e `ambiguidade`. Pesos: tipo 0,35 (no início; 0,30 no meio da frase; 0,25 deduzido do cartão), valor 0,30 (0,10 acima do comum: saída > R$ 10 mil, entrada/investimento > R$ 50 mil), categoria 0,25 (pelo nome ou `#tag`; 0,20 por lançamento anterior; 0,15 a padrão de investimento), data 0,10 (explícita; 0,08 sem data). Ambiguidade: dois valores ("uber 99 25"), dois tipos ("paguei a entrada do carro 5000") ou duas categorias na frase.
- Confiança **≥ 0,8** e sem ambiguidade: grava direto (como antes).
- Abaixo disso, ou ambígua: "Entendi saída de R$ 15.000,00 em Alimentação. Confirma?" (texto `confirmar_lancamento`). Sim grava, Não cancela, e o desfecho vai para a fila.
- Sem categoria cadastrada, a pergunta continua sendo a de criar a categoria. Quem já respondeu algo sobre a frase (Sim, correção, categoria escolhida no botão) não é perguntado de novo.

**Fase 3: vocabulário por usuário e promoção (migração 015).** `robo_palavras.usuario_id`: vazio = global, preenchido = só daquele usuário. A WESIA mescla globais + as do usuário da conversa (cada uma paginada com `.range()`, em cache de 1 minuto). Palavra confirmada no chat entra só para quem confirmou. Quando 3+ usuários aprendem a mesma palavra com o mesmo significado, o /admin mostra "Sugestões de promoção"; Promover a torna global (sempre manual) e apaga as cópias por usuário.

**Fase 4: internet só para consulta, LLM só como professor (migração 016).**
- Cotações: além de "dólar"/"cotação", a WESIA cota outras moedas da AwesomeAPI quando a frase pede uma: "cotação do bitcoin", "libra hoje", "quanto está o peso argentino", "100 libras", "0,5 bitcoin" (USD, EUR, GBP, ARS, BTC, ETH, JPY, CAD, CHF, AUD, CNY). Toda resposta mostra a fonte e o horário da cotação.
- Fallback por LLM, **desligado por padrão**: com `WESIA_LLM=1` e `ANTHROPIC_API_KEY`, quando o parser não entende, a WESIA pede ao modelo (`WESIA_LLM_MODELO`, padrão `claude-opus-5-5`) só um JSON `{ tipo, valor, descricao, categoria_sugerida, data, confianca }`, valida tudo, guarda em `robo_sugestoes_llm` e pergunta "Entendi ... Confirma?". O app devolve só o id da sugestão; no Sim o lançamento é gravado (categoria criada se não existir, o que a pergunta já avisa) e a frase fica na fila com a leitura do LLM. Cada sugestão vale uma vez, por 30 minutos, e só para quem a recebeu. Sem chave, o comportamento é o de antes (registro guiado). O LLM não navega na internet e nunca grava sozinho.

**Como revisar a fila:** /admin → Treinamento da IA → **Fila de aprendizado** (o número de pendentes fica na aba e em destaque no topo). As frases que mais se repetem vêm primeiro. **Aprovar** pede o significado e a palavra (até 80 caracteres, já preenchida com a sugestão quando houver) e a cadastra no vocabulário global; **Rejeitar** aceita uma observação. As abas Aprovadas, Rejeitadas e Promovidas mostram quem revisou e quando.

| Rota (admin) | O que faz |
|---|---|
| `GET /api/admin/robo/fila?status=pendente&pagina=1` | Lista paginada (30 por página), por ocorrências e depois as mais antigas |
| `GET /api/admin/robo/fila/resumo` | Totais por status e, das pendentes, por tipo de evento |
| `POST /api/admin/robo/fila/:id/aprovar` `{ significado, palavra }` | Cadastra a palavra global (se não existir), marca aprovada, recarrega o vocabulário |
| `POST /api/admin/robo/fila/:id/rejeitar` `{ observacao }` | Marca rejeitada |
| `GET /api/admin/robo/promocoes` | Palavras aprendidas por 3+ usuários com o mesmo significado |
| `POST /api/admin/robo/promocoes` `{ significado, palavra }` | Promove para global e marca como "promovida" os itens da fila com a mesma sugestão |

Cartões, metas e lembretes (migração 009):
- **Cartão de crédito:** cada cartão tem dia de fechamento e de vencimento. A compra conta como gasto no dia em que foi feita e entra na fatura do mês do vencimento; compra no dia do fechamento ou depois já cai na fatura seguinte. Quem fica em aberto é a fatura (tabela `faturas`: existe a linha = paga), não a compra. No chat: "gastei 300 mercado no nubank" (pelo nome do cartão) ou "no cartão"/"no crédito" (vale se houver só um cartão; com mais de um, a WESIA pergunta qual). "Netflix 55 mensal no nubank" cria uma conta mensal no cartão.
- **Parcelas:** "celular 1200 no nubank em 10x", "3 vezes", "parcelado em 5". Cria uma parcela por mês, ligadas por `compra_id`; os centavos que sobram vão na primeira. No cartão cada parcela cai na sua fatura; sem cartão, a primeira segue a situação escolhida e as outras ficam a pagar. Excluir uma parcela apaga a compra inteira.
- **Metas:** o guardado é a soma dos investimentos com `meta_id` menos as entradas de resgate. No chat: "guardei 200 viagem" (o nome da meta na frase liga o investimento a ela). Comandos: "fatura" (cartões, faturas e limite) e "metas" (progresso).
- **Lembretes:** contas a pagar/receber e faturas vencendo nos próximos 3 dias (e as atrasadas) aparecem na tela inicial e na primeira mensagem da WESIA. No celular, notificações locais na véspera e no dia do vencimento, às 9h (`expo-notifications`, sem servidor de push), reagendadas a cada abertura do app; dá para desligar no menu ("Avisar contas a vencer", gravado nas preferências no banco).

### WESIA Plus (migração 012)
| | Grátis | Plus (R$ 14,90/mês ou R$ 119,90/ano) |
|---|---|---|
| WESIA | 15 comandos por mês | Ilimitada |
| Compartilhar conta | Não | Sim (quem já foi convidado continua com acesso se o Plus vencer) |
| Lançamentos na tela, cartões, metas, câmbio | Sim | Sim |

- **Comando da WESIA** = lançamento gravado ou consulta respondida (saldo, relatório, fatura, metas, cotação). Ajuda, perguntas e confirmações não contam. Contagem em `uso_wesia` (função `usar_comando_wesia`, sem corrida); o texto do limite é `limite_wesia` em `robo_respostas`.
- **Pagamento (Mercado Pago):** Pix avulso pela API de Orders (vale 1 ou 12 meses; QR expira em 30 min) e cartão com renovação automática pela API de Assinaturas (preapproval), com o formulário do Mercado Pago (Card Payment Brick) dentro do site: o número do cartão nunca passa pelo WESFIN. Só pelo site; no app nativo a tela orienta assinar em wesfin.com.br.
- **Liberação só com confirmação:** o webhook `POST /api/pagamentos/webhook` (e a tela, enquanto espera) consulta o pedido ou a assinatura na API do Mercado Pago com o nosso token; o corpo do aviso nunca é usado como prova. `pago_ate` é recalculado a partir de todos os pagamentos aprovados (encadeados; estorno tira o período). Cartão com renovação ativa tem 3 dias de tolerância. Avisos ficam em `mp_notificacoes`.
- **Admin:** "Dar Plus" (cortesia, com ou sem data de fim) e "Tirar Plus".
- **Configuração:** `MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN` e `MP_WEBHOOK_SECRET` no `.env` e no Netlify. No Mercado Pago, cadastre o webhook `https://wesfin.com.br/api/pagamentos/webhook` com os eventos **Order (Mercado Pago)**, **Planos e assinaturas** e **Pagamentos**. No sandbox, a assinatura no cartão exige um comprador de teste (Suas integrações > Contas de teste).

Consultas (migração 008): "gerar relatório de dezembro" traz entradas, gastos, investimentos, saldo e os maiores gastos do mês; "relatório anual" mostra o ano atual até o mês atual, com uma linha por mês ("relatório de 2025" e "ano passado" também valem); "mostrar entradas de dezembro" lista os lançamentos do tipo pedido ("gastos do mês passado" também). Mês sem ano é o mais recente. Os comandos, períodos e meses são palavras em `robo_palavras` (significados `relatorio`, `listar`, `periodo_ano`, `ano_passado`, `mes_atual`, `mes_passado`, `mes_01`…`mes_12`) e os títulos ficam em `robo_respostas`; tudo treinável no /admin.

Por voz: no chat, com o campo vazio, o botão vira microfone. A fala vira texto no próprio aparelho/navegador (`expo-speech-recognition`, pt-BR) e é enviada como mensagem ("gasto Monster 50"). O parser aceita "R$ 50", "50 reais", "2 mil" e ignora "no/de/com" nas pontas da descrição. No web funciona em Chrome, Edge e Safari (não no Firefox); no celular precisa de um build de desenvolvimento ou do APK (`npx expo run:android` ou EAS), não do Expo Go.

```
Saida Futebol 50                     saída de R$ 50 (pago)
Entrada Salário 3.500,00             entrada de R$ 3.500
Investimento Tesouro 500             investimento de R$ 500 (também: aporte, apliquei, investi)
Saida Mercado 120,50 #Alimentação    força a categoria
Saida Pizza 60 ontem                 data de ontem
Saida Aluguel 1500 mensal a pagar    conta mensal, a pagar
saldo                                resumo do mês
```

### Tema
"Modo escuro" fica no menu e é salvo em `usuarios.preferencias.tema`: vale em qualquer aparelho em que a pessoa entrar.

### Marca
A geometria da logo está em `app/src/lib/marca.js` (usada pelo app e pelos ícones). Para regerar ícones, favicon e splash:
`node app/scripts/gerar-icones.mjs <caminho do pacote sharp>` (instale o `sharp` numa pasta temporária).

## Configuração

### 1. Supabase
No **SQL Editor**, rode em ordem:
1. [supabase/schema.sql](supabase/schema.sql) (banco novo já sai completo)
2. Banco criado antes: as `supabase/migracao_*.sql` que ainda não rodaram, em ordem.

Ou, com `DATABASE_URL` no `.env` (Supabase > Connect > Session pooler), `npm run migrar` aplica sozinho as migrações pendentes e registra as aplicadas na tabela `migracoes` (cada arquivo numa transação; nada roda duas vezes).

Use a chave **secreta** (`sb_secret_...`) no `.env` da raiz.

### 2. Google Cloud (Client ID Web)
Em **Authorized JavaScript origins**: `http://localhost:3000`, `http://localhost`, `http://localhost:8081` (Expo em desenvolvimento) e o domínio de produção.

### 3. Rodar
```bash
npm install && npm --prefix app install
npm run build      # gera o site do app em app/dist
npm run dev        # API + site em http://localhost:3000
```
Desenvolvimento do app com recarga automática: `npm run dev` em um terminal e `npm run app` em outro (abre em http://localhost:8081).

### 4. Android / iOS (opcional)
O login nativo usa `@react-native-google-signin/google-signin` e não roda no Expo Go:
1. No Google Cloud, crie Client IDs **Android** (pacote `com.wesfin.app` + SHA-1) e **iOS** (bundle `com.wesfin.app`).
2. Coloque-os em `GOOGLE_CLIENT_IDS_NATIVOS` no `.env` da raiz.
3. Em `app/app.json`, adicione o plugin `["@react-native-google-signin/google-signin", { "iosUrlScheme": "com.googleusercontent.apps.SEU-ID-IOS" }]`.
4. Em `app/.env.production`, coloque a URL pública da API e gere o build: `npx eas-cli@latest build -p android`.

## Administração
`/admin` → usuário e senha da tabela `administradores` (sessão de 8h no banco; bloqueio após 5 senhas erradas em 15 min, registrado em `tentativas_login`). Para trocar a senha: `node scripts/hash-senha.js "nova-senha"` e grave o resultado em `administradores.senha_hash`.

## Estrutura
```
src/                         API Express
  services/sessoes.js        sessões no banco (cookie HttpOnly / Bearer)
  services/parser.js         interpreta "Saida Futebol 50" (com confiança e ambiguidade)
  services/aprendizado.js    fila de aprendizado da WESIA
  services/confirmacao.js    quando confirmar antes de gravar; leitura do Sim/Não
  services/llm.js            fallback por LLM (desligado por padrão; só sugere)
  services/moedas.js         moedas que a WESIA cota no chat
  routes/                    auth, contas, categorias, transacoes, recorrencias, chat, logs, admin
app/                         Expo + NativeWind
  src/app/                   telas (Expo Router)
  src/components/            Topo (menu), Chat, Resumo (cards), Graficos, Transacoes, ui
  src/lib/                   api, sessao (web/nativo), formato
supabase/                    schema e migrações
```

## Página pública e SEO
`/` é uma página em HTML pronto (`site/index.html`), sem depender de JavaScript, com título, descrição, Open Graph (`site/og.png`), dados estruturados (`SoftwareApplication` com preços e `FAQPage`) e perguntas frequentes. Quem tem o cookie de sessão recebe o app no mesmo endereço.
No build, `scripts/site-publico.mjs` renomeia o app para `app.html` (com `noindex`) e gera `robots.txt`, `sitemap.xml` e `_redirects` (API, telas do app a partir de `app/src/app`, e 404 de verdade para o resto). O `src/server.js` segue as mesmas regras localmente. Para regerar a imagem de compartilhamento: `node scripts/gerar-og.mjs`.

**Guias** (`/guias/` e `/guias/<slug>/`): artigos sobre finanças pessoais em `site/guias.mjs`, montados por `site/modelo-guia.mjs` com dados estruturados `Article` e `BreadcrumbList`. Para publicar um guia novo, acrescente um item em `GUIAS`: ele entra sozinho na lista, no sitemap e nos 3 cartões da página inicial (os mais recentes).

## Produção
Sirva sempre por **HTTPS** (o cookie de sessão sai com `Secure` quando `NODE_ENV=production`). `npm run build` + `npm start` servem API e site no mesmo endereço.
