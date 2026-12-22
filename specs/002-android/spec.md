# Fase 2: app Android

## Objetivo

Levar o Neko para um app nativo no celular do dono, com o que o site não faz bem: um widget na
tela inicial com "hoje cabem", lembretes que chegam mesmo com o navegador fechado e instalação
pela Play Store (teste interno).

Critério de aceite: o app entra com a mesma passkey do site, mostra os mesmos números do site
para o mesmo dia e o widget se atualiza sozinho ao longo do dia.

## Decisões

- Kotlin, Jetpack Compose e Glance (widget), como cliente fino do mesmo Worker. Nenhuma regra de
  finanças no app: tudo o que ele mostra vem pronto da API. Quando uma tela precisa de um valor
  derivado (agrupar, somar, filtrar), a API passa a entregá-lo, com teste do lado TypeScript.
- Login com passkey pelo Credential Manager. A passkey é a mesma do site (mesmo `rpID`, sincronizada
  pelo Gerenciador de Senhas do Google). O Worker publica `/.well-known/assetlinks.json` com o
  certificado do app e aceita a origem `android:apk-key-hash:…` desse certificado.
- Sessão: o mesmo cookie `__Host-` do site, guardado no armazenamento privado do app e fora do
  backup do Android, cifrado com AES-GCM por uma chave do Android Keystore (o cache do Hoje também).
- Bloqueio opcional (Ajustes › Segurança e acesso): digital forte ou a senha do celular ao abrir o app e
  ao voltar depois de 5 minutos fora. A tela bloqueada diz "Seus números estão protegidos", com a
  marca de olhos fechados e o botão redondo da digital ao alcance do polegar. Ligado, a prévia em Recentes some. Os lembretes mostram só o
  título na tela bloqueada.
- Esconder valores, como no site: o olho no topo de cada tela troca todo valor em reais por
  "R$ ••••" (e tira os números dos eixos dos gráficos), também nos widgets. A escolha fica guardada
  neste aparelho e vale até ser desligada.
- Integração com o Android: tela de abertura do sistema até a sessão ser conhecida, com a marca
  animada no Android 12+ (`drawable/splash_mark.xml`: a linha se desenha e os olhos acendem, menos
  de 1 s, sem fundo de ícone) e parada no 9 a 11 (`splash_mark_still.xml`); `SplashTest` cobra isso;
  atalhos no ícone (Simular, Faturas, Mês e "Lançar", que abre a linha de hoje na planilha e muda
  todo dia); o bloco "Lançar" nas Configurações rápidas, aceso até o dia ser lançado, que abre a
  mesma linha (o bloco e o widget também se põem por Ajustes › Notificações e atalhos, onde o Android
  deixa pedir); prévia gerada do widget no seletor (Android 15+, com números inventados); toques
  hápticos do sistema na barra de abas, nos interruptores e ao puxar para atualizar.
- Navegação igual à do site (direção A, dezembro de 2026): barra de abas flutuante com Hoje,
  Faturas e Mês (a atual com o nome num realce, as outras pelo ícone) e o botão redondo da Mia ao
  lado, quando ela está ligada. Ajustes não é aba: abre pela engrenagem no topo de Hoje, com
  Voltar antes do título e sem a barra de abas embaixo no celular; Voltar e o voltar do sistema
  voltam para onde Ajustes foi aberto (Hoje, Faturas ou Simular), como o histórico do site.
  Enquanto o topo colorido de Hoje está sob a barra de status, os ícones dela ficam brancos (nos
  dois temas) e o fundo atrás deles é o do próprio topo, que anda junto com ele: sem emenda, e as
  palavras somem nos 16dp antes do relógio (`TopScrollTest`). Quando o topo sai, a faixa com a
  resposta toma o lugar dele na borda (001); nas outras telas o fundo da página protege a barra de
  status e o conteúdo começa abaixo dela. Os botões redondos do topo têm toque de 48 em volta do círculo de 44, e o
  título do topo oferece "Ler a planilha de novo" ao leitor de tela; numa tela larga, "Ler a
  planilha" é um botão com nome ao lado dos outros. O olho é um botão cujo nome diz o que o toque
  faz ("Esconder valores" ou "Mostrar valores"), como no site. Como no site, a primeira leitura
  cai na altura da última resposta e a cor vem de uma vez; se ela falha, o topo neutro fica com o
  título e "Falha ao ler" (ou "Sem conexão"), e o erro vem embaixo, centrado e com o botão de
  contorno do site; "Tentar de novo" fica focável enquanto tenta. Numa tela larga o botão "Ler a
  planilha" gira e diz "Lendo a planilha" enquanto lê. O botão da Mia já está na barra desde o
  primeiro quadro, pelo último estado conhecido. Numa barra de abas estreita
  (celular pequeno, letra grande) a aba atual fica só com o ícone, o realce e um anel, e o nome vai
  para o leitor de tela. Nos 32dp acima da barra de abas o que rolou some no fundo da página, e da
  barra para baixo o fundo esconde o resto; tocar ali não aperta nada do que está meio escondido,
  e arrastar dali continua rolando a tela.
