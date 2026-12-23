# Fase 11: Pontos Livelo

## Objetivo

Os pontos do cartão ficam em outro app, e o saldo só aparece para quem entra lá. Esta parte traz para
o Neko quantos pontos há, de onde vieram, para onde foram e quando vencem. O saldo chega sozinho; o
vencimento, só quando o dono entra na Livelo pelo app, e a senha não passa pelo Neko.

Critério de aceite: com o filtro do Gmail ligado, o saldo que o Neko calcula é o mesmo que o site da
Livelo mostra no dia, e um resgate ou uma corrida entram sozinhos quando o e-mail chega. Depois de
"Ver na Livelo" no Android, o que vence aparece no app e no site como a Livelo diz.

## Regras que não mudam

- **Ponto não é dinheiro.** Não entra na planilha, no saldo, no teto nem em Para lançar, e o Neko não
  diz quanto ele vale em reais.
- **Só o que a Livelo disse.** Sem um saldo oficial não há saldo nenhum: créditos soltos não dizem
  quantos pontos existem. O Neko não prevê pontos.
- **Sem senha nem sessão da Livelo no servidor.** No celular, a senha é digitada na página dela, o
  Neko não lê o que se digita nem os cookies, e a sessão é apagada na saída.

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
- **O vencimento não vem em e-mail nenhum**, então o dono o busca: "Ver na Livelo", só no Android,
  abre a página de login da própria Livelo (`LiveloLogin.kt`). Ela recusa navegador automatizado, e
  o Neko não tenta passar por isso: quem entra é o dono. O login começa como o botão do site
  (`/api/login/token`, depois `/api/login/loginPage`), porque o endereço do extrato aberto sem sessão
  não termina nunca. De volta, o app lê do topo do extrato o total e "Pontos a expirar", espera
  os números repetirem, e lê a lista de "Ver detalhes", que diz quantos pontos vencem em cada dia dos
  próximos doze meses. Depois apaga cookies e dados do site e sai. Se a página não abrir, ou se a Livelo
  recusar, der voltas ou não mostrar os números em um minuto, o app diz qual dos dois foi e oferece
  tentar de novo; o saldo segue pelos e-mails. Uma página fora de `livelo.com.br` encerra a visita.
- **A lista vem inteira, de uma vez** (`res/raw/livelo.js`). O app toca em "Ver detalhes" e ouve a lista
  que o cartão entrega à parte da página que a mostra. Ele não passa as páginas: a partir da segunda, o
  "Próximo" da Livelo volta para a primeira (dezembro de 2026).
- **A lista só vale se fechar com o topo.** Se a soma ou o primeiro dia não forem os do topo, ou se a
  lista não abrir, o app manda só o total, e o Neko mostra a soma. O Worker confere a mesma coisa e
  recusa a leitura que não fecha.
- **A leitura vira linhas** em `livelo_event` (`POST /api/points/reading`): um `saldo`, que
  recomeça a conta como o de um e-mail e diz "Conferido na Livelo" como origem, e um `vencimento` por
  dia da lista, cada um com a soma de todos em `balance`. Sem a lista, é um `vencimento` só, com
  `balance` vazio.
  Só pontos e a data deles saem do aparelho, com um nome para a leitura e há quantos segundos ela foi
  feita. O nome é a chave das linhas: a mesma leitura mandada de novo não muda nada. O tempo a põe no
  lugar certo entre os e-mails, sem depender do relógio do celular.
- **O que vence primeiro fica na página; o ano, a um toque (dezembro de 2026, desenho aprovado).** A
  linha diz o próximo mês em que vencem pontos e quantos ("Vencem em janeiro", "Dia 31"). Ela abre
  "Pontos a vencer", com o total e um mês por linha; o mês com mais de um dia abre os dias. No
  Android, a folha tem "Atualizar na Livelo".
- **Só com a soma, "Vencem a partir de 31 jan", "Soma de 12 meses".** O topo da Livelo soma o que
  vence nos próximos doze meses e diz só o primeiro dia, então o Neko não diz que todos vencem nele.
  Com zero, "Nenhum ponto a vencer".
- **A trinta dias ou menos do primeiro dia**, o relógio fica âmbar, a frase diz quantos faltam e a
  linha em Faturas troca o saldo pelo que vence.
- **O que o Neko não sabe mais, ele não mostra.** Da lista, sai só o dia que passou; da soma, que não
  diz quantos se foram, some tudo. As duas somem quando saem pontos depois da leitura, por uma troca ou por um saldo menor sem explicação: podem ser
  os que iam vencer. "Nenhum ponto a vencer" vale onze meses, porque a Livelo só olha doze à frente.
  O cartão então volta a pedir a leitura; no site, ele diz para usar "Ver na Livelo" no app do Neko.

- **Uma linha em Faturas e uma página (dezembro de 2026, desenho aprovado).** "Pontos Livelo" fica
  com Parcelas e Assinaturas, com o saldo na própria linha; sem nenhum e-mail lido, a linha não
  existe. A página (`?pontos=true`) mostra o saldo num cartão na cor da Livelo, como as faturas, com
  a origem e a hora dele ("Pelos e-mails da Livelo · último hoje, 08:12"), e os movimentos por mês.
- **Entrar pouco (dezembro de 2026).** A sessão da Livelo termina sozinha em quatro horas, sem opção de
  continuar conectado, então guardá-la no celular quase não pouparia login: o app segue apagando. O
  que vence só muda com uma troca ou com um mês novo na janela de doze, então uma leitura por mês
  basta. A página de login aceita a senha salva no gerenciador do Android, que o Neko não vê.
- **Cada mês diz o que entrou e o que saiu.** O fechamento do cartão, a troca e a devolução têm uma
  linha cada. Os créditos de um parceiro no mês são uma linha só ("Uber, 12 viagens"), que abre um
  por um: uma corrida por linha encheria a página de números pequenos.
- **Um ano, com os dois últimos meses abertos.** São os doze meses do calendário que terminam no de
  hoje, e o que é mais velho continua no banco, sem aparecer. Os outros ficam em "Meses anteriores", uma linha cada
  com o que o mês somou, que abre os movimentos dele. O fim da lista diz desde quando há histórico.
  O ano anterior ao encaminhamento entrou uma vez só, dos e-mails antigos da Livelo no Gmail do dono
  e com o OK dele. Como cada saldo oficial recomeça a conta, ele não muda o saldo de hoje.
- **O olho esconde os pontos** como esconde os valores.
- **A Mia lê os pontos** pela ferramenta `pontos` (004), só para responder: com a data da leitura, sem
  valor em reais e fora do saldo e do teto.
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
