# Fase 11: Pontos Livelo

## Objetivo

Os pontos do cartão ficam em outro app, e o saldo só aparece para quem entra lá. Esta parte traz para
o Neko quantos pontos há, de onde vieram e para onde foram, sem a senha da Livelo e sem nada para
digitar.

Critério de aceite: com o filtro do Gmail ligado, o saldo que o Neko calcula é o mesmo que o site da
Livelo mostra no dia, e um resgate ou uma corrida entram sozinhos quando o e-mail chega.

Entregue até aqui: a leitura dos e-mails, a conta do saldo e as telas, no site e no Android. Falta o
que vence: nenhum e-mail diz, e depende de uma leitura feita no celular do dono (abaixo).

## Regras que não mudam

- **Ponto não é dinheiro.** Não entra na planilha, no saldo, no teto nem em Para lançar, e o Neko não
  diz quanto ele vale em reais.
- **Só o que a Livelo disse.** Sem um saldo oficial não há saldo nenhum: créditos soltos não dizem
  quantos pontos existem. O Neko não prevê pontos.
- **Sem senha nem sessão da Livelo no servidor.**

## Decisões

- **Pelos e-mails da Livelo (dezembro de 2026).** Não há API para o cliente, a Livelo não está no
  Open Finance e o regulamento proíbe passar a senha a outros. Os e-mails já trazem tudo o que muda
  o saldo, e o caminho até o Worker existe (`fatura@`, `specs/003-open-finance`): um filtro do Gmail
  encaminha o que vem de `mail.infolivelo.com.br`, e o Worker aceita esse domínio no envelope e no
  cabeçalho From, protegido pelo DMARC dela (p=reject). `mailedPoints` (`inbox.ts`) lê o texto, sem
  Claude:

  | E-mail | O que guarda |
  |---|---|
  | "Você juntou pontos Livelo" | O saldo oficial e os pontos da fatura de um cartão. Um por banco, então pode haver dois no mês. |
  | "Você recebeu pontos Livelo" | Os pontos de uma compra em parceiro (uma corrida, um e-mail). O saldo dele vem vazio. |
  | Pedido recebido (PagStix) ou confirmado (parceiro) | Pontos trocados. |
  | Pedido cancelado pelo parceiro | Pontos devolvidos. |

  Um e-mail da Livelo sem pontos (oferta) é ignorado, e fica só no log.
- **Cada e-mail é uma linha no D1** (`livelo_event`, migração 0021), com o Message-ID como chave: o
  mesmo e-mail duas vezes conta uma. O saldo não é guardado; sai das linhas a cada leitura
  (`pointsLedger`, em `packages/engine/src/points.ts`).
- **O saldo é o último oficial, mais o que entrou e menos o que saiu depois.** "Depois" é pela hora em
  que a Livelo escreveu o e-mail, não pelo dia: no mesmo dia podem vir o saldo de manhã e uma corrida
  à noite.
- **Cada saldo oficial recomeça a conta.** Se ele não bate com o que os e-mails somavam, a diferença
  vira um movimento "ajuste", com o dia: ela aparece, em vez de sumir dentro do saldo.
- **O vencimento não vem em e-mail nenhum.** A tabela já tem o tipo `vencimento` (quantos pontos e em
  que dia) para uma leitura feita no celular, pelo dono, no site da própria Livelo. Se ela for
  possível, só esses números saem do aparelho.

- **Uma linha em Faturas e uma página (dezembro de 2026, desenho aprovado).** "Pontos Livelo" fica
  com Parcelas e Assinaturas, com o saldo na própria linha; sem nenhum e-mail lido, a linha não
  existe. A página (`?pontos=true`) mostra o saldo num cartão na cor da Livelo, como as faturas, com
  a origem e a hora dele ("Pelos e-mails da Livelo · último hoje, 08:12"), e os movimentos por mês.
- **Cada mês diz o que entrou e o que saiu.** O fechamento do cartão, a troca e a devolução têm uma
  linha cada. Os créditos de um parceiro no mês são uma linha só ("Uber, 12 viagens"), que abre um
  por um: uma corrida por linha encheria a página de números pequenos. Ficam doze meses; enquanto o
  histórico inteiro cabe, o fim da lista diz em que dia ele começa.
- **O olho esconde os pontos** como esconde os valores.
- **O dia de cada movimento é o dele, não o do e-mail**, que pode chegar depois. A ordem dos e-mails só
  serve para a conta do saldo.
- **As frases vêm prontas** de `apps/neko/src/shared/points.ts`, as mesmas nos dois. Os pontos vão
  separados delas, para o olho poder escondê-los. Eles entram na resposta depois da projeção
  guardada (`withPoints`): um e-mail novo aparece na leitura seguinte, e uma falha aqui esconde só os
  pontos.

## Fora do escopo

- Entrar na Livelo pelo servidor, ou guardar senha, cookie ou token dela.
- Outros programas de pontos.
- Trocar ou transferir pontos pelo Neko.
