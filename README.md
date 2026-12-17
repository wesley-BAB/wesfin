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
| Importar e ler | Extrato/fatura em CSV, OFX ou PDF; Pix copia e cola e linha digitável de boleto (colando ou pela câmera); foto de comprovante (OCR no aparelho). Tudo passa por uma revisão antes de salvar. Ver "Captura rápida" abaixo |
| Previsão e alertas | Como o mês deve fechar, quanto dá para gastar por dia, limite dos cartões, fatura alta, ritmo das metas, categorias contra o mês passado e alertas, sempre com os números usados |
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

### Captura rápida e previsão (migrações 017 e 018)

Alimentar o WESFIN com o mínimo de digitação, **sem Open Finance, sem WhatsApp/Telegram e sem serviço pago**. Regra central: nada lido automaticamente vira lançamento sem passar pela **revisão** (tela única para todas as fontes, `components/Revisao.js`): tipo, valor, data, descrição, categoria sugerida, conta/cartão e confiança de cada item; marcar (aprovar), desmarcar (ignorar), editar ou excluir, um a um ou em lote; resumo antes de salvar (quantos serão criados, repetidos de fora, total de entradas e saídas). Itens repetidos, créditos no cartão e itens de confiança baixa (< 0,6) **nunca vêm marcados**; repetido só é salvo se a pessoa marcar um por um e confirmar.

