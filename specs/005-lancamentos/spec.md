# Fase 5: Lançar pelo Neko

## Objetivo

Tudo o que o dono faz à mão na planilha passa a poder ser feito no Neko, em menos toques: lançar uma
entrada, uma saída, um gasto do dia ou uma compra no cartão, com parcelas, e depois editar, mover ou
desfazer. A planilha continua sendo a fonte da verdade. O Neko escreve nela exatamente como o dono
escreveria: na mesma célula, com a mesma nota e a mesma soma.

Critério de aceite: um lançamento comum (valor, como pagou, Lançar) leva até 3 toques, mostra antes
de gravar onde vai cair e quanto a célula muda, e pode ser desfeito. Depois de gravar, os saldos da
planilha mudam exatamente o valor lançado, e nenhuma outra célula muda.

## Regras que não mudam

- O Neko só escreve quando o dono toca em Lançar (ou Desfazer, Editar, Mover). Nada é gravado sozinho,
  nem com dados do banco ou da Mia: esses só sugerem lançamentos.
- Só as células Entrada, Saída e Diário de datas reais das abas de ano. Nunca Data, Saldo,
  cabeçalhos, outras abas ou dias que não existem (30 de fevereiro).
- Uma célula que o leitor não entende por inteiro não é tocada (ver "Célula limpa"). O Neko mostra o
  endereço e o dono arruma na planilha.
- Sem previsão feita pelo Neko. O Diário do dia recebe só o que foi gasto.
- Regras de finanças no `packages/engine`, formato da planilha no `packages/sheet-reader`, os dois
  puros e com testes. O Worker orquestra e grava; a web e o Android só mostram.

## Onde cada lançamento vai (o método)

| Tipo (`EntryKind`) | Coluna e dia | Seção da nota |
|---|---|---|
| `entrada` (salário, rendimento, reembolso) | Entrada, no dia em que cai | nenhuma |
| `diario` (Pix, débito, dinheiro) | Diário, no dia | nenhuma |
| `conta` (conta fixa) | Saída, no dia do pagamento | `CONTAS` |
| `investimento` (previdência, curso) | Saída, no dia | `Investimento:` |
| `reserva` (reserva de emergência) | Saída, no dia | `Reserva:` |
| `cartao` (compra no cartão) | Saída, no vencimento da fatura em que a compra cai | `CARTÕES`, na linha do cartão |

- Compra no cartão nunca vai no Diário: soma na fatura. Compra até o dia de fechamento (inclusive)
  entra na fatura que fecha nesse dia; depois dele, na seguinte (`cycleContaining`).
- Parcelado: uma parcela em cada fatura seguinte; os centavos que não dividem vão na primeira
  (`splitInstallments`). Até 24 parcelas.
- Uma linha por cartão na fatura (decisão do dono, 2026-10-09): a compra soma na linha
  `R$ x - <cartão>` e no termo correspondente da fórmula. A lista de compras que forma a fatura fica no
  Neko, não na nota. Se a fatura ainda não tem linha desse cartão, ela é criada em `CARTÕES`. Uma
  linha `R$ 0,00` (fatura vazia) é substituída pelo valor.
- Cartão com dia de fechamento só estimado não aceita lançamento: o dono configura o fechamento antes.
- Pix e débito vão no Diário (decisão do dono, 2026-10-09), como o método ensina.
- Transferência entre contas do próprio dono não é lançada: o método trata todas as contas correntes
  como um saldo só.
- Pagamento de fatura na conta não é lançado (a fatura é conferida à parte), nem a provisão que o
  banco lista no dia útil seguinte quando o vencimento cai no fim de semana ("PROVISAO GASTO CART
  CRED", pendente até o débito), e o banco devolver esse pagamento também não ("Ressarcimento - pagamento cartão", quando o débito automático tirou mais que
  a fatura): não é uma Entrada. O estorno de uma compra no débito ("pagamento com cartão") continua
  vindo.

## Célula limpa (`checkCell`)

O escritor só edita uma célula que esteja num destes estados:

