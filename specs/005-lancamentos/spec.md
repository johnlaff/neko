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
     R$ 0,10). No cartão de outra pessoa, o dono diz se o reembolso planejado acompanha ("Fatura e
     reembolso" ou "Só a fatura", com "Como é calculado" embaixo dizendo o que cada um escreve e que,
     com só a fatura, o reembolso fica em Para lançar), e a linha
     do reembolso diz por quê, numa linha só dela ("Reembolso igual ao total da fatura", ou
     "Reembolso: fatura menos o que já voltou"). O item
     diz quanto a fatura subiu ou caiu ("Subiu R$ 639,90", "17 compras de 11 a 14 dez") e mostra
     as compras do banco que fazem essa diferença (`linesBehind`), as maiores primeiro, como um
     recibo: três à vista, o resto numa linha "Mais 14 compras" com a soma, e os centavos que o
     banco arredonda nas parcelas (até R$ 0,10) numa linha "Arredondamento do banco". Assim as
     linhas à vista sempre somam a diferença, mesmo com a lista fechada. Se nenhuma compra soma a
     diferença, um aviso com triângulo diz que as compras do banco não somam essa diferença e
     manda conferir no app do banco se a fatura é o valor novo, em negrito ("se a fatura de 12 jan
     é R$ 3.312,54", `bill` em `BillPurchases`), e diz o que fazer se não for ("use Outro
     valor", ou "use Ignorar" quando a fatura já fechou, `closed`); o botão diz o valor que
     grava ("Lançar R$ 3.312,54", ou "Lançar o total do banco" com mais de uma fatura), contornado
     e não cheio, ao lado de Outro valor, para nenhum dos dois parecer o toque seguro, e as
     compras recentes ("3 compras recentes, até 4 out") ficam atrás de um toque, para ninguém
     tentar somá-las. Com os valores escondidos, esse botão vira "Mostrar valores para conferir":
     um total a conferir nunca é lançado às cegas.
   - **Outro valor** (fatura aberta que não bate, como o ajuste de conciliação do YNAB): um campo
     vazio "Valor da fatura no app do banco", com "O banco informou R$ X" embaixo e, com reembolso,
     "O reembolso segue o valor que você escrever" (ou "…, menos R$ Y que já voltou"). O app manda o rascunho
     de sempre e `adjust: { due, amount }`; o Worker relê a fila, confere que o item e o rascunho
     são os mesmos (`adjustedLaunch`) e refaz o rascunho com o valor digitado (`adjustCardDraft`,
     reembolso menos `paidAhead`, mesmo o que já estava no valor do banco). Junto com a decisão de lançado, guarda a diferença do banco
     como ignorada (`adjustKey`: a chave do cartão com `:ajuste:<id>`, ligada ao lançamento), para
     a fatura não voltar à fila até o banco mudar de novo; essa chave não aparece em "N
     ignorados" e sai com o Desfazer. Repetir o mesmo envio devolve o resultado guardado.
     Enquanto ele está aberto, o deck não pagina (setas, contagem e deslizar somem) para nada
     digitado se perder; Esc (no site) e Voltar (no Android) são Cancelar, e um valor que não dá
     para ler marca o campo com erro ("Escreva o valor como 42,50").
     Com o campo aberto, o recibo da fatura, as linhas da planilha, "Ver o dia" e Ignorar saem da
     tela, para nada contradizer o valor digitado; o botão diz o valor lido ("Lançar R$ 1.950,00",
     na mesma fileira do Cancelar); no Android, o Concluído do teclado guarda o teclado e leva ao
     Lançar, que é quem grava. O valor aceita "1.950,00", "1950" e "42.50" (um ponto com um ou dois
     dígitos no fim é decimal); "42.50." ou "1.950.5" não são valor (`toCents`), para uma marca a
     mais nunca virar cem vezes o valor.
   - Embaixo, sem movimento do banco, o toque que abre as células inteiras da planilha diz "Ver o
     dia na planilha" (ou "Ver os 2 dias na planilha"); as datas curtas vêm como "12 nov". O aviso
     de Desfazer diz o que foi feito e quanto ("Lançado: Fatura Cartão Azul, R$ 3.259,11",
     "Ignorado: Pix Feira do Bairro"), e a tecla Z aperta Desfazer de qualquer ponto de Hoje
     enquanto ele está na tela (fora de um campo de texto).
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
   - Só o confirmado (pendente espera), só os últimos 40 dias. Ignorado e lançado não voltam
     (`queue_decision`, migração 0009); desfazer traz o item de volta.
   - "Saldo bate": o Saldo de ontem contra a soma das contas correntes (sem as de guardar, com as
     Reservas e Cofrinhos de dentro delas), com o banco que não atualizou hoje nomeado. A diferença
     pode ser lançada como Entrada ou Saída, menos quando é só o banco atrasado: linhas planejadas
     dos últimos dias que ainda não se moveram e somam a diferença (um Pix do dono para si mesmo
     no valor das faturas não as paga: só leva o dinheiro à conta que o banco debita no dia útil
     seguinte), ou linhas planejadas de hoje que o banco ainda não listou, do lado da diferença
     (Saídas se o banco tem menos, Entradas se tem mais). Um banco pode tirar um pagamento do saldo antes de listá-lo (o Mercado Pago lista
     com atraso), e aí o Saldo de ontem não se separa do que saiu hoje. Nesses casos Para lançar
     diz "Tudo lançado" e "Aluguel (R$ 1.350,00, 10 nov) ainda não aparece no banco.", sem botão;
     no dia seguinte a conta confere de novo. Um débito pendente conta como já saído do saldo,
     menos a fatura do cartão pendente no dia (o banco agenda o débito automático de manhã e tira
     à noite). Um débito automático de conta (luz, seguro) faz o mesmo e às vezes só sai no dia
     útil seguinte: quando débitos pendentes da última semana somam a diferença inteira, o saldo
     ainda os tem, e eles contam como saídos (bate com o banco, sem botão).
   - Banco parado: um banco que o Meu Pluggy não lê há 2 dias ou mais é dito uma vez na tela
     ("Sem atualizar: Inter desde 12 nov", `stalledBanks`): em âmbar embaixo do número de Hoje,
     porque "Ainda cabem" conta o que os bancos mostram e a fila calma pode estar só sem notícia
     dele. Só sem esse número (nenhum cartão na planilha) o aviso desce para Para lançar, ou para o
     Saldo com a fila vazia. Com banco parado, "Lançar a diferença" vem contornado e não cheio: a
     diferença pode ser só o banco atrasado. Sem aviso no celular: quando ele volta, o que chegar
     entra na fila e o aviso da noite já conta.
   - Dia conferido: com Hoje aberto e Para lançar dizendo "Tudo lançado" (fila vazia e Saldo
     batendo, ou só esperando o banco), o dia conta na sequência mesmo sem a planilha mudar
     (`POST /api/habit/check`, que confere a fila de novo; guarda o dia em `setting`
     `habit_checks`). Só a tela aberta pede; widget, bloco e leitura em segundo plano nunca. Nada
     é escrito na planilha.
   O app manda um rascunho (`Draft`), nunca células: o Worker transforma em lançamentos
   (`placeDraft`), mostra a prévia e grava (`/api/entries`, um por vez, trava no D1), com Desfazer
   e o interruptor em Ajustes. Lançar à mão no botão de mesmo nome da tela Hoje, logo abaixo de Para lançar (cheio quando
   não há nada para lançar). O aviso da noite (na hora
   escolhida em Ajustes, 21h por padrão) abre o Neko em Para lançar.
   - Um item por vez ("5 de 6"): cada item guarda o número com que apareceu, e o que foi
     respondido nesta visita continua na conta, mesmo quando Hoje lê de novo sem ele; só volta com
     Desfazer, que o traz de volta mesmo se a leitura seguinte for igual à anterior. O que foi
     respondido fica fora da fila, em qualquer aba, até uma leitura mais nova que a resposta
     (`readAt`): se ela falhar, o item já gravado não é oferecido de novo. O Worker garante o mesmo:
     um item com decisão de lançado por outro envio é recusado ("Este item já está na planilha")
     até o Desfazer. Respondido, o
     foco vai para a primeira resposta do próximo item, ou para o título Para lançar quando não há
     resposta para tocar (Lançar desligado, celular em modo toque, fila no fim, ou o Lançar e o
     Outro valor de uma fatura que não bate, que nunca pegam o foco sozinhos para um Enter não
     gravar um total sem conferir).
   - Tocar em "5 de 6" abre a lista do que falta (o número de cada um, nome e valor, o item da
     frente marcado) para ir direto a um; ↑ ↓ Home End andam nela, Esc ou um toque fora fecha e
     devolve o foco à contagem, e o foco saindo dela também fecha. Pular continua sendo →.
   - **Lançados hoje:** com Lançar ligado, "N lançados hoje" divide uma linha só com "N
     ignorados" ("2 lançados hoje · 1 ignorado", atrás de um toque, debaixo de Atualizar, que fica
     à vista); aberta com os dois, cada lista leva o nome ("Lançados hoje", "Ignorados"). Lista o
     que o Neko gravou hoje (`entry_op` das últimas 36 horas, só o dia de hoje
     em São Paulo, sem os Fechar o dia), o mais novo primeiro: nome e valor, e o dia e a coluna
     ("4 out · Diário"). Desfazer funciona depois do aviso de 10 s enquanto a célula ainda guarda o
     que o Neko escreveu (`launchedView`), e o aviso diz o que voltou ("Desfeito: Sorveteria,
     R$ 23,50", e o mesmo no Desfazer do aviso); se ela mudou, uma terceira linha diz "Mudou na
     planilha · desfaça lá" e não há Desfazer. Desfazer e Trazer de volta ficam no tom do Ignorar.
   - Aba Economia: guardar soma e resgatar subtrai na célula Economia do mês, do jeito do método
     (`=500+500-300`), no mesmo envio da linha em `Reserva:` (`withEconomia`). Ou as duas gravam,
     ou nenhuma. O gravador acha o mês pelo bloco do ano na linha 4 (`ano | Entradas | Economia`)
     e para se a aba mudou ou o ano não tem bloco. A fila mostra a mudança ("Economia de out:
     +R$ 500,00"), porque o Neko não lê essa aba.
3. **Diário previsto.** Para quem paga quase tudo no cartão, o método põe no Diário dos dias
   futuros o que um dia costuma custar, para o Saldo à frente não parecer folgado
   (`packages/engine/src/forecast.ts`).
   - **Valor sugerido:** os últimos 90 dias do banco (ou desde que há dados de cartão e de conta,
     com pelo menos 28 dias): compras nos cartões do dono pelo valor cheio (a parcelada conta
     inteira no dia da compra; parcelas seguintes, pagamentos e o cartão de outra pessoa ficam de
     fora) mais Pix e débito que a planilha não planejou (sem contas de guardar). Dividido pelos
     dias e arredondado para cima em reais (`suggestDaily`). O dono aprova ou troca o valor.
   - **Preencher:** em Ajustes › Planilha, cada dia de hoje até dezembro da última aba de ano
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
4. **Mia.** Uma frase vira um item da fila, com o mesmo toque para aprovar. Em Lançar, com a Mia
   ligada, "Numa frase" ("farmácia 120 no azul em 3x ontem") preenche valor, como pagou, parcelas,
   nome e dia; o dono confere e toca em Lançar, como sempre. Uma chamada ao Haiku com a ferramenta
   `lancamento` obrigatória (`fillEntry`, rota `/api/mia/lancamento`), contada no limite do mês da
   Mia. O motor (`entryFromMia`) só aceita o que confere: cartão que o dono tem, valor positivo, dia
   a menos de um ano de hoje, até 24 parcelas; o resto fica em branco para o dono escolher. A Mia
   nunca grava. Na conversa, a Mia 2 também deixa um lançamento em Para lançar quando o dono pede
   (`propor_lancamento`, 004), aprovado com o mesmo toque.

## Proteções da gravação (Fases 1+)

- A API do Google Sheets não tem trava nem "grave só se não mudou", e não restaura versões de
  planilha. Por isso a segurança fica no Neko: diário próprio, releitura antes, conferência depois e
  desfazer guardando a célula como estava.
- Intervalos protegidos na planilha (Data, Saldo, cabeçalhos, totais e as outras abas) sem
  permissão para a conta do Neko. Na aba Economia, só as células Economia de cada mês ficam livres
  (script `proteger-planilha.gs`, fora do Git).
- A chave do Neko que escreve nunca é a de leitura nem qualquer chave usada fora do Neko.
