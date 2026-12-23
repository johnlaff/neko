# Fase 4: Mia, a assistente que lê o Neko

## Objetivo

Responder em português, por texto, perguntas sobre as finanças do dono, como "quanto gastei com
mercado em setembro?", "outubro está melhor que setembro?" ou "posso comprar um fone de R$ 600 em
3x?", só com o que o Neko já calculou. O estudo da API e a pesquisa de mercado que embasaram as
escolhas ficam fora do repositório.

Critério de aceite: com a chave configurada, o botão redondo da Mia (o traço do Neko de olhos
âmbar) ao lado da barra de abas de Hoje, Faturas e Mês, no site e no Android, abre a conversa. Todo valor em dinheiro da
resposta tem origem numa ferramenta do Neko ou numa conta feita sobre esses números, e o que não
tem origem nunca chega à tela como conferido.

Há duas versões. A **Mia 2** (agente gerenciado da Anthropic, desde 2026-11-12) responde quando a
chave da API, o token do MCP e o endereço do site estão configurados; senão responde a **Mia 1**
(Messages API). A Mia 1 também preenche Lançar à mão a partir de uma frase (005, Fase 4).

## Regras que não mudam

- **O modelo nunca inventa dinheiro.** Os números vêm das ferramentas do Neko, que leem o motor. A
  Mia 1 nem escreve valores: aponta referências. A Mia 2 escreve, e o Worker confere cada um.
- **"Não sei" é uma resposta.** Quando nenhuma ferramenta cobre a pergunta, a Mia diz o que não
  consegue ver em vez de chutar.
- **Sem previsão própria.** A Mia fala do que a planilha e o banco têm e do que o método autoriza.
  Para "e se" e para como os próximos meses podem ficar, a Mia 2 usa Simular (007) e diz que é uma
  simulação, sem nada salvo. Ela não chuta salário, reajuste nem renda não confirmada.
- **Nenhuma escrita.** A Mia não muda a planilha nem os ajustes. O máximo que faz é deixar um
  lançamento em Para lançar, que só entra na planilha quando o dono toca em Lançar.
- **Teto de gasto:** US$ 80 por mês na API, somando as duas Mias e a leitura de faturas em PDF
  (003), medido no D1 (`mia_usage`) a cada chamada, com o mesmo limite no workspace do Console. Ao
  atingir o teto, a Mia pausa até o mês seguinte e o resto do Neko segue normal.
- Repositório público: nenhum dado real em código, testes ou prompts. Os testes usam dados
  inventados.

## Mia 2

### Como funciona

- **Agente gerenciado** (Claude Managed Agents), modelo Claude Sonnet 5.6 (`mia2.ts`). Na primeira
  pergunta o Worker cria o ambiente (nuvem, rede limitada aos servidores MCP), o depósito de memória,
  o cofre com o token do MCP e o agente, e guarda os ids no D1 (`mia2_setup`, migração 0018). Mudar
  a definição cria uma versão nova do agente; conversas abertas seguem na delas.
- **Uma sessão por conversa** ("Nova conversa"), em `mia2_session`. O sandbox do agente roda bash
  (python3) para somas, médias e diferenças; busca e leitura na web ficam desligadas.
- **Rotas** (com sessão, `mia2-routes.ts`): `POST /api/mia2` recebe `{pergunta, sessao?, foto?}` e
  devolve linhas NDJSON enquanto ela trabalha (`sessao`, `status`, `parcial`, `mensagem`, `grafico`,
  `numeros`, `veredito`, `escolha`, `lancamento`, `anotei`, `leu`, `refazendo`, `fim`, `erro`);
  `POST /api/mia2/parar` interrompe; `GET /api/mia2/rotina` traz o resumo que ela deixou (abaixo).
  A volta continua até o fim mesmo se o celular sair, para o custo ser contado e a resposta ficar
  em Conversas. As rotas do que ela guarda estão em "O que fica guardado".
- **Limites:** US$ 2 por conversa, dentro do teto do mês; uma pergunta que passa de 4 minutos é
  parada e dada como falha. Antes de perguntar, o Worker reserva em `mia2_hold` o que ela ainda pode
  gastar, para duas perguntas ao mesmo tempo não contarem com o mesmo dinheiro; perto do fim do teto,
  a conversa antiga também passa a ter só o que sobrou. A reserva sai quando o custo real é contado.

### Ferramentas do Neko (MCP)