- vazia, ou com o `0` literal de um Diário sem gasto;
- um número, com uma nota de uma linha desse valor;
- `=SUM(a+b+…)` só de números, em que os termos são exatamente as linhas não zero da nota (a ordem
  pode variar), o valor mostrado é a soma e a nota não tem linha `R$` ilegível.

Qualquer outra coisa é recusada com o motivo: texto, outra fórmula, valor sem nota, nota e fórmula
com valores diferentes, valor negativo.

## A edição (`planCellEdit`)

- Fórmula no dialeto da planilha, como o dono digita: vírgula decimal, sem separador de milhar, sem
  zero à direita (`42,4`, `20`, `0,01`). O novo termo entra depois do último, preservando espaços e
  quebras de linha (`=SUM(5000,25+1\n)`). Um número solto vira `=SUM(a+b)`. Testado na planilha real
  em 2026-10-09: a API, com `USER_ENTERED`, entende `=SUM(120,75+20)` como 140,75.
- Nota no formato do dono: `R$ 1.234,56 - Descrição`. Linha sem seção entra acima do primeiro
  cabeçalho; linha com seção entra no fim da seção; seção que não existe é criada no fim da nota. O
  resto do texto fica idêntico, byte a byte.
- A descrição vira uma linha só e não pode começar com `R$`.
- **Trocar, mover e apagar** (Fase 2): com `was`, a edição muda uma linha que já existe em vez de
  somar uma nova. A linha `descrição` que vale `was`, na mesma seção, passa a valer o novo valor, e
  o termo igual da fórmula muda junto; com valor 0, a linha e o termo saem, o cabeçalho que fica
  sem linhas sai também, e a célula sem nenhuma linha fica vazia. Numa linha de cartão, `was` é o
  que a linha vale agora (0 sem linha) e o valor é o novo total da fatura. Se a linha não está mais
  lá com aquele valor, a edição é recusada e o item é refeito. Mover é apagar num dia e somar no
  outro, no mesmo lançamento, que grava inteiro ou nada.
- O plano relê a própria saída com as mesmas regras e só é devolvido se for uma célula limpa que
  vale `antes + valor`. Senão é erro de programação, não gravação.

## Fases

0. **Fundação, sem gravar (feita).** `placeEntry` no engine, `checkCell` e `planCellEdit` no
   leitor, com testes de exemplo e de propriedade, e o ensaio na cópia real
   (`apps/neko/test/real-sheet-edit.test.ts`, com `NEKO_REAL_SHEET`): planeja um lançamento em cada
   célula e exige que toda célula a partir do ano anterior ao atual seja limpa.
1. **Planilha de teste (feita).** Conta de serviço `neko-writer` (Editor, separada da
   `neko-reader`), escopo `spreadsheets`, chave no secret `NEKO_WRITER_SERVICE_ACCOUNT_JSON`.
   Diário de operações no D1 (`entry_op`, migração 0008): chave de idempotência, célula, valor e
   nota antes e depois, estado. O gravador (`apps/neko/src/worker/writer.ts`):
   - `previewEntry` lê as células e devolve o que muda, com a impressão digital de cada célula;
   - `commitEntry` relê, recusa se a célula mudou desde a prévia, grava o diário, grava valor e
     nota num único `updateCells`, relê e confere a célula e o Saldo do dia. Se algo não bate, a
     célula volta ao que era; se uma parcela falha, as já gravadas são desfeitas;
   - `undoEntry` devolve cada célula ao que era, só se ela ainda estiver como o Neko deixou.
   Os testes de contrato (`apps/neko/test/sheet-writer.contract.test.ts`) rodam no CI contra a
   planilha "Neko Teste" (pt-BR, dados inventados, mesmas proteções), um de cada vez, e desfazem o
   que gravam. Nesta fase nenhuma rota gravava; a Fase 2 abriu `/api/entries`.
