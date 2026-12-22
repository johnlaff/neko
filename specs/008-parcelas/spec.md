# Fase 8: Parcelas

## Objetivo

As parcelas estão espalhadas: cada fatura mostra as suas ("4 de 10 · acaba em jun/27"), mas para
saber quanto sai por mês só em parcelas, quanto isso pesa na renda e no teto e quando o peso
diminui era preciso abrir cartão por cartão e somar de cabeça. Esta parte junta tudo numa tela,
sem previsão: só o que já foi comprado.

Critério de aceite: Faturas tem uma linha Parcelas (quando há parcelas) com quantas compras são e
quanto levam nas próximas faturas a pagar, o mesmo número do topo da tela, e um toque abre a tela Parcelas, com o total nas faturas do mês, o que ainda
vem depois dele, cada compra com o quanto já foi pago, quando cada uma acaba e o detalhe de cada
uma; as parcelas de outra pessoa ficam num filtro à parte. Web e Android com os mesmos números.

## Regras que não mudam

- Sem previsão: os meses à frente têm só as parcelas de compras já feitas. Uma compra nova entra
  quando aparece no banco.
- Os números vêm do banco (Open Finance e a fatura em PDF), que manda cada parcela como "n de N".
  A parcela n numa fatura é a n + 1 na seguinte e a n − 1 na anterior; uma fatura que o banco ainda
  não listou leva a parcela mais próxima que ele listou. Nada é estimado além disso.
- Nada é gravado: nem na planilha, nem no banco de dados. A planilha continua sendo a fonte; a tela
  só mostra a conferência que já existe (as faturas da planilha têm as parcelas, ou "Corrigir em
  Para lançar").
- Regras no motor (`installmentPlans` em `packages/engine/src/installments.ts`, com testes) e uma só
  visão para site e Android (`parcels` em `invoicesView`, `apps/neko/src/shared/screens.ts`).

## Decisões

- **Uma compra, de fatura em fatura.** O banco escreve as parcelas futuras com um texto mais curto
  e põe o arredondamento na primeira (`samePurchase`), então cada compra é seguida fatura a fatura,
  e não pelo texto. Um plano que o banco pôs inteiro numa fatura só, compras à vista e estornos
  ficam de fora.
- **O mês** é o das próximas faturas a pagar (`invoiceMonth`).
- **Três números em cima** (direção A, dezembro de 2026): quanto as faturas do mês levam em
  parcelas, quanto ainda vem depois dele (`after`) e quando cai a última. O peso na renda, a
  comparação com o mês anterior e as colunas mês a mês saíram da tela: a pergunta dela é quando
  isso acaba, e quem diz se o mês cabe é o teto, em Hoje, que já conta as parcelas. A API ainda
  manda esses números para as versões antigas do app.
- **Conferência no topo, só quando falta algo:** quanto falta de parcelas na planilha e em que
  fatura, com "Corrigir em Para lançar". Com tudo certo, a tela não diz nada.
- **Cada compra** é uma linha com "Parcela n de N", até quando vai e um traço por parcela, cheio
  até a deste mês; o nome do cartão só aparece quando há mais de um. Os meses com ano seguem o
  formato das faturas ("jun/27").
- **Quando acabam:** uma linha do tempo com o mês da última parcela de cada compra e quanto ela
  libera por mês, as que acabaram no mês anterior antes delas, e no fim o mês em que as faturas
  ficam sem parcelas.
- **De quem é.** A marca de Faturas › De quem é (006) vale para o plano inteiro: tocar numa compra
  abre o cronograma e o mesmo formulário. Uma compra de outra pessoa sai da renda e do teto e vai
  para o filtro dela; uma dividida aparece dos dois lados, cada um com a sua parte; as compras do
  cartão de outra pessoa (o adicional) são todas dela e não têm o que marcar.
- **Cartões sem detalhe do banco** (uma fatura que só chega pelo e-mail de fatura fechada, por
  exemplo) não mostram parcelas; a tela diz quais ficaram de fora.

## Fatias

1. Motor e visão (`installmentPlans`, `parcels` e `parcelsUntil` no contrato da API), com testes.
2. Site: linha em Faturas, tela `?parcelas=true`, filtro por pessoa e detalhe com "De quem é?".
3. Android: as mesmas telas (`ui/Parcels.kt`), com os prints do Roborazzi.

## Fora do escopo

- Compras futuras ou "e se" no gráfico: isso é o Simular (007).
- Antecipar parcelas: o app de cada banco já faz, e o Neko não move dinheiro.
- Filtro por cartão ou loja: com uns 10 parcelamentos a lista por mês basta, e cada linha diz o
  cartão quando há mais de um.
- Carnês e financiamentos, que ficam na planilha como contas fixas, fora dos cartões.
- Para depois: a Mia responder sobre parcelas e o resumo de domingo avisar quando uma acaba.