- O resumo de um mês fechado e os outros momentos viram uma imagem para compartilhar (1080×1350, com
  a marca e sem nenhum valor, a não ser que o dono peça; spec 009), no site
  (`web/moments/picture.ts`) e no app (`share/WinCard.kt`).
- Movimento igual ao do site (`styles.css`, "Motion"; `ui/Motion.kt`, as mesmas quatro medidas):
  nada se move ao abrir uma tela; o que o dono causa se move: o número grande roda como odômetro e
  a barra desliza quando o valor muda (`CHANGE_MS`), o próximo item para lançar e a aba entram
  (`ENTER_MS`) e saem mais rápido (`EXIT_MS`), a aba desliza para o lado dela, o extrato
  abre pela altura, e o carregamento é um esqueleto com
  brilho. "Remover animações" do Android zera tudo.
- Acessibilidade (WCAG 2.2 AA): títulos marcados como cabeçalho, figuras e linhas lidas como uma
  frase só pelo TalkBack, interruptores na linha inteira, "Salvo" anunciado, escolhas do simulador
  como grupo de opções; a barra de Hoje fica fora do TalkBack, que lê as duas pontas; prints a 200% de texto;
  `ContrastTest` cobra 4,5:1 de todas as cores de texto nos dois temas.
- Desempenho: toda tela guarda a última leitura (cifrada) e abre com ela na hora, inclusive sem
  rede; Faturas e Mês são lidos em segundo plano depois do primeiro Hoje; nada de disco, Keystore ou
  rede na thread principal ao abrir (StrictMode nas builds de debug); o código do app é compilado
  na instalação por um baseline profile.
- Dois widgets no seletor, com o topo de Hoje em miniatura: o fundo na cor do estado do mês e tudo
  branco. O grande (4x2) tem o que ainda cabe, com centavos, a barra, "24% usado · faltam 26 dias" e
  "6 para lançar" (a mesma conta de "1 de 6" em Hoje, com o Saldo; o toque abre Hoje em Para lançar).
  O pequeno (2x2) só o número, em reais inteiros: o que cabe arredonda para baixo e o que passou, para
  cima. Cada um muda de forma quando é redimensionado: numa altura curta sai primeiro a barra, e a letra
  nunca fica menor que 12; o antigo, de uma linha, continua na tela de
  quem já o tem. O amarelo sempre vem com palavras ("acima do previsto", "80% usado"). Os dias que
  faltam não contam hoje, como no ciclo do cartão em Hoje; o último dia diz "último dia". Uma leitura
  de outro dia diz de quando é ("lido 5 out") em vez dos dias, em qualquer tamanho e junto das palavras do amarelo (numa linha baixa demais para essas palavras, o fundo fica neutro), e, depois que o mês vira, o número velho
  sai: "O mês virou", "Abra o Neko". Os próximos dias, a sequência e a semana saíram do widget: estão
  em Hoje. A fonte é a do celular, porque um widget não carrega a do app. A prévia do seletor usa
  números inventados.
- `GET /api/today`: o que o Hoje e o widget mostram, já calculado (quanto ainda cabe, próximos dias
  agrupados com o saldo de cada dia, pontos de conferência abertos, avisos, link da linha de hoje).
- `GET /api/invoices`, `GET /api/months` e `GET /api/ajustes` (`apps/neko/src/shared/screens.ts`):
  Faturas, Mês e Ajustes prontos para desenhar, com as mesmas regras das telas do site. Ajustes
  salva pelo mesmo `PATCH /api/settings` do site, só o que mudou (010).