**Importar extrato ou fatura** (Importar e ler → Extrato ou fatura). Escolha onde aconteceram (conta ou um cartão) e o arquivo (até 4 MB, 2.000 lançamentos):
- **CSV:** vírgula, ponto e vírgula ou tab; valores `1.234,56` ou `1,234.56` (também `(50,00)`, `50,00-`, `50,00 D`); datas `dd/mm/aaaa`, `dd/mm/aa`, `aaaa-mm-dd`; com ou sem cabeçalho (sem cabeçalho, as colunas são deduzidas pelo conteúdo, com aviso); linhas de título antes da tabela são puladas; UTF-8 ou Windows-1252. Perfis prontos: Nubank (fatura e conta), Inter (extrato e fatura) e C6 (extrato e fatura), reconhecidos pelos cabeçalhos; os demais bancos pelo mapeamento genérico (data, descrição/histórico, valor, entrada/saída separadas, coluna D/C, identificador, parcela; saldo e dólar são ignorados).
- **OFX:** 1.x (SGML) e 2.x (XML), extrato e cartão (`CCSTMTRS`); data, valor, tipo, descrição (NAME/MEMO) e `FITID`.
- **PDF:** texto extraído com o [unpdf](https://github.com/unjs/unpdf) (pdf.js, gratuito, no servidor); vira item a linha com data + descrição + valor com centavos ("05/11/2026 PADARIA -32,50", "05 NOV MERCADO R$ 120,00"); saldo, totais, limite e vencimento ficam de fora. PDF escaneado, protegido por senha ou sem nenhuma linha reconhecível dá **erro claro e nada é importado**.
- Excel (`.xlsx`) não é lido: a mensagem pede para salvar como CSV.
- **Categoria sugerida**, nesta ordem: o que a pessoa já corrigiu para aquele estabelecimento (`categorias_aprendidas`, **só dela**) → a categoria que ela mais usou com a mesma descrição → nome de uma categoria dela na descrição (a regra da WESIA) → palavras comuns (uber → Transporte, ifood → Alimentação, netflix → Assinaturas/Lazer…, só se ela tiver a categoria). Corrigir a categoria na revisão grava a preferência para as próximas importações.
- **Duplicidade:** cada lançamento importado guarda `transacoes.digital` = hash de conta + cartão + data + valor + tipo + descrição normalizada + id do banco + nº da ocorrência no arquivo (duas linhas iguais no mesmo dia não se confundem). É calculada no servidor com o que foi **lido** (editar a descrição na revisão não engana a próxima importação). Reimportar avisa "Já importado antes"; lançamento parecido feito à mão (mesmo dia, valor e tipo) avisa "Parece repetido". A digital usa a conta (e não o usuário) porque a conta é compartilhada: o mesmo extrato importado por outro membro também é repetido.
- No cartão, a compra cai na fatura certa (como no chat); pagamento e estorno da fatura aparecem bloqueados (o WESFIN só registra gastos no cartão).
- **O arquivo não é guardado.** `importacoes` fica só com origem, formato, banco reconhecido, quantos itens, quantos salvos/repetidos, data e, se falhou, a mensagem mostrada. Os logs da importação têm só quantidades.

**Pix e boleto** (Importar e ler → Pix ou boleto). Cole o Pix copia e cola ou a linha digitável/código de barras. Tudo é decodificado no servidor, sem API:
- Pix (BR Code/EMV): confere o CRC16 (código cortado ou alterado é recusado) e mostra valor, recebedor, cidade, chave (com o tipo), identificador (txid) e descrição. Vira uma saída paga hoje; se ainda não pagou, mude para "A pagar". Sem valor (Pix aberto), o item fica desmarcado até informar o valor.
- Boleto bancário (47 números / 44 do código de barras): confere os 3 dígitos dos blocos (módulo 10) e o geral (módulo 11); banco, valor e vencimento pelo **fator de vencimento**, inclusive depois da virada de 22/02/2025 (fator voltou a 1000; vale a data na janela de −3000 a +5500 dias de hoje). Conta de consumo/tributo (48 números, começa com 8): módulo 10 ou 11 conforme o 3º dígito, valor e tipo (energia, água, telefone, prefeitura…); esse código não traz vencimento, então a data é conferida na revisão. Boleto entra como **conta a pagar** no vencimento.
- O WESFIN **não paga nada, não abre o banco e não faz transferência**: só interpreta e registra. Colar o mesmo Pix (mesmo txid) ou boleto de novo é avisado como repetido.
- **Câmera:** no site, no Chrome do Android (e ChromeOS/macOS), "Usar a câmera" lê o QR Code do Pix e o código de barras do boleto com o leitor nativo do navegador (`BarcodeDetector`, sem biblioteca); a imagem não é gravada. Onde não há suporte (Safari/iPhone, Firefox, app nativo), o botão some e fica o campo de colar.

**Foto de comprovante (OCR)** (Importar e ler → Foto de comprovante). O texto é lido **no próprio aparelho** com o [tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0) e o português `best_int`, servidos pelo próprio site em `/ocr` (copiados de `node_modules` por `app/scripts/copiar-ocr.mjs` no `npm run build`/`npm run app`; não ficam no git). Só o texto vai para a API (`POST /api/importar/texto`), que tira valor (linhas "valor a pagar", "total", "valor pago"...; troco, desconto e tributos ficam de fora), data (a primeira que não está no futuro), estabelecimento (depois de "Para/Favorecido" ou o nome no topo do cupom) e forma de pagamento (Pix, crédito, débito, vale, dinheiro). A revisão mostra o texto reconhecido e os outros valores encontrados. Foto nunca passa de confiança 0,8; sem valor, o item fica desmarcado. A foto e o texto não são guardados. O leitor (~5 MB) só é baixado na primeira vez que alguém usa.

**Compartilhar para o WESFIN.** No site instalado como app (PWA: no Chrome do Android, menu → "Instalar app"/"Adicionar à tela inicial"), o WESFIN aparece no menu **Compartilhar** do celular para imagem, PDF, CSV, OFX e texto (`share_target` no `site.webmanifest`). O service worker (`app/public/sw.js`) guarda o que chegou num cache temporário e abre Importar; a tela lê, **apaga o cache** e mostra a revisão (imagem → OCR; arquivo → importação; texto → procura Pix/boleto ou valor/data).

**Previsão e alertas** (tela Previsão e alertas e `GET /api/previsao`), contas determinísticas, sem LLM e sem API externa:
- **Fechamento do mês** = entradas previstas (recebidas + a receber) − saídas lançadas (pagas + a pagar, contas mensais e compras no cartão no dia da compra, como no resumo) − investimentos − gasto do dia a dia previsto. O previsto é a média diária das saídas variáveis (sem contas mensais nem parcelas) dos últimos 90 dias × dias que faltam; com menos de 14 dias de histórico não há média, e a tela diz isso.
- **Seguro por dia** = (entradas previstas − saídas lançadas − investimentos) ÷ dias que faltam, contando hoje.
- **Cartões:** % do limite comprometido (faturas em aberto); **fatura alta** quando a atual passa 25% e pelo menos R$ 50 da média das 3 anteriores.
- **Metas:** quanto guardar por mês até o prazo, ritmo dos últimos 3 meses e data estimada nesse ritmo.
- **Categorias:** do dia 1 até hoje contra o mesmo período do mês anterior; aumento relevante = +30% e pelo menos R$ 50.
- **Alertas** (cada um com o motivo e os números): conta/fatura vencendo ou atrasada (mesmos dias do lembrete), previsão de fechar no vermelho, fatura alta, limite ≥ 80%, gasto fora do padrão (mais de 3× e R$ 100 acima da média da categoria, com pelo menos 5 lançamentos nela nos 90 dias) e aumento de categoria.
- **No chat** (vocabulário editável no /admin, significados da migração 018): "posso gastar 200 hoje?" (`posso_gastar`: começo da frase + valor), "quanto posso gastar por dia?" (`gasto_diario`), "como vou fechar o mês?" (`previsao`), "minha fatura está alta?" (`fatura_alta`), "vou bater minha meta?" (`meta_ritmo`) e "alertas". Essas perguntas são reconhecidas antes do registro: "posso gastar 200 hoje" não vira um gasto de 200. Cada resposta gasta um comando no plano grátis, como as outras consultas.

| Rota | O que faz |
|---|---|
| `POST /api/importar/arquivo` `{ nome, conteudo (base64), cartao_id? }` | Lê CSV/OFX/PDF e devolve os itens de revisão (não grava lançamentos) |
| `POST /api/importar/codigo` `{ codigo }` | Lê Pix copia e cola ou boleto |
| `POST /api/importar/texto` `{ texto, fonte: 'ocr' \| 'texto' }` | Texto de foto ou compartilhado |
| `POST /api/importar/conferir` `{ importacao_id, fonte, cartao_id?, itens }` | Refaz sugestão e duplicidade ao trocar conta ⇄ cartão |
| `POST /api/importar/confirmar` `{ importacao_id, cartao_id?, itens }` | Grava só os itens aprovados (duplicidade recalculada no servidor) |
| `GET /api/importar/historico` | Últimas 20 importações (só metadados) |
| `GET /api/previsao` | Fechamento, seguro por dia, cartões, metas, categorias e alertas |

**Limitações por plataforma**

| | Site/PWA (Android) | Site no iPhone (Safari) | App Expo (Android/iOS) |
|---|---|---|---|
| Importar CSV/OFX/PDF | Sim | Sim | Sim (seletor de arquivos; a cópia temporária é apagada depois de ler) |
| Colar Pix/boleto | Sim | Sim | Sim |
| Câmera (QR/código de barras) | Sim, no Chrome | Não (Safari não tem `BarcodeDetector`): cole o código | Não: precisaria do `expo-camera` |
| Foto (OCR) | Sim | Sim | Não: precisaria de OCR nativo (ex.: ML Kit) |
| Compartilhar para o WESFIN | Sim, com o site instalado | Não (o iOS não tem Web Share Target): use Importar | Não: exige código nativo |

O que falta no app nativo exige **development build** (EAS), não roda no Expo Go: câmera com `npx expo install expo-camera` (plugin com a permissão de câmera) e `CameraView` com `barcodeScannerSettings: { barcodeTypes: ['qr', 'itf14'] }`; compartilhar com intent filter `SEND`/`SEND_MULTIPLE` no Android e Share Extension no iOS (ex.: `expo-share-intent`); OCR com um módulo de ML Kit. Enquanto isso, as versões `.native.js` (`LeitorCamera`, `ocr`, `compartilhado`) escondem os botões e o app mostra o caminho pelo site.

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
  services/extrato*.js       leitura de CSV, OFX e PDF (valores, datas, chave do estabelecimento, digital)
  services/importacao.js     revisão: sugestão de categoria, confiança, duplicidade e gravação em lote
  services/pix.js, boleto.js decodificação local de Pix (EMV + CRC16) e boleto (dígitos e fator de vencimento)
  services/leitura-texto.js  valor, data e estabelecimento do texto de uma foto
  services/previsao.js       previsão do mês, seguro por dia, metas, faturas e alertas (sem LLM)
  routes/                    auth, contas, categorias, transacoes, recorrencias, chat, importar, previsao, logs, admin
app/                         Expo + NativeWind
  src/app/                   telas (Expo Router)
  src/components/            Topo (menu), Chat, Resumo (cards), Graficos, Transacoes, Revisao, LeitorCamera, ui
  src/lib/                   api, sessao, arquivos, ocr, compartilhado (versões web e .native)
  public/sw.js               service worker do "Compartilhar com o WESFIN" (PWA)
supabase/                    schema e migrações
test/arquivos/               extratos e faturas fictícios dos testes
```

## Página pública e SEO
`/` é uma página em HTML pronto (`site/index.html`), sem depender de JavaScript, com título, descrição, Open Graph (`site/og.png`), dados estruturados (`SoftwareApplication` com preços e `FAQPage`) e perguntas frequentes. Quem tem o cookie de sessão recebe o app no mesmo endereço.
No build, `scripts/site-publico.mjs` renomeia o app para `app.html` (com `noindex`) e gera `robots.txt`, `sitemap.xml` e `_redirects` (API, telas do app a partir de `app/src/app`, e 404 de verdade para o resto). O `src/server.js` segue as mesmas regras localmente. Para regerar a imagem de compartilhamento: `node scripts/gerar-og.mjs`.

**Guias** (`/guias/` e `/guias/<slug>/`): artigos sobre finanças pessoais em `site/guias.mjs`, montados por `site/modelo-guia.mjs` com dados estruturados `Article` e `BreadcrumbList`. Para publicar um guia novo, acrescente um item em `GUIAS`: ele entra sozinho na lista, no sitemap e nos 3 cartões da página inicial (os mais recentes).

## Produção
Sirva sempre por **HTTPS** (o cookie de sessão sai com `Secure` quando `NODE_ENV=production`). `npm run build` + `npm start` servem API e site no mesmo endereço.
