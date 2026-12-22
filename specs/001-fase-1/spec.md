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
  sobre a cor. A cabeça traz o dia ("Segunda, 5 de outubro"), o olho, ler de novo e a engrenagem de
  Ajustes; a hora da leitura toma o lugar do dia quando alguém pediu para ler de novo, quando a
  leitura falhou ou quando a tela ainda mostra a cópia do aparelho, e fica sempre em "Como é calculado" (o nome da tela fica para
  leitores de tela). A resposta diz o quê ("Ainda cabem no Diário", "Ainda cabem no teto", "Ainda
  cabem no Nubank" ou "Passou do …") e o número, com "24% usado" ao lado
  (`CanSpend.usedPercent`: arredondado para baixo, e nunca abaixo de 101% depois de passar).
  Embaixo, uma barra lisa: branco até o gasto e, depois do ritmo ou do teto, o que passou no tom
  claro do estado; a escala cresce além do teto, então o que passou aparece no tamanho real. As duas
  pontas dizem em palavras o gasto e o todo. Com o teto do mês, a barra e duas linhas separam as
  faturas do mês que vem do Pix e débito do mês.
- Uma caixa por vez no topo, embaixo da barra: com o Diário acima do previsto, quanto dá por dia
  até o fim do mês e quanto era (`CanSpend.perDay`: o que falta do Diário dividido pelos dias que
  faltam, com hoje; é o Diário do método recalculado, não uma meta nova, e só aparece aí); com o
  ciclo do cartão, o dia em que ele fecha ("≈" quando é estimado) e em que fatura cai o que comprar,
  um toque para Faturas; sem nenhuma das duas, a linha da Mia (004).
- "24% usado" abre "Como é calculado" numa folha: a conta em palavras, o que a barra e a cor dizem e
  a hora da leitura. Depois de passar, traz também "Ver as faturas", onde estão as compras.
- Ao rolar no celular, a resposta fica numa faixa de uma linha na borda da tela, na mesma cor (o
  quê, o número e o quanto foi usado). Ela só repete o topo: o leitor de tela a pula, e um
  toque nela volta para o topo, nunca passa para um botão escondido atrás. Janela com menos de 480 de altura não tem faixa.
- Depois do topo vem Para lançar, com Lançar à mão no pé (um botão cheio quando não há fila nenhuma
  para mostrar); Simular fica no Mês. Em seguida, só o que importa no dia: a dica do
  dia do salário ("Dá pra guardar R$ … hoje", uma por vez, com o formulário dentro dela; o que ela diz vale para
  o valor que ela sugere, e um valor maior vira "Passa do que dá pra guardar hoje"; o × a tira até o
  próximo salário, naquele aparelho), os avisos numa lista (dois à vista, "Mais N avisos"), a
  sequência numa linha, Próximos 7 dias (dias inteiros até umas quatro linhas, "Ver mais N dias") e
  a revisão do Diário previsto a cada 3 meses.
- O site abre com a última leitura guardada no aparelho e a hora dela no lugar do dia, enquanto pede
  a nova (o app também); sair da conta apaga essa cópia e não guarda a leitura que ainda estava a
  caminho; uma cópia pedida por outra versão do site não é usada. Ajustes espera sempre os valores
  de agora, porque cada mudança é salva sobre eles.
- Antes da primeira leitura o topo já está lá, neutro, com o dia no lugar dele, as linhas da resposta
  em formas de vidro da mesma altura e, sob a barra, "Lendo a planilha…" ("Ainda lendo a planilha…"
  depois de 8 segundos), que o leitor de tela também ouve; o topo tem a altura da última resposta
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
- Mês (direção A, dezembro de 2026) responde uma pergunta no topo: com quanto o mês termina e se o
  saldo aguenta até lá. O topo tem a cor do mês (`monthState`, em `month.ts`): verde quando nenhum
  dia de hoje em diante fica abaixo de zero, âmbar quando o mês termina positivo mas algum dia não
  ("Fica negativo em 18 out"), coral quando termina negativo, marrom num mês sem nenhum lançamento.
  Num mês que já passou, verde e coral dizem se o saldo subiu ou caiu, e um mês que terminou
  negativo é sempre coral. O número é o saldo da planilha no último dia ("Saldo em 31 out, pela
  planilha"); num mês que passou, "Setembro terminou com" e "Saldo subiu R$ …" no lugar de
  "Simular uma compra". Setas, as teclas ← e →, um deslize no topo e as colunas do ano trocam o mês.
- Saldo dia a dia: uma linha, inteira até hoje e tracejada nos dias à frente ("Próximos dias, pela
  planilha"), coral abaixo de zero, com até duas quedas grandes com nome (`monthFalls`: as que tomam
  20% ou mais da altura; as faturas do dia juntas, ou a linha que mais pesou). Passar o dedo, o mouse
  ou as setas do teclado lê um dia; soltar mostra os lançamentos dele. A linha é um controle
  deslizante para leitor de tela, com o dia e o saldo em palavras. O extrato fica atrás de "Ver
  extrato", no pé do mesmo cartão. O calendário de dias saiu.
- Em volta dela: os totais do método em cartões pequenos, os avisos sobre os meses à frente ("O
  saldo cai R$ …", com "Ver novembro"), "Para onde foi" com cada destino comparado ao mês anterior
  e a reserva (006). Um mês fechado abre com o que conquistou e "Ver o resumo de setembro".
- Movimento só como resposta: nada conta, cresce ou entra em cascata ao abrir uma tela (nem a
  primeira aba, nem os gráficos e sugestões de uma conversa da Mia já lida); o número, a barra e o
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
  conta como gasto seu; cartões marcados como "de outra pessoa" também ficam fora do ritmo. Em
  Faturas, o cartão diz o dia dessa Entrada ("Reembolso dia 12"); "Reembolsada" só depois dele, e
  "Com reembolso" quando só a `#reembolso` diz que volta.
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
  lançado; duas seguidas quebram a sequência. Em Hoje ela é uma linha ("Planilha em dia há 12
  dias" e um fato: o recorde, um marco de 7, 21, 66, 100, 200 ou 365 dias, ou o que falta para continuar), que abre
  uma folha com os últimos 7 dias (`Habit.recent`), a legenda e a regra.
- "Dia passado sem diário" não vira item de saúde: no modo crédito o diário fica vazio de
  propósito, porque o gasto vai para a fatura. O alerta marcaria todos os dias.

## Decisões

- Um Worker serve API e web (Workers Static Assets). D1 guarda cache de projeções, histórico do
  fim do mês e ajustes. SQL direto, sem ORM: as consultas são poucas e simples, e cada tabela tem
  a sua migração comentada em `apps/neko/migrations/`.
- Login: começou com Google Identity Services e lista de e-mails. Hoje é passkey criada por um
  convite de uso único (002), com sessões no D1; o botão do Google só aparece com
  `GOOGLE_CLIENT_ID` configurado.
- Entrar e abrir (dezembro de 2026, igual no site e no app): a entrada é o topo verde de Hoje na tela
  inteira, com a marca, "Sua planilha, lida todo dia.", três linhas do que o Neko faz e um botão só,
  "Entrar com digital ou rosto"; um erro aparece logo acima do botão, com o que fazer, e nada sai do
  lugar. Um aparelho que já entrou abre direto na tela, sem passar pela entrada nem por uma tela de
  espera, enquanto a sessão é conferida (o site guarda no aparelho só que já entrou, `neko.in`); se a
  sessão acabou, a entrada toma o lugar, e entrar de novo pede a planilha outra vez. Sair apaga isso. Entrar e
  sair largam o que foi pedido antes: uma resposta atrasada da sessão anterior não desfaz nenhum dos dois.
  Um convite vencido ou já usado diz isso e dá lugar ao botão de entrar, para quem já tem a chave. Num
  aparelho que nunca entrou, a marca espera a resposta e, depois de 8 segundos, oferece "Recarregar".
- Plano Workers Paid desde 2026-10-19: a leitura completa passou do limite de CPU do plano gratuito.
- Fora da Fase 1, e entregues depois: Android e lembretes (002), Mia (004), Simular (007).
