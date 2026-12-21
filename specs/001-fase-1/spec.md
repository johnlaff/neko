# Fase 1: motor, leitura da planilha e web no celular

## Objetivo

Ler a planilha e mostrar, no celular, o que ela não mostra sozinha: quanto ainda cabe no cartão, a
fatura prevista de cada cartão, a saúde da planilha e o fim do mês com o diário previsto caindo nas
faturas. Nesta fase o Neko só lia; a gravação, sempre com o toque do dono, veio na 005.

Critério de aceite: o saldo recalculado bate com a coluna Saldo da planilha real (divergências
viram itens de saúde), e o "ainda cabem" faz sentido para o ciclo atual dos cartões.

## Regras do método implementadas

- Saldo = saldo do dia anterior + entrada − (saída + diário). Divergência é reportada uma vez e o
  cálculo se reancora no valor da planilha.
- Fatura de cartão = linha da nota de Saída sob `CARTÕES`/`FATURAS` na data de vencimento.
  Fechamento no mesmo mês se o dia de fechamento < dia de vencimento; senão, no mês anterior.
  Compra no dia do fechamento entra nessa fatura. Fechamento desconhecido = vencimento − 7 dias
  (marcado como estimado, ajustável: "≈ 5 nov" numa data solta, "Deve fechar em 3 dias" numa frase, e "Deve fechar: 5 out" no lugar de "Fecha" na página do cartão).
- Sem previsão própria: o saldo de cada dia é o da planilha. Um mês à frente sem diário e sem
  fatura do dono vira aviso ("ainda sem gastos previstos"), e o "dá para guardar" não olha além
  dele, porque ali o saldo está alto demais.
- Aviso de saldo negativo também quando o saldo de hoje já está abaixo de zero: diz quando volta
  ao positivo e quanto falta no pior dia. O simulador de parcelas confere cada dia a partir da
  primeira parcela, não só o fim do mês.
- Diário previsto: ajuste do usuário; senão o maior entre a nota "previsão do diário" da planilha
  e a média real (cartões + diário) dos últimos 3 meses completos, arredondada para cima. O método
  manda usar a média real e não baixar a previsão para a planilha ficar verde.
- Ainda cabem (Hoje) = orçamento − o que já foi gasto, nunca dividido pelos dias que faltam: o
  diário do método é média, e gastar mais num dia não baixa os seguintes. Três modos
  (`CanSpend.mode`): `cycle`, a fatura aberta do cartão principal contra o plano do ciclo
  (padrão = diário previsto × dias do ciclo); `month`, com o Diário previsto ligado, o gasto do mês
  contra o Diário (005, Fase 3); `cards`, com o teto do mês em Ajustes, as faturas do dono do mês
  que vem mais o Pix contra o teto (006).
- Hoje mostra a resposta primeiro, num topo na cor do estado do mês (verde no ritmo, âmbar acima
  dele ou de 75% do teto em diante, coral depois de passar, marrom sem cartão), tudo em branco
  sobre a cor, com a hora em que a planilha foi lida, o olho, ler de novo e a engrenagem de Ajustes
  (o nome da tela fica para leitores de tela) (quanto ainda cabe, ou quanto passou, e os dias que faltam; no
  ciclo do cartão, o dia em que ele fecha, com "≈" quando o fechamento é estimado) e, embaixo, uma
  régua com legenda: branco até o gasto e um branco mais claro onde passou do ritmo ou do teto, com um
  traço no ritmo (no previsto até ontem com o Diário) ou no teto (com o teto do mês, que não tem
  ritmo igual, e depois de passar). Depois de passar: só branco até o teto e o mais claro do que
  passou. A escala cresce além do teto, então o que passou aparece no tamanho real. Com o teto
  do mês, uma linha diz quanto é de cartões e quanto de Pix, e um chip avisa de 75% em diante e em
  100%. Passou do teto: só o quanto e "Ver as faturas", onde estão as compras, sem meta por dia, e
  uma dica própria explica o que passou. Depois do número vêm Para lançar e Lançar à mão (cheio quando
  não há nada para lançar nem diferença de saldo, discreto quando há); Simular fica no Mês.
  O site abre com a última leitura guardada no aparelho e a hora dela no topo, enquanto pede a nova;
  sair da conta apaga essa cópia, e uma cópia pedida por outra versão do site não é usada. Ajustes
  espera sempre os valores de agora, porque o formulário salva tudo junto.
  Antes da primeira leitura o topo já está lá, neutro, com "Lendo a planilha…" na linha da hora e
  as linhas da resposta em formas de vidro da mesma altura, o topo da altura da última resposta
  nessa largura; a leitura traz só a cor (de uma vez) e os números, e o teclado fica no botão do
  topo onde estava. Quando a cor muda depois de um lançamento ou de um desfazer, ela passa em
  250 ms e o leitor de tela ouve o estado novo ("Passou do teto em R$ …", "No ritmo"). Ler de novo
  e falhar mantém a última leitura na tela, com "Falha ao ler · Lida …" e o ponto no topo; sem
  nenhuma leitura (ou com a planilha fora do formato) o erro fica no lugar da resposta, sob o topo
  neutro com "Falha ao ler" (ou "Sem conexão"), e a planilha é pedida no máximo mais uma vez;
  "Tentar de novo" fica na tela dizendo "Tentando…" até a resposta, com o teclado nele, que depois
  vai para o número. Fora do formato, continua assim até uma leitura dar certo: uma falha depois não
  traz os números antigos de volta.
  V esconde os valores no lugar: o teclado, o que está aberto e o que está em andamento continuam.
  Um campo com valor vira pontos até a pessoa entrar nele para escrever. A tecla de uma aba apertada
  num controle da tela leva o teclado ao nome da próxima tela. Numa janela muito estreita (celular
  com zoom de 200%) a barra de abas desce enquanto a página rola para baixo e volta ao rolar para
  cima ou quando o teclado chega nela; o botão da Mia já está na barra desde o primeiro quadro.