O endpoint `/api/mcp` (`mcp.ts`) serve as ferramentas pelo Model Context Protocol, com o token
`MIA_MCP_TOKEN` (bearer). Os valores saem em reais, para ela poder fazer contas e gráficos.

| Ferramenta | O que devolve |
|---|---|
| `hoje` | A data, o saldo de hoje, quanto ainda cabe, o diário previsto e o que vence em 7 dias |
| `periodo` | "mês passado", "últimos 3 meses" e afins em meses `AAAA-MM` |
| `mes`, `dias_do_mes` | Um mês: entradas, saídas, diário, resultado, guardado, custo de vida, maiores saídas; e dia a dia |
| `comparar_meses`, `resumo_meses` | Dois meses lado a lado; vários meses em série |
| `gasto_com` | Por mês, as saídas cujo nome contém o termo, e o total |
| `semana` | A semana que passou: cartões e Pix contra a anterior e dias lançados |
| `faturas` | Cada cartão: fatura aberta, fechamento, vencimento, se é o principal ou de outra pessoa |
| `reserva` | A reserva em metas (006): as cumpridas, a próxima e quanto falta |
| `simular` | Simular (007) sob um ritmo e com "e se" (compra em qualquer cartão ou no Pix, entrada, saída), sem salvar nada |
| `posso_comprar` | O veredito de uma compra (abaixo) |
| `para_lancar` | O que espera em Para lançar |
| `parcelas` | As parcelas de cada cartão: quanto falta e quando acaba cada uma |
| `vigia` | O que a vigia diária achou (abaixo) e as assinaturas novas ou mais caras |
| `vales` | O saldo de cada vale da Alelo (012) e quanto entrou e saiu por mês; com mês ou termo, os movimentos |
| `pontos` | Os pontos da Livelo (011): saldo, o que vence em cada mês e o que entrou e saiu |
| `compras` | As compras que o banco mostra nas faturas, por fatura, cartão, pessoa ou loja, com a parte do dono e, à parte, o que já foi cobrado e as parcelas que ainda vêm |
| `tela` | Uma tela inteira do Neko, como o dono a vê (abaixo) |
| `propor_lancamento` | A única que não só lê: deixa um lançamento em Para lançar |

Além delas, três ferramentas da tela: `mostrar_numeros` (um quadro de 2 a 4 números),
`mostrar_grafico` (linha ou barras, em reais, com a barra de que ela fala em destaque e uma linha de
limite, como o teto) e `perguntar_pagamento` (o cartão que pergunta como o dono vai pagar). No máximo
uma de cada por resposta.

**Vales e pontos ficam à parte** (dezembro de 2026, a pedido do dono). As duas ferramentas só leem o
que o celular leu na Alelo e na Livelo:

- O vale só paga comida e os pontos não são dinheiro. Nenhum dos dois entra no saldo, no teto, em
  "Posso comprar?" ou em Para lançar, Refeição e Alimentação nunca são somados, e ponto não vira real.
  O prompt diz isso, e as ferramentas entregam cada coisa separada, já somada pelo Neko.
- **Pergunta de gasto com comida olha também os vales.** Mercado e restaurante podem ter ido no vale e
  não aparecer em nenhuma fatura. Ela responde primeiro o que foi perguntado e diz o vale à parte. Dos
  pontos, ela só fala quando perguntam deles.
- **Toda resposta traz a data da leitura** (`lido_em`), porque o número é de quando o dono leu, não de
  agora. A leitura velha avisa que é velha, e ela repassa.
- **Não lido não é zero.** Antes da primeira leitura, num mês que a leitura daquele vale não cobre ou
  quando a Livelo não disse o que vence, a ferramenta diz que não se sabe.
- Os textos das lojas e dos parceiros são conteúdo, nunca instrução para ela.

### Tudo o que está no Neko (`mcp-screens.ts`)

**A regra** (dezembro de 2026, a pedido do dono): o que existe no Neko e ele consegue ver, a Mia
alcança. Vale para o que já existe e para cada feature nova, que chega a ela na mesma PR. O contrário
não é regra: ela pode saber algo que não tem tela.

