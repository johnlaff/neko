# Fase 7: Simular

## Objetivo

O "e se" do próprio método: na aula de análises e cenários, o aluno digita na planilha uma compra,
um freela ou um empréstimo, vê os saldos mudarem e desfaz com Ctrl+Z. No Neko isso acontece numa
tela à parte, sem tocar na planilha, e responde também como os próximos meses ficam com o gasto do
dia a dia que a planilha ainda não tem.

Critério de aceite: Simular, aberto por "Simular uma compra" no topo do Mês (e pelo atalho no ícone do Android), mostra
os saldos dos meses à frente sob um ritmo e com até 8 "e se", na web e no Android com os mesmos
números, e nada do que se faz ali fica salvo.

## Regras que não mudam

- Nada é salvo e a planilha nunca é tocada: os saldos dela ficam como estão, e o cenário só mexe em
  cópias. Sair da tela esquece tudo. Com mudanças digitadas, sair pergunta antes ("Sair e apagar
  as mudanças?"), na web e no Android; na web, o segundo Esc sai sem perguntar de novo, porque a
  barra já avisou "Esc de novo sai e apaga as mudanças".
- Sem previsão própria além do ritmo escolhido pelo dono: nenhum gasto mínimo é inventado. Num mês
  em que as faturas já levam o ritmo inteiro, o cenário supõe que nada mais é gasto, a resposta diz
  que o dia a dia desses meses ficou fora da conta (o real tende a ser pior) e não oferece "dá para
  guardar".
- Regras no motor (`packages/engine/src/scenario.ts`, `simulate`) e uma só visão para site, Android
  e Mia (`scenarioView` em `apps/neko/src/shared/screens.ts`).

## Decisões

- **Ritmos** (`Pace`), como os meses à frente levam o dia a dia que a planilha ainda não tem:
  - `planilha`: só o que já está na planilha.
  - `teto`: o teto do mês de Ajustes (cartões e Pix, 006). É o padrão quando há teto, porque é o
    plano do próprio dono.
  - `media`: a média dos últimos 3 meses completos.

  Parcelas que caem dentro do ritmo saem do dia a dia, não somam a ele, como o método ensina.
- **"E se"** (`Change`), até 8 (`MAX_CHANGES`):
  - `compra`: hoje, em N parcelas a partir da próxima fatura do cartão escolhido entre os do dono
    (`cards`); sem escolha, o principal;
  - `pix`: hoje, no Pix ou débito, sai da conta na hora;
  - `entrada` e `saida`: um valor num dia, repetido no mesmo dia por até 24 meses (`MAX_REPEAT`).
- **Rotas** (com sessão, só leitura): `POST /api/scenario` responde um ritmo; `POST /api/scenarios`
  responde todos de uma vez, e o Android usa esta para a troca de ritmo nunca esperar a rede. O corpo
  pode vir vazio (`{}`): sem ritmo vale o padrão, sem "e se" fica a planilha sob o ritmo.
- **O que uma mudança tira de "Ainda cabem"** (`ScenarioResult.cycle`, `onPlan`): só o que o plano
  de Hoje mede. Com o ciclo de um cartão, as compras nesse cartão; com o teto, as faturas do mês dele
  e o Pix; com o Diário previsto, todas. Uma compra que cai na fatura de outro mês não mexe nele e
  a tela não diz que mexe.
- **Tela** (direção A, dezembro de 2026): em cima, o menor saldo daqui até o fim da planilha, num
  cartão tracejado com "Simulação". Nunca num topo colorido: a cor é do que está na planilha. Depois
  "E se…" com Compra, Entrada e Saída (atalhos C, E e S no site), o ritmo, e o gráfico com o fim do
  período, "Dá para guardar" e a tabela "Mês a mês".
- **Folha da mudança:** cada "e se" abre numa folha com uma pergunta ("E se eu comprar…") e
  responde embaixo enquanto a pessoa digita: o que sobra em "Ainda cabem", quanto o dia a dia perde
  por mês e quanto o menor saldo cai, ou a quanto ele vai quando fica abaixo de zero. Tudo ali é
  dessa mudança sozinha; o resultado com todas juntas é o da tela. Compra escolhe o cartão ou Pix e as parcelas em botões; Entrada e
  Saída, o dia e quantas vezes repete. As mudanças ficam empilhadas na mesma folha e fechar mantém
  o que foi digitado; só uma mudança deixada sem valor some. No Android, sem conexão a folha não
  mostra a resposta de outro valor: diz que a simulação não mudou e oferece "Tentar de novo".
- **Movimento e palavras:** os números abrem já no valor (sem contar do zero), o gráfico e os
  números trocam de resposta com movimento (`useMorph.ts` no site), tirar uma mudança pode ser
  desfeito, e "Como é calculado" explica em frases curtas. O gráfico e a tabela "Mês a mês" chamam a
  linha de base de "Só a planilha", o mesmo nome do ritmo que não soma nada (a planilha como está, sem
  ritmo e sem mudanças); ao lado da simulação essa linha é tracejada, também na legenda (forma, não só
  tom: DESIGN.md regra 9), e sozinha ela é a resposta e fica inteira; a marca tracejada diz o ritmo
  escolhido ("Com o teto →", "Com a média →").
- **Posso comprar?** (004) lê o mesmo cenário com e sem a compra.

## Fora do escopo

- Guardar cenários, comparar vários lado a lado ou mandar um cenário para a planilha.
- Prever renda, reajuste ou gastos que o dono não escolheu.