- Mês mostra o termômetro do método como calendário: cada dia com a faixa do saldo num traço sob
  o número. Uma marca por dia, como no seletor de data do Material: os dias são números soltos,
  sem quadrado, o dia que o topo lê fica cheio (quando é hoje, o topo diz "Hoje"), só hoje tem
  anel quando outro dia está aberto, e os dias à frente são previsão, com o número em tom secundário e o
  traço tracejado no tom cheio (a legenda diz "Previsão da
  planilha", o mesmo nome dos meses à frente no gráfico do ano).
  Nenhuma marca é esmaecida: todas ficam em 3:1 ou mais (WCAG 1.4.11), e em cores forçadas o
  traço, o anel e o dia lido voltam nas cores do sistema.
- Movimento só como resposta: nada conta, cresce ou entra em cascata ao abrir uma tela (nem a
  primeira aba, nem os gráficos e sugestões de uma conversa da Mia já lida); o número, a régua e o
  resto já chegam no valor. O que o dono causa se move com quatro medidas, iguais no site
  (`--t-*` e `--ease-*` em `styles.css`) e no Android (`Motion.kt`): um valor que muda (lançar,
  desfazer, ou dado novo chegando com a tela aberta) anda em 250 ms; o que abre ou chega (folha,
  próximo item para lançar, troca de aba) entra em 280 ms desacelerando; o que sai vai em 200 ms
  acelerando; a resposta do Simular se redesenha em 360 ms. A folha tem saída. "Reduzir movimento"
  mostra só o estado final. Abertura: a página já nasce na cor do tema; enquanto o código do site
  chega, a marca aparece depois de 200 ms, a linha se desenha e os olhos acendem, uma vez; o
  primeiro quadro do app a substitui, então ela nunca segura a abertura. Se o código não chegar em
  8 s, uma linha oferece "Recarregar" (o app instalado não tem botão de recarregar). No Android é a
  tela de abertura do sistema com a mesma marca animada (menos de 1 s).
- Reembolso: linha de cartão com `#reembolso` ou com Entrada de mesmo valor em até 15 dias não
  conta como gasto seu; cartões marcados como "de outra pessoa" também ficam fora do ritmo.
- Saúde: data vazia, nota que não soma com a célula, saldo que não bate, linha de nota ilegível e
  fatura vencida sem linha na nota de Saída (só a última de cada cartão com fatura nos dois meses
  anteriores; vale até 3 dias de folga em torno do vencimento, e R$ 0,00 conta como lançada).
- Guardado do mês = soma das linhas da nota de Saída sob um cabeçalho que começa com `Invest`
  (`Investimento:`, `INVESTIMENTOS`). Taxa de economia = guardado ÷ entradas, em % inteiro (sem
  entradas, não há taxa), mostrada no Mês ao lado da meta de 20% a 30% das entradas. Custo de vida
  = saídas + diário − guardado. Diário médio (na tela, "Gasto médio por dia", com o nome do método
  embaixo) = diário até hoje ÷ dias passados + faturas do dono no
  mês ÷ dias do mês, só no mês atual e nos que passaram. Nada é previsto: meses futuros só mostram
  o que já está na planilha.
- Sequência (`habit.ts`): um dia conta quando a planilha mudou nele, ou quando o dono conferiu Para
  lançar e não havia nada a lançar (005). Uma falta isolada é perdoada quando o dia seguinte é
  lançado; duas seguidas quebram a sequência.
- "Dia passado sem diário" não vira item de saúde: no modo crédito o diário fica vazio de
  propósito, porque o gasto vai para a fatura. O alerta marcaria todos os dias.

## Decisões

- Um Worker serve API e web (Workers Static Assets). D1 guarda cache de projeções, histórico do
  fim do mês e ajustes. SQL direto, sem ORM: as consultas são poucas e simples, e cada tabela tem
  a sua migração comentada em `apps/neko/migrations/`.
- Login: começou com Google Identity Services e lista de e-mails. Hoje é passkey criada por um
  convite de uso único (002), com sessões no D1; o botão do Google só aparece com
  `GOOGLE_CLIENT_ID` configurado.
- Plano Workers Paid desde 2026-10-19: a leitura completa passou do limite de CPU do plano gratuito.
- Fora da Fase 1, e entregues depois: Android e lembretes (002), Mia (004), Simular (007).
