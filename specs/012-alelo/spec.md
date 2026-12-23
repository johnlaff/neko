# Fase 12: Alelo (VR e VA)

## Objetivo

O dinheiro do Alelo Refeição e do Alelo Alimentação fica em outro app. Esta parte traz para o Neko
quanto há em cada vale, o que entrou e saiu, e quando a Alelo prevê o próximo benefício. Quem busca é
o dono, entrando no site da Alelo pelo app do Neko, e a senha não passa pelo Neko.

Critério de aceite: depois de "Ver na Alelo" no Android, o saldo de cada vale e os movimentos dos
últimos quatro meses são os mesmos que o site da Alelo mostra, e aparecem iguais no app e no site do
Neko.

## Regras que não mudam

- **Vale não é dinheiro da conta.** Só paga comida: não entra na planilha, no saldo, no teto nem em
  Para lançar.
- **Só o que a Alelo disse.** A data do próximo benefício e o gasto diário são os dela. Se ela ainda
  não disse a data, o Neko também não diz, e não calcula uma pelo mês anterior.
- **Sem senha nem sessão da Alelo no servidor.** A senha é digitada na página dela, e o Neko não lê o
  que se digita nem os cookies. O login fica só no celular. Só sai do aparelho o que a página do
  extrato mostra de cada cartão: tipo, final, saldo, gasto diário, as datas dos benefícios e os
  movimentos.

## Decisões

- **Pelo site da Alelo, aberto no app (dezembro de 2026).** Não há API para o cliente, a Alelo não
  está no Open Finance nem na Pluggy, os e-mails dela não trazem saldo nem compras, e o contrato diz
  que a senha é pessoal. O site recusa servidores, e o Neko não tenta passar por isso: quem entra é
  o dono, no celular dele. É o caminho da Livelo (`specs/011-pontos`), e os dois usam a mesma tela
  (`SiteLogin.kt`), cada um com as suas páginas (`LiveloLogin.kt`, `AleloLogin.kt`).
- **O app toca em ENTRAR.** O site abre numa página de boas-vindas, e o login só vem depois desse
  botão. `res/raw/alelo_entrar.js` toca nele por baixo de "Abrindo a Alelo…". Se em dez segundos o
  login não veio, a página aparece e o dono toca.
- **O login fica no celular (pedido do dono, dezembro de 2026).** Entrar toda vez cansa, e no teste o
  login ainda valia mais de sete horas depois. O celular guarda o login num lugar só da Alelo
  (`ProfileStore`, do `androidx.webkit`), que a saída da Livelo não apaga, e a próxima leitura não
  pede senha enquanto a Alelo aceitar. Um login que parou de servir travaria todas as visitas, então
  ele é apagado quando o site recusa abrir, quando não entrega os movimentos de nenhum cartão e
  quando a visita termina na página de login. Se a Alelo chegou a entregar algum, o login serve e
  fica, mesmo que a leitura pare depois. Uma queda de conexão não apaga. Sair do Neko apaga, e quem
  tira este celular por outro aparelho apaga o login assim que o Neko abrir aqui.
- **O app passa pelos cartões sozinho.** Depois do login, `res/raw/alelo.js` faz o que um dedo
  faria: abre o extrato de cada cartão, escolhe o período mais longo, toca em "Ver mais" até o fim e
  guarda as palavras da página, sempre depois de o site ter respondido ao que foi pedido e de a
  resposta aparecer na tela. Resposta de outro tamanho com a lista igual foi cortada no caminho, e a
  leitura para.
  `data/Alelo.kt` lê essas palavras. Três cartões com quatro meses levaram 18 segundos; o limite é
  de dois minutos. Se, dez segundos depois do login, o site ainda está nas boas-vindas, o script toca
  em ENTRAR mais uma vez.
