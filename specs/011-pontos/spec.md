# Fase 11: Pontos Livelo

## Objetivo

Os pontos do cartão ficam em outro app, e o saldo só aparece para quem entra lá. Esta parte traz para
o Neko quantos pontos há, de onde vieram e para onde foram, sem a senha da Livelo e sem nada para
digitar.

Critério de aceite: com o filtro do Gmail ligado, o saldo que o Neko calcula é o mesmo que o site da
Livelo mostra no dia, e um resgate ou uma corrida entram sozinhos quando o e-mail chega.

Entregue até aqui: a leitura dos e-mails e a conta do saldo. As telas entram depois de aprovadas no
desenho.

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

## Fora do escopo

- Entrar na Livelo pelo servidor, ou guardar senha, cookie ou token dela.
- Outros programas de pontos.
- Trocar ou transferir pontos pelo Neko.