2. **Conferência e Economia (plano v27, aprovado em 2026-10-09).** O gravador troca, move e apaga
   uma linha. A fila **Para lançar** na tela Hoje (no lugar de "Fora da planilha") compara o banco
   com a planilha todo dia e propõe, já do jeito do método (`buildQueue`, `packages/engine/src/queue.ts`):
   - Entrada nova, ou a linha planejada corrigida (valor e dia). O salário cai líquido: o banco é
     comparado com o salário menos as Saídas do dia, e o dono escolhe se mudou o salário ou um
     desconto.
   - Pix, débito e saque no Diário; conta planejada parecida (até 25% e 7 dias) é corrigida. Se a
     planilha já chama esse destino pelo nome da linha, vale até metade do valor e um pagamento até
     15 dias atrasado (a aula planejada no dia do salário e paga na semana seguinte). Dois
     candidatos iguais: o dono escolhe.
   - A linha de cada cartão vai ao total do banco em cada fatura futura, num item por cartão, com as
     parcelas até a última. Sobe sempre; baixa só com a fatura fechada ou por arredondamento (até
     R$ 0,10). No cartão de outra pessoa, o dono diz se o reembolso planejado acompanha ("O que
     lançar": "Fatura e reembolso" ou "Só a fatura"; com só a fatura, o reembolso fica em Para
     lançar), e a caixa mostra o que cada escolha escreve.
   - **Reembolso que falta.** Uma fatura futura do cartão de outra pessoa sem reembolso na planilha
     ganha essa linha, no valor da fatura: é o caso da compra parcelada que chega a meses que o dono
     ainda não planejou. O item é só dos reembolsos ("Fatura sem reembolso", "Lançar os 4
     reembolsos"), e Ignorar o tira da fila. Só vem quando nenhuma Entrada pode já ser esse
     reembolso (`missingPaybacks`): a fatura anterior ainda vai vencer, então o dinheiro desta não
     chegou; desde a última que venceu, toda Entrada com o nome do cartão está no dia de uma fatura
     e cabe nela; nenhuma com outro nome já se lê como o reembolso (a mesma conta de Faturas); e
     nenhuma fatura desse cartão tem mudança para lançar antes. Fora disso o Neko fica quieto, como
     também no cartão de quem paga "Quando o Pix cair". Na gravação, se o dia ganhou uma linha com
     esse nome enquanto isso, o Neko recusa em vez de somar outra (`was` 0 em `planCellEdit`).
   - **Fatura que subiu ou caiu.** O item diz o que mudou e quanto ("6 compras novas na fatura",
     R$ 421,04) e mostra as compras do banco que fazem essa diferença (`linesBehind`), as maiores
     primeiro: três à vista, o resto numa linha "Mais 3 compras e um ajuste" com a soma. O ajuste é o
     centavo que o banco arredonda nas parcelas (até R$ 0,10), e aparece como "Arredondamento do
     banco" com a lista aberta. Assim as linhas à vista sempre somam a diferença, mesmo com a lista
     fechada. O botão diz quanto lança ("Lançar R$ 421,04").
   - **Fatura que não bate.** Se nenhuma compra soma a diferença, o cartão mostra o total do banco,
     quanto ele fica acima ou abaixo do valor da planilha e uma pergunta: "No app do Itaú, a fatura é
     R$ 2.000,00?", com o porquê embaixo (`ask`, `QueueItem`). Vale para toda fatura do item que muda
     sem compra que explique, para mais ou para menos: a pergunta é sobre a primeira ainda aberta
     (`unsureOf`), a mesma que Outro valor corrige. As respostas são os botões, iguais entre si, para
     nenhum dos dois parecer o toque seguro: "Sim, lançar" e "Não, outro valor" (ou "Não, ignorar"
     quando a fatura já fechou e o total é o final). O Ignorar de uma fatura aberta fica no "···" do
     alto. Com os valores escondidos, a única resposta é "Mostrar valores para conferir": um total a
     conferir nunca é lançado às cegas.
     Uma fatura fechada cujo total não é a soma do que o banco listou (fora o arredondamento) cai
     sempre aqui: a planilha pode já ter todas as compras listadas, e as que somassem a diferença
     seriam coincidência. Quando os cartões da conta dividem uma fatura só (`shared`), a pergunta usa
     o total dela, que é o que o app do banco mostra, e o porquê diz de quais cartões é e em que
     linha a diferença entra ("É o total de Itaú Gold e Itaú Lia. O Itaú não mandou as compras que
     explicam a diferença: ela entra na linha Itaú Gold.").
   - **Outro valor** (fatura aberta que não bate, como o ajuste de conciliação do YNAB): a pergunta
     vira "Quanto está no app do Itaú?" com um campo vazio e, com reembolso, "Como o cartão é de
     outra pessoa, o reembolso vai para o mesmo valor." (ou diz quanto já voltou e sai da conta). A
     caixa mostra o que vai para a planilha enquanto o valor é digitado. O app manda o rascunho
     de sempre e `adjust: { due, amount }`; o Worker relê a fila, confere que o item e o rascunho
     são os mesmos (`adjustedLaunch`) e refaz o rascunho com o valor digitado (`adjustCardDraft`,
     reembolso menos `paidAhead`, mesmo o que já estava no valor do banco). Junto com a decisão de lançado, guarda a diferença do banco
     como ignorada (`adjustKey`: a chave do cartão com `:ajuste:<id>`, ligada ao lançamento), para
     a fatura não voltar à fila até o banco mudar de novo; essa chave não aparece em "N
     ignorados" e sai com o Desfazer. Repetir o mesmo envio devolve o resultado guardado.
     Enquanto ele está aberto, o deck não pagina (contagem e deslizar param) para nada digitado se
     perder; Esc (no site) e Voltar (no Android) são Cancelar, e um valor que não dá para ler marca o
     campo com erro ("Escreva o valor como 42,50"). O total do banco, a pergunta e o "···" saem da
     tela, para nada contradizer o valor digitado; o botão diz o valor lido ("Lançar R$ 1.950,00",
     na mesma fileira do Cancelar); no Android, o Concluído do teclado guarda o teclado e leva ao
     Lançar, que é quem grava. O valor aceita "1.950,00", "1950" e "42.50" (um ponto com um ou dois
     dígitos no fim é decimal); "42.50." ou "1.950.5" não são valor (`toCents`), para uma marca a
     mais nunca virar cem vezes o valor.
   - **O cartão de cada item** é o mesmo: de quem é (logo, nome, de onde veio e quando), o valor, a
     caixa com antes → depois de cada célula (`lines`, `linesOf`) e as respostas. Uma cheia por
     cartão (Lançar, com o valor da opção escolhida), Ajustar quando o item deixa, e "···" com "Ver o dia na planilha" e
     Ignorar. O aviso de Desfazer diz o que foi feito e quanto ("Lançado: Fatura do Cartão Azul,
     R$ 421,04", "Ignorado: Feira do Bairro"), com o nome e o valor da opção lançada, e a tecla Z
     aperta Desfazer de qualquer ponto de Hoje enquanto ele está na tela (fora de um campo de texto).
     Se o Desfazer falha, o aviso diz por quê e o botão continua ali; a resposta de um Desfazer que
     chega depois do lançamento seguinte não tira o aviso dele, e a falha espera a vez e diz de qual
     item é ("Não desfez: Feira do Bairro, R$ 42,50"). Enter segurado lança um item só.
     Com os valores escondidos, a frase dita à Mia some inteira: o valor pode estar por extenso.
   - **Ajustar e Lançar à mão** são a mesma folha: o valor grande, como pagou, o nome, o dia (Hoje,
     Ontem, Outro dia) e a caixa com antes → depois. No site a conta da caixa é feita na hora, com o
     motor; o Android pergunta ao Worker (`POST /api/entries/lines`, que não grava nada), mostra a
     linha com "—" enquanto espera e diz quando a prévia não veio. O que falta é dito acima do Lançar
     ("Falta o nome"), e um dia que a planilha ainda não tem desliga o botão. Ajustar muda só valor,
     dia e nome; trocar o nome no mesmo dia troca a linha no lugar (`rename`), sem tirar e pôr outra.
   - Reembolso pago aos poucos: um Pix antes do vencimento, de quem já pagou o cartão de volta (ou
     de nome parecido com o do cartão), vem como "Reembolso adiantado": Entrada com o nome do
     cartão no dia do Pix, e o reembolso planejado da fatura seguinte baixa o mesmo tanto. A
     conferência do reembolso desconta o que chegou desde o vencimento anterior, e nada disso conta
     como renda do dono. Se um reembolso dela de um vencimento passado (até 31 dias) ainda não
     chegou, o Pix dela paga esse primeiro: vem como "Reembolso atrasado", Entrada no dia do Pix com
     o nome do reembolso e a palavra "atrasado" ("Cartão Lia atrasado"), e o reembolso atrasado
     baixa o mesmo tanto, em vez de mexer na fatura seguinte. Com esse nome a conferência do
     reembolso da fatura seguinte não conta esse dinheiro como adiantado (só uma Entrada com o nome
     exato do cartão conta), e ele também não conta como renda do dono. Uma linha de
     reembolso só é corrigida por dinheiro de quem paga (quem já pagou o cartão ou nome parecido),
     nunca pelo dinheiro do próprio dono, como o que sai de um cofrinho.
   - Parte de outra pessoa (Faturas › De quem é): a parte marcada de uma compra num cartão do
     dono vira Entrada no dia em que cada fatura vence, de hoje em diante, como o método planeja o
     que vai ser pago de volta ("no dia previsto que você deve receber"): uma linha por loja e
     pessoa ("Loja de Móveis Bia"), e uma por vencimento numa parcela, até a última. Uma linha já
     planejada com o nome da pessoa e uma palavra da loja, em qualquer dia do mês do vencimento
     (o dia em que o dono espera o dinheiro), vale como essa parte: fica no dia dela e só é
     corrigida se o valor mudou; a de uma marca tirada sai da planilha. Para quem o dono
     escolheu "Quando o Pix cair" (`onArrival`), nada é planejado: o Pix vem como Entrada quando
     chega.
   - Dinheiro para uma conta sua: pergunta uma vez se ela é de guardar. Para ela, Saída em
     `Reserva:`; de volta dela, Entrada em `Reserva:`. O que acontece dentro dela não vira item.
     Um Pix lançado como guardado faz a próxima vez da mesma origem vir como guardado.
   - Reservas e Cofrinhos de dentro da conta (Mercado Pago): pôr e tirar dinheiro deles não vira
     item, o saldo da conta já os conta. Quando o banco fica com parte do resgate, ele lista o que
     saiu do Cofrinho ("Liberação de dinheiro", R$ 15,00) e, à parte, o que chegou ("Dinheiro
     retirado Cofrinho X", R$ 14,92): só a diferença vira item, no Diário ("Desconto resgate
     Cofrinho X", R$ 0,08).
   - Rendimento que o banco não lista (`unlistedYield`, em `yields.ts`): o Mercado Pago soma o que o
     Cofrinho rende ao saldo e deixou de pôr isso no extrato. O Neko não calcula rendimento: o valor
     é o que o saldo tem a mais que a planilha, já contando o que está em Para lançar, e vem como
     Entrada nova com o nome que a planilha dá aos rendimentos ("Rendimentos", se ele começa de
     outro jeito). É um por dia útil (sem feriado bancário, `isBankDay`), no último deles, mesmo que
     junte vários dias, e cabe num rendimento: até R$ 0,70 por R$ 1.000,00 de saldo em cada dia útil
     desde o último, no máximo cinco. Se a diferença pode ter outra origem, ela segue no Saldo:
     - um banco que o Meu Pluggy não leu hoje;
     - duas contas que rendem (já listaram "Rendimentos" ou têm Cofrinho, com menos de 60 dias entre
       a última vez de uma e a da outra), ou nenhuma;
     - Cofrinho mexido hoje;
     - crédito pendente ou ignorado que cabe nela;
     - Entrada de hoje na planilha que cabe nela e o banco não listou;
     - linhas dos últimos dias que o banco ainda não cobrou e somam a diferença.

     Ignorado, o valor volta para o Saldo e entra na soma do próximo dia. A linha de um rendimento
     não casa com dinheiro que alguém mandou (Pix, TED) e não explica diferença no "Saldo bate"; a
     de hoje conta como já no saldo do banco quando ele tem esse tanto a mais.
   - Só o confirmado (pendente espera), só os últimos 40 dias. Ignorado e lançado não voltam
     (`queue_decision`, migração 0009); desfazer traz o item de volta.
   - "Saldo bate": o Saldo de ontem contra a soma das contas correntes (sem as de guardar, com as
     Reservas e Cofrinhos de dentro delas), com o banco que não atualizou hoje nomeado. A diferença
     pode ser lançada como Entrada ou Saída, menos quando é só o banco atrasado: linhas planejadas
     dos últimos dias que ainda não se moveram e somam a diferença (um Pix do dono para si mesmo
     no valor das faturas não as paga: só leva o dinheiro à conta que o banco debita no dia útil
     seguinte). A soma pode ficar a até R$ 5,00 da diferença, e a no máximo um décimo dela: são os
     centavos que o banco não lista (rendimento e desconto de resgate do Cofrinho), e o Saldo
     pergunta só por eles quando o banco mover as linhas. Valem as que chegam mais perto. Ou
     linhas planejadas de hoje que o banco ainda não listou, do lado da diferença
     (Saídas se o banco tem menos, Entradas se tem mais). Um banco pode tirar um pagamento do saldo
     antes de listá-lo (o Mercado Pago lista com atraso), e aí o Saldo de ontem não se separa do que
     saiu hoje. Nesses casos o dia fecha ("Dia fechado") e diz "Aluguel (R$ 1.350,00, 10 nov) ainda
     não aparece no banco.", sem botão; no dia seguinte a conta confere de novo. Um débito pendente
     conta como já saído do saldo, menos a fatura do cartão pendente no dia (o banco agenda o débito
     automático de manhã e tira à noite). Um débito automático de conta (luz, seguro) faz o mesmo e às
     vezes só sai no dia útil seguinte: quando débitos pendentes da última semana somam a diferença
     inteira, o saldo ainda os tem, e eles contam como saídos (bate com o banco, sem botão).
     Quando a diferença pode ser lançada, ela é o último cartão da fila, "Saldo do Nubank": quanto o
     banco tem a mais ou a menos, uma pergunta ("Entrou algo que não está na planilha?"), os dois
     saldos e o que os itens à frente ainda vão mover ("Ainda em Para lançar"), para a conta fechar à
     vista. "Conferir e lançar" abre Lançar à mão preenchido com a diferença; nada é gravado antes.
     Ignorar vale enquanto a diferença for a mesma: quando ela muda, a decisão sai, e o mesmo valor
     meses depois pergunta de novo. Lançar vale até a próxima leitura da planilha: se a diferença
     continua lá (o lançamento foi para outro dia), o cartão volta, para lançar ou ignorar.
   - Banco parado: um banco que o Meu Pluggy não lê há 2 dias ou mais ganha um cartão só dele, acima
     de Para lançar ("O Nubank não atualiza desde 2 out", `stalledBanks`), que diz o que falta por
     causa disso e dá as duas saídas: "Tentar agora" e "Ver no Meu Pluggy". Com banco parado,
     "Conferir e lançar" não vem cheio: a diferença pode ser só o banco atrasado. Sem aviso no
     celular: quando ele volta, o que chegar entra na fila e o aviso da noite já conta.
   - Dia conferido: com Hoje aberto e Para lançar dizendo "Dia fechado" (fila vazia e Saldo
     batendo, ou só esperando o banco), o dia conta na sequência mesmo sem a planilha mudar
     (`POST /api/habit/check`, que confere a fila de novo; guarda o dia em `setting`
     `habit_checks`). Só a tela aberta pede; widget, bloco e leitura em segundo plano nunca. Nada
     é escrito na planilha.
   O app manda um rascunho (`Draft`), nunca células: o Worker transforma em lançamentos
   (`placeDraft`), mostra a prévia e grava (`/api/entries`, um por vez, trava no D1), com Desfazer
   e o interruptor em Ajustes. Na sua vez de gravar, o Worker lê tudo de novo: com o interruptor
   desligado no meio da espera, nada é gravado; um item que já não está na fila (digitado à mão, ou
   lançado em outra aba) é recusado, e o Saldo só vai enquanto a diferença ainda é a mesma. Dois
   Pix iguais são dois lançamentos, mesmo quando a resposta do primeiro se perde: o identificador é
   de um item só, e a linha na planilha é do Pix que foi lançado; o outro continua na fila. Um pedido
   repetido enquanto o primeiro ainda grava espera a vez e recebe o resultado dele. Lançar à mão fica no pé da fila, em Hoje (um botão cheio quando não há
   fila nenhuma para mostrar, como sem banco ligado). O aviso da noite (na hora
   escolhida em Ajustes, 21h por padrão) abre o Neko em Para lançar; ele e o widget contam os mesmos
   itens que a fila mostra, com o cartão do Saldo.
   - Um item por vez ("5 de 6"): cada item guarda o número com que apareceu, e o que foi
     respondido nesta visita continua na conta, mesmo quando Hoje lê de novo sem ele; só volta com
     Desfazer, que o traz de volta mesmo se a leitura seguinte for igual à anterior. O que foi
     respondido fica fora da fila, em qualquer aba, até uma leitura mais nova que a resposta
     (`readAt`): se ela falhar, o item já gravado não é oferecido de novo. O Worker garante o mesmo:
     um item com decisão de lançado por outro envio é recusado ("Este item já está na planilha")
     até o Desfazer. Respondido, o
     foco vai para a primeira resposta do próximo item, ou para o título Para lançar quando não há
     resposta para tocar ou quando o cartão é mais alto que a tela, para o nome do item ficar à vista
     (Lançar desligado, celular em modo toque, fila no fim, ou uma fatura
     que não bate, cujas respostas nunca pegam o foco sozinhas para um Enter não
     gravar um total sem conferir).
   - Tocar em "5 de 6" abre uma folha com a lista do que falta (logo, nome, de onde veio e valor, o
     item da frente marcado) para ir direto a um. Deslizar o cartão para o lado passa ao próximo ou
     volta, sem perder a escolha feita em cada um.
   - **Fila vazia:** "Dia fechado" e o porquê: o saldo da planilha bate com o do banco, falta só uma
     linha planejada aparecer no banco (dita com nome, valor e dia), ou a diferença foi ignorada. A
     sequência tem a sua linha em Hoje e não se repete aqui. Embaixo, já abertos, os lançados hoje e
     os ignorados. Sem saldo do banco para conferir, "Nada para lançar". No pé, "Bancos lidos às 06:00" lê os
     bancos de novo com um toque (003).
   - **Lançados hoje:** com itens na fila, "2 lançados hoje · 1 ignorado" no pé abre a mesma lista
     numa folha. Lista o que o Neko gravou hoje (`entry_op` das últimas 36 horas, só o dia de hoje em
     São Paulo, sem os Fechar o dia), o mais novo primeiro: nome e valor, e o dia e a coluna
     ("4 out · Diário"). Desfazer funciona depois do aviso de 10 s enquanto a célula ainda está como
     o Neko deixou, linha por linha (`launchedView`), e o aviso diz o que voltou ("Desfeito:
     Sorveteria, R$ 23,50", e o mesmo no Desfazer do aviso). Lançamentos na mesma célula voltam do
     último para o primeiro: o de antes não tem botão e diz "Desfaça antes: Sorveteria, R$ 23,50"
     (duas guardadas do mesmo mês também, pela célula da Economia). Se o dono mexeu na célula, a
     linha diz "Mudou na planilha depois. Desfazer daqui apagaria a sua mudança." e leva à planilha.
     "Trazer de volta" devolve um ignorado à fila, na frente.
   - Aba Economia: guardar soma e resgatar subtrai na célula Economia do mês, do jeito do método
     (`=500+500-300`), no mesmo envio da linha em `Reserva:` (`withEconomia`). Ou as duas gravam,
     ou nenhuma. O gravador acha o mês pelo bloco do ano na linha 4 (`ano | Entradas | Economia`)
     e para se a aba mudou ou o ano não tem bloco. A caixa mostra só o que soma ("Economia de out:
     +R$ 500,00"), sem o antes, porque o Neko não lê essa aba.
3. **Diário previsto.** Para quem paga quase tudo no cartão, o método põe no Diário dos dias
   futuros o que um dia costuma custar, para o Saldo à frente não parecer folgado
   (`packages/engine/src/forecast.ts`).
   - **Valor sugerido:** os últimos 90 dias do banco (ou desde que há dados de cartão e de conta,
     com pelo menos 28 dias): compras nos cartões do dono pelo valor cheio (a parcelada conta
     inteira no dia da compra; parcelas seguintes, pagamentos e o cartão de outra pessoa ficam de
     fora) mais Pix e débito que a planilha não planejou (sem contas de guardar). Dividido pelos
     dias e arredondado para cima em reais (`suggestDaily`). O dono aprova ou troca o valor.
   - **Preencher:** em Ajustes › Planilha e lançamentos, cada dia de hoje até dezembro da última aba de ano
     recebe uma linha `R$ X - Previsto` no Diário (`=SUM(X)`), só onde o Diário está vazio ou só
     com a previsão. Uma gravação por aba (`writeForecast`): lê a aba, grava tudo num
     `batchUpdate`, relê e confere cada célula e o Saldo; se algo não bate, a aba volta como era.
     O valor fica salvo (`dailyForecast`, `previstoSince`) só depois que a planilha tem.
   - **Fechar o dia:** um dia que passou com previsão vira um item da fila ("Fechar o dia"), que
     troca a previsão pelo que foi gasto: 0 quando tudo foi no cartão. Um Pix lançado no Diário
     tira a previsão do dia na mesma edição (`dropForecast`). Dias vazios à frente (uma aba de ano
     nova) voltam como item para preencher. Nenhum banco casa com uma linha Previsto.
   - **Bem ou mal:** com a previsão ligada, "Ainda cabem no Diário" é o mês: o Diário × dias do mês
     menos o que o banco mostra gasto antes de hoje. Quando o mês passou do ritmo, Hoje diz quanto dá
     por dia até o fim do mês, quanto era e quanto saiu a mais até ontem ("R$ 81,95 por dia até o fim
     do mês. Eram R$ 95,00. Até ontem, saíram R$ 352,20 a mais."). Hoje, o widget, o aviso das 8h e a
     Mia mudam juntos.
   - **A cada 3 meses:** Hoje mostra o gasto real por dia ("Seu dia tem custado R$ X") ao lado do
     previsto, com "Usar R$ X" e "Manter" (que conta mais 3 meses).
   - **Desligar:** apaga só as linhas Previsto dos dias que vêm; o que o dono escreveu fica.
4. **Mia.** Uma frase vira um item da fila, com o mesmo toque para aprovar. Em Lançar à mão, com a Mia
   ligada, um campo recebe a frase ("farmácia 120 no azul em 3x ontem"), que preenche valor, como pagou, parcelas,
   nome e dia; o dono confere e toca em Lançar, como sempre. Uma chamada ao Haiku com a ferramenta
   `lancamento` obrigatória (`fillEntry`, rota `/api/mia/lancamento`), contada no limite do mês da
   Mia. O motor (`entryFromMia`) só aceita o que confere: cartão que o dono tem, valor positivo, dia
   a menos de um ano de hoje, até 24 parcelas; o resto fica em branco para o dono escolher. A Mia
   nunca grava. Na conversa, a Mia 2 também deixa um lançamento em Para lançar quando o dono pede
   (`propor_lancamento`, 004), aprovado com o mesmo toque; o cartão mostra, entre aspas, a frase em que
   ele contou o gasto.

## Proteções da gravação (Fases 1+)

- A API do Google Sheets não tem trava nem "grave só se não mudou", e não restaura versões de
  planilha. Por isso a segurança fica no Neko: diário próprio, releitura antes, conferência depois e
  desfazer guardando a célula como estava.
- Intervalos protegidos na planilha (Data, Saldo, cabeçalhos, totais e as outras abas) sem
  permissão para a conta do Neko. Na aba Economia, só as células Economia de cada mês ficam livres
  (script `proteger-planilha.gs`, fora do Git).
- A chave do Neko que escreve nunca é a de leitura nem qualquer chave usada fora do Neko.