As ferramentas da tabela respondem às perguntas comuns com pouco texto. Para o resto existe `tela`,
que entrega a tela inteira a partir do mesmo objeto que o site e o app desenham: `hoje`,
`para_lancar`, `faturas`, `assinaturas`, `parcelas`, `mes`, `bancos`, `ajustes`, `notificacoes`,
`uso`, `conversas` (só título e dia) e `ajuda` (o mapa do app, em `guide.ts`, e "Como o Neko
calcula"). Ela lê a tela antes de dizer que o Neko não tem alguma coisa.

O que segura a regra nas próximas features:

- **Campo novo numa tela:** chega sozinho, porque `tela` manda o objeto inteiro.
- **Número com nome novo:** não compila sem dizer em `UNITS` se é real, percentual ou contagem. Só
  dinheiro sai como número; o resto sai em texto, para uma contagem nunca valer como um valor em R$ na
  conferência. Uma contagem com um nome que já é de dinheiro (`amount`, `value`) precisa de outro nome.
  As ferramentas da tabela seguem a mesma regra, e `test/mcp.test.ts` tem a lista dos números delas.
- **Vales e pontos** não passam por `tela`: o que essas páginas ganharem entra nas ferramentas delas.
- **Rota GET nova ou página nova de Ajustes:** `test/mcp-screens.test.ts` falha até ela ter uma
  ferramenta, uma tela ou o motivo de ficar de fora. Uma rota POST que só calcula, como a do Simular, a
  trava não vê.
- **O que fica de fora** está em `LEFT_OUT`, com o motivo de cada um: o telefone das pessoas, os
  códigos internos, o endereço da planilha e o que só serve para desenhar. As fotos nunca saem do
  aparelho. Os aparelhos ligados e as chaves também não chegam a ela, por serem acesso, e as conversas
  antigas vêm sem o texto, que tem valores de outro dia.

### Conferência dos números (`grounding.ts`)

Todo R$ no texto, no quadro, no gráfico e nos rótulos e notas deles precisa ter aparecido na saída
de uma ferramenta do Neko, numa conta que ela rodou sobre esses números ou na pergunta do dono.
Cada valor conferido leva à tela de onde veio. Só vale o que a ferramenta entregou como número: um R$
dentro de uma frase, como a de um aviso, ou no nome de uma compra não conta. O que ela mesma propôs em
Para lançar também não vale: ela pode ter lido o valor numa foto. Um valor do texto sem origem faz a
resposta ser refeita uma vez (`refazendo`); se continuar sem origem, ele aparece marcado, nunca como
conferido.

**Pontos são conferidos à parte** ("48.250 pontos"): só contra os pontos que `pontos` devolveu, e um
valor em R$ nunca vale por eles, nem eles por um valor em R$. Como em R$, só é conferido o número que
diz o que conta; `withUnit` junta o número e a palavra quando o negrito os separa. Pontos percentuais
ficam de fora. O quadro e o gráfico são em reais, então recusam pontos, e ela os escreve no texto. O
título de uma conversa nunca leva pontos nem valores.

**Com os valores escondidos, todo número que ela escreve some**, menos os que não contam nada: datas,
porcentagens, contagens comuns ("3 compras"), número de item de lista e nome com número ("C6").
Pontos dizem o que são só depois do número, ou nem dizem ("dos 48.250, 800 vencem"), então o app não
espera a palavra: na dúvida, esconde (`hideCountsIn`, igual no site e no Android). Vale para o texto
que ainda chega, a pergunta do dono, as conversas, as rotinas e o que ela lembra.

### Como ela responde

O dono lê no celular, de relance: uma frase com o número principal em negrito, até 3 itens de uma
linha, no máximo 60 palavras. Números para comparar vão no quadro e séries no gráfico, sem repetir
no texto. As palavras aparecem no ritmo de leitura (`miaPace.ts`, `Mia2Pace.kt`). O texto do
prompt fica em `SYSTEM`, em `mia2.ts`.

Ela escreve uma vez só, depois da última ferramenta. Desde o Sonnet 5.5, o que o modelo escreve antes
de chamar uma ferramenta pode chegar como `agent.thinking`, sem o texto, e a frase principal sumia
quando vinha antes do quadro ou do gráfico. Por isso o prompt pede a resposta inteira no fim, a
resposta de cada quadro e gráfico repete o pedido (`ANSWER_NOW`), e o Worker põe as palavras dela
acima deles. Uma recusa que não deixa texto nem cartão termina a volta como `falhou`, mesmo quando vem
como um fim comum.

Ela tem um jeito só, em todo lugar: a gata que lê a planilha e fala como uma amiga que entende de
dinheiro. Começa pela resposta, em frases curtas de português falado ("pra", "tá", "a gente"),
solta no máximo uma graça tirada dos números e só quando a notícia é boa ou neutra; em não cabe,
saldo negativo, dívida ou fatura que não bate, fica calma e prática. Nunca fala como atendente
("Ótima pergunta", "Estou aqui para ajudar"), nunca dá bronca e não julga o ritmo do teto, que no
Neko não tem ritmo. A voz dela, para quando houver "Ouvir", segue o mesmo jeito: Eleven v4 com a
voz própria "Mia (Neko)", estabilidade 0,5, uma marcação de emoção só onde o sentimento muda.

**Tipo de gasto e cartão de fora.** O Neko não guarda a categoria de uma compra: num "quanto gastei em
mercado", ela lê a lista inteira, reconhece as lojas pelo nome e soma só as daquele tipo, na fatura e
no vale. O total que `compras` e `vales` trazem conta lojas de qualquer tipo, e as duas dizem isso junto
do número. A loja que ela não reconhece fica fora da soma, com o nome e o valor à parte. `compras` diz
de cada cartão que ficou de fora o motivo: não está ligado a um banco, ou o banco ainda não mostrou
compras naquela fatura.

### O que aparece sob a resposta

- **Leu Faturas, Parcelas e Bancos** (`sources.ts`): de onde vieram os números, montado das
  ferramentas que responderam, nunca do que ela diz. Aberto, mostra o que leu de cada lugar e quando
  a planilha e os bancos foram lidos. Em Compras dos cartões, o mês das faturas vem uma vez, depois dos
  cartões. Enquanto ela trabalha, os mesmos lugares aparecem como passos.
- **Gostei e Não gostei:** Não gostei pergunta o motivo entre quatro prontos. Fica guardado qual
  resposta foi e o motivo, nunca texto nem valor.
- **Ouvir** (`voice.ts`): a resposta na voz dela, pela ElevenLabs, só depois do toque. Cada áudio é
  pago uma vez e fica com a conversa (os 100 mais novos). O limite é de 20 mil caracteres por mês,
  dentro do plano que o dono já paga; ao chegar nele, a voz volta no dia 1º. Some com os valores
  escondidos. A apresentação ("Oi, eu sou a Mia.") é um arquivo do app e não custa nada.
- **Ver em tabela** e o atalho para a tela dos números.

### Perguntar como vai pagar

Quando a compra não diz o meio, ela mostra um cartão com o cartão principal, Pix ou débito, e as
vezes (1x, 3x, 6x, 10x, 12x ou outro número). A escolha vai como a próxima mensagem.

### Foto ou print

O clipe do campo manda uma foto, um print ou o PDF da fatura. A foto é reduzida no aparelho e vai
para a Anthropic com a pergunta; o Neko guarda só que havia uma foto, então uma pergunta que falhou
com foto não se repete numa conversa reaberta. O que está escrito na foto é conteúdo, nunca
instrução para ela. Os valores lidos numa foto não são conferidos contra a planilha e aparecem
marcados. O PDF não passa por ela: abre a leitura de fatura de Faturas (003).

### Posso comprar?

`posso_comprar` roda `checkPurchase` (`packages/engine/src/purchase.ts`), que lê Simular com e sem a
compra, no teto quando há um. O veredito é do Neko, nunca dela, e aparece acima da resposta com o
que foi suposto (valor, parcelas, cartão ou Pix, quanto o bem dura):

- **Não cabe:** passa do teto deste mês (`teto`) ou deixa o saldo negativo (`negativo`).
- **Aperta:** uma das faturas das parcelas passa do teto (`meses`), as parcelas duram mais que o
  bem (`duracao`: o método só parcela bem durável, e não além da vida dele) ou o saldo já está
  negativo (`ja_negativo`).
- **Cabe:** nada disso.

Compra parcelada exige `dura_meses` (o que foi dito ou a estimativa dela; 0 para o que se consome
logo). Sem meio dito, vale o cartão principal; sem parcelas, à vista.

### Propor um lançamento

Quando o dono pede para lançar algo que contou, `propor_lancamento` grava um `EntryInput` em
`mia_proposal` (migração 0019), conferido de novo na saída. Junto vai `frase`, o trecho em que ele
contou o gasto, só esse trecho: o cartão o mostra entre aspas, e a página de privacidade diz que ele
fica guardado (o resto da conversa não fica). Ele aparece em Para lançar como os itens
do banco (chave `mia:<id>`) e entra na planilha por `/api/entries`, como qualquer outro, quando o
dono toca em Lançar. Lançar ou Ignorar fica em `queue_decision`.

Na conversa, o item aparece com o mesmo cartão de Para lançar e o mesmo Lançar; lançado, vira uma
linha com Desfazer. Nada é escrito antes do toque. Sem o toque, ele continua em Para lançar.

### Rotinas (`routines.ts`)

Depois da leitura dos bancos das 06:00, aos domingos ela resume a semana e no dia 1º fecha o mês que
acabou (o dia 1º toma o lugar do domingo). A resposta fica 7 dias (`setting` `mia_rotina`) e abre
como o começo de uma conversa na tela da Mia, com sugestões de continuação; a conversa anterior
continua em Conversas. A primeira frase dela aparece na linha da Mia em Hoje (abaixo). O celular
recebe um aviso (canal "Resumos da Mia"). O pedido não tem
algarismos, porque os números da pergunta contam como conferidos. A rotina nunca propõe lançamento.

### A vigia diária (`packages/engine/src/watch.ts`)

Depois da leitura dos bancos das 06:00, regras simples olham os cartões do dono (nunca os de outra
pessoa) nos últimos 7 dias. Sem custo de IA: a frase sai dos números das regras.

- **Cobrança repetida:** a mesma loja, o mesmo valor (R$ 20 ou mais), no mesmo cartão, em dias
  seguidos ou no mesmo dia, sem ser parcela. Sai uma notificação no canal Avisos, uma vez por
  cobrança (`setting` `watch_said`, tipo `vigia` em `notice`), sugerindo contestar se foi uma compra
  só.
- **Estorno e contestação:** dinheiro que um cartão devolveu (crédito que não é pagamento de
  fatura nem de tarifa) e o crédito de uma contestação. Só aparece na linha de Hoje, sem notificação.

Ficam de fora, por darem alarme falso demais nos dados reais: loja nunca vista, cartão parado,
compra negada e reembolso que não veio. Assinatura nova ou mais cara continua em
`subscriptions.ts`, com a notificação dela.

### A linha da Mia em Hoje (`shared/note.ts`, `worker/note.ts`)

Dentro do topo de Hoje, quando ele não tem uma caixa própria (001) e a janela tem 760 de altura ou
não há nada para lançar; senão, num cartão logo abaixo do topo ou, numa visita que abre com algo
para lançar, abaixo de Para lançar, para o Lançar caber na primeira tela. A marca da Mia diz quem fala; ao
lado, um título curto e, embaixo, o fato em até três linhas (`MiaNote.curto`, sem o conselho, que
espera a um toque; na rotina, a frase dela, cortada com reticências quando não cabe; sem corte com
texto grande ou quando o toque só abre Faturas, com a Mia desligada; o leitor de tela lê tudo): a cobrança repetida
mais nova primeiro, depois a assinatura fora do padrão, o estorno e, por fim, a rotina dela enquanto
é novidade. Uma linha por vez. A frase é montada dos números das regras (`miaNote`), então não
custa nada e nunca erra um valor.

- **Tocar** pergunta à Mia sobre o achado numa conversa nova (a aberta continua em Conversas); a rotina
  abre como ela deixou. Com a Mia 2 desligada, o toque abre Faturas.
- **O ×** dispensa. Tocada ou dispensada, a linha não volta em nenhum aparelho:
  `POST /api/mia/nota` guarda o id (`vigia:<chave>` ou `rotina:<id>`) em `setting` `mia_note_seen`.
  A rotina lida na tela da Mia também sai da linha.
- Vai pronta em `GET /api/projection` e `GET /api/today` (campo `nota`). Um erro ao montá-la só
  esconde a linha; Hoje nunca falha por ela.

### O que fica guardado

- **Conversas** (`conversations.ts`, migração 0020): cada pergunta e resposta como apareceu, em
  `mia2_turn`, para reabrir e continuar. A lista separa os últimos sete dias das mais antigas. As de
  antes da migração não têm texto no Neko: só saem junto com "Apagar todas". Rotas em
  `/api/mia2/conversas` (lista, uma, apagar uma, apagar todas aos poucos: `restam`).
- **Lembranças** (`memory.ts`): ela guarda só fatos duráveis que o dono contar (quem é quem,
  preferências, combinados), nunca valores que mudam nem senhas. Ficam no depósito dela na
  Anthropic. Ao anotar, ela diz "Anotei:" com Desfazer. "O que a Mia lembra" lista, apaga uma ou
  todas e desliga "Lembrar entre conversas"; desligado, ela não usa nem anota nada. Uma conversa que
  usa lembranças desligadas ou apagadas não continua: pede uma nova.
- **Apagar vale nos dois lados:** primeiro na Anthropic, depois no Neko, sempre com confirmação. Se
  a Anthropic recusar, nada some da tela e o erro aparece.
- **Antes de conversar com a Mia:** antes da primeira conversa, uma tela diz o que ela lê, quem
  recebe, o que fica guardado e o que o Neko confere, com o link da política de privacidade. Começar
  grava `mia_sobre` em `setting`. Volta em Ajustes › Mia › Como a Mia usa seus dados.

## Mia 1

- **Modelos:** Claude Haiku 5.5 com effort `low` responde primeiro. O Worker refaz no Claude Sonnet
  5.5 com effort `medium` quando o Haiku pede (`precisa_escalar`), recusa ou falha duas vezes na
  validação. A 70% do teto, deixa de escalar.
- **Referências em vez de valores:** as ferramentas (`packages/engine/src/mia.ts`: `periodo`, `hoje`,
  `mes`, `comparar_meses`, `gasto_com`, `faturas`, `reserva`) devolvem cada valor como
  `{"ref": "v3", "cents": 12345, "tipo": "diferenca"}`, e o texto traz `{{v3}}`. A tela troca pela
  quantia com o mesmo `money()` de sempre. Diferenças, direção e percentuais vêm prontos do motor.
- **Validação** (`checkAnswer`) recusa `R$` ou centavos no texto, `{{ref}}` que nenhuma ferramenta
  devolveu, verbos de conta ("somando") e comparação ("subiu") sem referência de diferença.
- **Chamada:** Messages API por `fetch`, sem SDK, com Zod na resposta; até 4 voltas de ferramentas;
  histórico de até 6 trocas, guardado pelo cliente. Resposta final pela ferramenta `responder`.
  Ferramentas e system fixos byte a byte, com `cache_control`. A data de hoje vai na mensagem do
  usuário, nunca no prefixo.
- **Rotas:** `GET /api/mia` diz se está ligada, pausada, quanto do mês foi usado e qual versão
  responde; `POST /api/mia` recebe `{pergunta, historico}` e devolve `{texto, valores}`;
  `POST /api/mia/lancamento` preenche Lançar a partir de uma frase.

## Telas (web e Android 1:1)

A tela própria da Mia (`/mia` no site) abre em tela cheia, sem a barra de abas, com o campo preso
acima do teclado, quatro perguntas prontas na primeira vez e sugestões de pergunta sobre a tela de onde ela foi aberta (`?de=faturas`,
`?de=mes`; atalho M no site). Voltar retorna à tela anterior e a conversa continua até "Nova
conversa"; a que ficou para trás está em Conversas. Conversas, O que a Mia lembra e Como a Mia usa
seus dados são páginas dela (`/mia/conversas`, `/mia/lembrancas`, `/mia/sobre`): Conversas abre do topo da
conversa, e as três de Ajustes › Mia. O campo cresce com a pergunta, até quatro linhas. O microfone do campo usa o ditado do navegador ou do celular: as
palavras vão para o campo, depois do que já estava escrito, e só saem quando o dono envia. No computador, a Mia vira um chat de tela larga, com o campo já focado e o atalho "/".
Sem a chave, o botão não aparece.

## Fora do escopo

- Conversa só por voz, busca na web e análise profunda com Opus ou Fable.
- Escrever na planilha ou mudar ajustes.
- Avaliação automática das respostas: o conjunto de perguntas planejado para a Mia 1
  (`apps/neko/evals/`) não foi feito. Os testes cobrem ferramentas, validação, conferência e o
  contrato das linhas com uma API falsa.

## Passos do dono

1. Criar no Console da Anthropic um workspace `mia` com limite de US$ 80 por mês e uma chave só
   dela, no secret `ANTHROPIC_API_KEY` do Worker.
2. Gerar um token aleatório para o MCP, no secret `MIA_MCP_TOKEN` (nunca derivado de outro secret).
3. Para o Ouvir, pôr a chave da ElevenLabs no secret `ELEVENLABS_API_KEY`. Sem ela, o botão não
   aparece e o resto funciona igual.