- **Ou a leitura vem inteira, ou não vem.** Se um cartão não abre, ou se o mesmo abre duas vezes, se
  o site não responde ao período ou se uma linha não é o que devia ser, nada é guardado, a tela diz
  "A Alelo não mostrou o extrato" e oferece tentar de novo. A leitura anterior continua valendo. Uma
  página fora dos domínios da Alelo encerra a visita. Um movimento sem o nome da loja entra como
  "Compra" ou "Crédito", porque o dia e o valor continuam sendo os do site.
- **A falha diz onde parou.** Quem está de fora não vê a página do dono, e o texto da tela é um só
  para qualquer motivo. "Copiar detalhes do erro" copia as versões, as páginas por onde a visita
  passou (só o começo do endereço) e onde ela parou: contagens, códigos de resposta e, numa linha que
  não se entendeu, a forma dela com letras e números cobertos. Nunca valores, lojas, finais de cartão
  ou o que se digitou, e nada sai do celular sozinho.
- **Um cartão é uma linha no D1** (`alelo_card`, migração 0022), com tipo e final como chave (`POST
  /api/vouchers/reading`). O tempo vai como "há quantos segundos foi lido", porque o relógio do
  celular pode estar errado. A mesma leitura mandada de novo não muda nada, e uma antiga que chega
  atrasada não desfaz a nova.
- **O extrato cresce a cada leitura.** A Alelo mostra só quatro meses. O que é mais velho que a
  leitura vem do que já estava guardado (`mergeStatement`, em `packages/engine/src/vouchers.ts`). Se
  as duas não têm nenhum dia em comum, podem faltar meses no meio, e fica só a leitura nova. A
  página mostra um ano.
- **Um cartão cancelado não conta duas vezes.** Na Alelo, ele continua na lista com o saldo e o
  último benefício do que entrou no lugar. Cartões do mesmo tipo com o mesmo saldo e o mesmo último
  benefício são um só (fica o do movimento mais novo), e um cartão vazio que nunca se mexeu não
  aparece (`vouchersNow`). Com dois cartões de verdade do mesmo tipo, o final vai junto do nome.
- **Uma linha em Faturas e uma página (desenho aprovado).** "Alelo" fica com Parcelas, Assinaturas e
  Pontos Livelo, com o saldo de cada vale na linha, ou "lido em 28 set" quando a leitura ficou
  velha. A página (`?alelo=true`) mostra os dois vales lado a lado, nas cores deles: Refeição no
  verde-limão, Alimentação no verde-escuro. Embaixo vêm de quando é a leitura, o próximo benefício,
  o gasto diário e o extrato por mês, com o que entrou e saiu, que se filtra por vale. Ficam abertos
  os dois meses mais novos, e cada um dos outros é uma linha que se abre, como na Livelo. O saldo
  dos dois nunca é somado: um não paga o que o outro paga.
- **Antes da primeira leitura**, a linha existe e a página explica como ler. "Ver na Alelo" só
  existe no Android; no site, a página diz para usar o app do Neko.
- **Leitura velha se anuncia.** Quando o dia previsto passa, ou quando faz um mês que a leitura veio
  sem data, o calendário fica âmbar, a frase pede uma nova leitura e o gasto diário some, porque ele
  valia até o benefício seguinte.
- **O olho esconde** os saldos, o gasto diário e os movimentos, também para quem ouve a tela.
- **A Mia lê os vales** pela ferramenta `vales` (004), só para responder: cada vale com o seu saldo e a
  data da leitura, fora do saldo da planilha, do teto e de Para lançar.
- **As frases vêm prontas** de `apps/neko/src/shared/vouchers.ts`, as mesmas nos dois, e entram na
  resposta depois da projeção guardada (`withVouchers`): uma falha aqui esconde só a Alelo.

## Fora do escopo

- Entrar na Alelo pelo servidor, ou guardar nele senha, cookie ou token dela.
- Outros cartões de benefício.
- Categorias, médias ou previsão de quanto o vale dura.
