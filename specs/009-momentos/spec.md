# Fase 9: Virar o mês e os momentos

## Objetivo

O mês fecha e nada marca isso: para saber como foi, era preciso abrir Mês e ler tabelas. O mesmo
vale para a reserva que chega a uma meta ou para a última parcela de uma compra. Esta parte conta
esses fatos quando eles acontecem, um por vez, numa tela inteira e curta, e depois sai da frente.

Critério de aceite: nos primeiros dias do mês, a primeira abertura do dia mostra "Virar o mês", em
páginas; em janeiro, também "Seu 2026"; a reserva, as últimas parcelas e os dias com a planilha em
dia têm a sua tela no dia em que acontecem. No máximo uma por dia, sempre com um X, e um
interruptor em Ajustes desliga todas. Site e Android com as mesmas páginas e as mesmas palavras.

## Regras que não mudam

- Só fatos que já aconteceram, bons ou neutros. Nada julga como o dinheiro foi gasto, nada prevê.
- Nada é gravado na planilha. O que já foi visto fica no banco do Neko (`setting`, chave `moments`).
- As regras moram no motor (`packages/engine/src/moments.ts`) e as páginas prontas em
  `apps/neko/src/shared/stories.ts`: palavras, valores e figuras vêm do Worker, e site e app só
  desenham. O contrato entre os dois é `stories.json`.
- Com os valores escondidos, nenhuma página, figura ou leitor de tela diz um valor.
- A imagem para compartilhar não leva valores em reais, a não ser que a pessoa ligue isso nela.

## Decisões

- **Quais são**, na ordem em que um passa na frente do outro:
  1. *Retrospectiva* ("Seu 2026"), em janeiro: o que entrou e saiu, o mês que mais sobrou, os meses
     com as faturas dentro do teto de hoje, a reserva, os dias em dia e as faturas. Precisa de três
     meses ou mais na planilha.
  2. *Virar o mês*, do dia 1 ao 7: como o mês fechou, o que sobrou do teto, a parte que foi para a
     Economia quando ela cai na faixa do método (20% a 30%) e o teto do mês que começou. Um mês que
     terminou abaixo de zero não vira história: isso é aviso, não momento. O maior saldo de fim de
     mês da planilha toma a primeira página, depois de seis meses de histórico.
  3. *Meta da reserva*: o que foi guardado nos últimos sete dias fez a reserva passar de um degrau.
  4. *Última parcela*: a fatura fechou e está na planilha com a última parcela de uma compra sua,
     listada pelo banco nessa fatura, nunca deduzida da anterior. A tela diz "lançadas", nunca
     "pagas", porque a planilha não diz se a fatura foi paga.
  5. *Dias com a planilha em dia*: 7, 30, 100 e 365 no total, sem precisar serem seguidos.
- **Um por dia, três por mês** além de Virar o mês e da Retrospectiva, e cada um uma vez só, em
  qualquer aparelho: abrir ou dispensar já conta como visto. O aparelho também guarda o que já
  contou: uma leitura antiga, o app sem internet ou um aviso que não chegou ao Worker não trazem o
  momento de volta, e o aviso é mandado de novo na próxima leitura.
- **Quando abre sozinho:** só na primeira abertura normal do dia em Hoje, com a planilha lida agora
  e sem nenhum toque antes disso. Vindo de uma notificação, de um atalho ou com o app já em uso, ele
  espera numa linha no alto de Hoje (abaixo do topo numa janela baixa), com o X ao lado.
- **Nada anda sozinho** nas páginas. Stories de outros apps passam por tempo; aqui a pessoa lê no
  próprio ritmo (WCAG 2.2.2). Seguem pelo botão, pelos lados da tela, deslizando o dedo ou pelas
  setas; só o X e o botão da última página fecham. Em janela baixa ou com letra grande, a página e os
  botões rolam juntos, e o X fica.
- **Para rever:** cada mês fechado guarda o seu resumo em Mês ("Ver o resumo de setembro"), e os
  outros momentos ficam sete dias no mês atual.
- **O teto da Retrospectiva é o de hoje**, e a página diz isso: o Neko não guarda o teto antigo de
  cada mês. Pelo mesmo motivo, o que sobrou do teto em Virar o mês só aparece com um teto escolhido
  e com o banco ligado desde antes do mês começar.
- **Desligado em Ajustes**, nenhum abre nem espera em Hoje; os resumos continuam em Mês.

## Fora do escopo

- Aviso no celular de que há um momento: a mensagem do fim do mês da Mia já existe.
- Comparar com outras pessoas ou com uma média de mercado.
- Voz, música, adesivos e conquistas com pontos (a Proposta 2 do redesenho, não escolhida).