- Chave de assinatura (upload key) fora do Git: um repositório público com a chave permitiria
  assinar outro app que o `assetlinks.json` aceitaria, e esse app poderia pedir a passkey do dono.
  O CI dos PRs compila e testa sem assinar; o envio à Play (`play.yml`) assina com a chave guardada
  nos secrets do GitHub, decodificada só durante o build. A Play assina de novo com a chave dela.
- `minSdk` 28 (Credential Manager com passkeys), `compileSdk`/`targetSdk` na versão estável mais nova.
- Build do Android em workflow próprio, só quando `apps/android/` ou a API mudam.
- Aprender sem manual: uma dica curta em Faturas e no Mês na primeira vez que a tela tem dados,
  no máximo uma por visita, que some de vez com "Entendi". Hoje não tem: "24% usado" abre a
  explicação, sempre à mão. Ajustes ›
  Ajuda guarda as ideias do método nas palavras do Neko, uma por toque, e "Rever dicas" traz
  as dicas de volta. Site e app dizem o mesmo (web/learn.ts e ui/Learn.kt).
- Tela larga (a partir de 840dp: tablet, celular dobrável aberto): a barra de abas vira um trilho
  à esquerda. Colunas do ano no Mês: a faixa inteira de cada mês é o alvo, sem vãos, e dá para deslizar o
  dedo de um mês ao outro. Gráficos desenham uma vez por lugar, e o puxar para atualizar termina com
  uma vibração de confirmação ou de erro.

## Fatias

1. Fundação: `assetlinks`, origem Android nas passkeys, `/api/today`, projeto Android com login,
   Hoje e widget, workflow de CI.
2. Faturas, Mês e Ajustes no app.
3. Lembretes locais (manhã e noite) com WorkManager.
4. Assinatura de release e envio ao teste interno da Play (depende da verificação da conta do dono).

## Fora da fase 2

Mia, leitura de notificações do banco e qualquer escrita na planilha ficaram fora desta fase e
vieram depois: Mia na 004, Avisos de compra em "Notificações" abaixo, Lançar na 005.

## Notificações (revisão de 11/11/2026)

Pesquisa e veredito com o dono em 11/11: no máximo duas por dia, quase sempre uma, cada uma com uma
ação clara, só com números da planilha e do banco (nada de previsão, nada de bronca). Código em
`worker/push.ts` (textos) e `worker/notices.ts` (entrega).

- **Manhã (08:00), só quando há o que fazer**, o mais urgente no título: todas as contas da planilha
  que vencem hoje, cartões ou não, com o que falta na conta quando o saldo do dia fica negativo;
  saldo negativo agora ou em até 2 dias; dia de guardar; aos domingos, a semana que fechou (Cartões
  e Pix contra a anterior, `lastWeekSpend`, e dias lançados). Sem nada disso, silêncio: "Ainda
  cabem" fica no widget e no Hoje.
- **Teto na hora da compra**: depois de cada leitura dos bancos (06:00, a da noite, o webhook da
  Pluggy, um toque em "Bancos lidos às …"), se Cartões e Pix passaram de 75% ou de 100% do teto, sai um aviso (uma vez no
  mês cada marca, guardado em `setting.ceiling_said`; tabela `notice`, `teto-75`/`teto-100`). O
  navegador recebe por push na hora; o celular, na próxima busca, no canal Contas e teto.
- **Avisos de compra** (só no app, Ajustes › Notificações e atalhos): com a permissão de ler notificações do
  Android, o app olha só os avisos dos apps do Bradesco, Itaú, Inter e Mercado Pago (bancos ligados
  por Open Finance; um cartão fora dele contaria duas vezes ao lado da fatura por e-mail). De uma
  compra aprovada à vista e em reais que não fale de débito, Pix nem cashback (`PurchaseText`; no
  Mercado Pago, "Você pagou R$ X a LOJA" que "vai entrar na próxima fatura"; no Inter, "Você acaba de
  comprar R$ X em LOJA" no crédito), manda o valor, a loja e o final
  do cartão a `POST /api/purchases` (tabela `phone_purchase`, 15 dias). O mesmo aviso dos dois apps
  do banco conta uma vez (`onePerPurchase`). Se o servidor falha do lado dele (5xx, como o D1 caindo
  por um instante) ou a conexão cai, o app guarda o envio e tenta de novo por umas 4 horas; sem rede,
  espera a rede voltar. Só uma recusa (sessão encerrada, aviso inválido) encerra. Mandar de novo
  nunca duplica: a chave do aviso é a mesma e o servidor guarda uma por chave.
  - **Por enquanto, só aprende** (modo sombra, por banco): o Open Finance confere cada leitura
    (mesmo cartão e valor, até 3 dias de diferença; sem a cobrança com o banco lido 5 dias depois, a
    leitura não bateu), e Ajustes mostra, por banco, "N de M bateram com o banco". O teto não muda
    com os avisos. Um app só passa a mover o teto quando for liberado à mão, numa mudança revisada
    (`PHONE_RELEASED` em `worker/phone.ts`), depois de conferir os textos reais e as conferências
    do banco; liberado, conta enquanto o banco confirmou as 3 últimas leituras seguidas
    (`phoneReads`), e a cópia do celular sai quando o banco traz a mesma cobrança.
  - **Texto real dos avisos**: dos avisos desses apps com valor em reais que falam de compra ou de
    cartão, e nunca de Pix nem cashback (`PurchaseText.keep`), o app manda também o texto, lido ou
    não, a `POST /api/purchases/notice` (tabela `bank_notice`, 15 dias), para a leitura ser
    conferida com o jeito real de cada banco escrever. Da Carteira do Google e da Samsung Wallet
    (o aviso sai na hora em que o cartão é aproximado no caixa) vai só o texto dos avisos com valor
    em reais, para aprender como falam: nenhuma compra é lida delas, porque o banco do cartão
    avisa a mesma. Do app Meu Alelo (vale-refeição e alimentação, fora do Open Finance) vai do
    mesmo jeito só o texto dos avisos com valor em reais: esse dinheiro não está nas contas da
    planilha e nenhum banco conferiria a compra (`PHONE_BENEFITS`).
  - Nunca vira linha da planilha nem item de Para lançar: o lançamento vem só do banco. Antes de
    abrir a permissão, o app diz em claro o que lê, o que manda e quanto tempo guarda.
- **Fatura debitada de uma conta só**: o banco tira a fatura do cartão da conta dele, não do Saldo
  inteiro. A conta que pagou uma fatura nos últimos 100 dias (débito "gastos cartão" ou "pagamento de
  fatura") paga os cartões do mesmo banco (`billPayers`). De 2 dias antes do vencimento até o dia, se
  a fatura inteira (titular e adicional) passa do saldo lido hoje ou ontem, a manhã diz quanto
  transferir para essa conta (`transfersDue`). Uma fatura paga por Pix de outro banco fica com o Saldo.
- **Noite, na hora escolhida em Ajustes** (19h a 23h, padrão 21h, uma para a conta): "N para lançar"
  com os nomes dos itens, e o toque abre direto em Para lançar (`/#para-lancar` no site, a ação
  `PARA_LANCAR` no app). Fila vazia: "Lançou o dia?" até a planilha mudar no dia. Os bancos são
  lidos meia hora antes, para a fila estar fresca.
- **Cobrança repetida** (a vigia diária, `specs/004-mia`): depois da leitura das 06:00, a mesma
  loja e o mesmo valor duas vezes seguidas num cartão do dono saem uma vez, no canal Avisos
  (tabela `notice`, tipo `vigia`; já ditas em `setting.watch_said`). Estornos só aparecem em Hoje.
- **Avisos do servidor** (Meu Pluggy vencido ou falhando há um dia, planilha ilegível): tabela `notice`, um por tipo por
  dia. O navegador recebe por push; o app, que não usa FCM, busca em `GET /api/reminders` (08:00 e
  noite) e `GET /api/notices` (a cada 3 horas, junto do widget). Resolvido o problema, o aviso sai
  da tabela e o app tira a notificação.
- **Android**: um canal por tipo (Contas e teto, Lançar o dia, Avisos), categoria de lembrete ou de
  erro, a da manhã some na hora da noite e a da noite na manhã seguinte, tela bloqueada só com o
  tipo.
- **Uso do Neko** conta os toques em cada canal (Contas e teto, Lançar o dia, Avisos:
  `notificacao_manha`, `_noite`, `_aviso`), só a contagem.
