# Fase 10: Ajustes

## Objetivo

Ajustes tinha crescido num formulário só: 17 partes, todos os campos abertos e um Salvar no fim, longe
do que se mudava. Para saber como o Neko está configurado, era preciso ler tudo.

Critério de aceite: a primeira tela diz, em uma linha por parte, como cada coisa está agora ("Teto de
R$ 3.000,00 · cartões e Pix", "3 cartões · 1 de Bia"). Cada parte abre numa página que diz o que a
escolha muda. Uma pessoa tem nome, foto, cor, cartões e celular num lugar só. Site e Android com as
mesmas páginas e as mesmas palavras.

## Regras que não mudam

- Ajustes nunca escreve na planilha, com uma exceção que já existia e que o dono confirma: preencher
  o Diário previsto (005).
- A foto de uma pessoa, e a do dono, fica só no aparelho onde foi escolhida. O servidor nunca a recebe
  e sair da conta a apaga.
- O que o Neko mostra como ligado é o que está gravado: se não salvou, a escolha volta e a linha diz
  "Não salvou. Tente de novo". O horário do lembrete no celular também só muda depois de salvo.
- Enquanto salva, o controle continua com o foco do teclado e não aceita outra mudança. O que sai da
  tela (um dia confirmado, uma pessoa removida) deixa o foco no lugar mais perto do que foi feito.
- O Diário previsto que não chegou à planilha é dito mesmo depois de fechar a folha ou, no celular, de
  sair da página.

## Decisões

- **A lista**, nesta ordem: Você; Pessoas; Cálculo de Hoje, Planilha e lançamentos, Cartões, Bancos e
  contas; Mia, Notificações e atalhos, Segurança e acesso; Ajuda, Privacidade; e Sair deste aparelho,
  que pergunta antes. Um fechamento de cartão ainda estimado põe "Confirmar" na linha de Cartões. No
  computador, duas colunas.
- **Salvar:** interruptor e escolha salvam na hora, como nos ajustes do celular (Apple HIG, Material 3
  e NN/g dizem o mesmo). O que se digita (nome, celular, dia, valor) tem um botão. Nada tem "Descartar"
  nem um Salvar para a tela toda.
- **Uma mudança por vez no servidor** (`PATCH /api/settings`): vai só o que mudou, e o Worker a aplica
  sobre o que está gravado agora (`updateSettings`), então o site e o celular mudando coisas diferentes
  ao mesmo tempo não apagam uma a outra. `PUT /api/settings` continua para um app antigo.
- **Cálculo de Hoje:** duas formas de acompanhar o mês, "Teto do mês" e o cartão principal, com uma
  miniatura do topo de Hoje já na cor e com os números de agora. O teto desligado é lembrado durante a
  visita. "Automático" diz qual cartão o Neko está seguindo. Com o Diário previsto ligado, a página diz
  que é ele que Hoje mostra, com o caminho para mudar, e a escolha perde o jade: ela vale quando ele for
  desligado.
- **Planilha e lançamentos:** Lançar pelo Neko (desligado, o Neko só mostra) e o Diário previsto (005).
- **Cartões:** o dia do fechamento e de quem é cada um. O dia estimado já vem no campo, com
  "A confirmar" ao lado do nome, até ser confirmado.
- **Bancos e contas** (003): cada banco com a hora da leitura, para que serve cada conta e que cartão
  da planilha é cada cartão do banco, um salvo por vez. Desconectar pergunta antes e diz o que sai.
- **Notificações e atalhos:** o lembrete da noite, a virada do mês (009) e, no site, os atalhos de uma
  tecla, que dá para desligar (WCAG 2.1.4), também numa
  tela de toque, onde um teclado ou a voz os alcança. No Android, também Avisos de compra (002) e pôr o widget e
  o bloco Lançar no celular.
- **Segurança e acesso:** os aparelhos com o Neko aberto, sair de um ou de todos os outros, o bloqueio
  do app (Android) e o uso do Neko.
- **Pessoas** (`people` em `setting`, `shared/people.ts`): nome, uma de seis cores, os cartões que são
  dela e o celular, que faz "Mandar a conta" abrir a conversa certa no WhatsApp. Quem só aparece numa
  compra dividida já está na lista. O cartão marcado como dela fica fora do teto e a fatura vira
  reembolso (`othersCards`, 006); um cartão é de uma pessoa só. Um nome que já está em compras
  divididas ou em linhas da planilha não muda nem sai da lista, porque é por ele que o Neko as acha.
  Nada na página de uma pessoa vale antes de Salvar, nem os interruptores dos cartões. Quem ainda tem
  um cartão só pode ser removido depois de desligá-lo, e a página diz isso. Cabem 20 pessoas. Com dois
  aparelhos abertos, Salvar troca só os cartões ligados ou desligados naquela página, e uma pessoa que
  o outro aparelho renomeou ou removeu não volta: a página diz que ela não está mais em Pessoas.
- **Você:** o nome que o Neko mostra e que a Mia usa na conversa (004), e a foto.
- **Links direto para a parte:** a mesma página tem endereço no site (`/ajustes?p=cartoes`), e os
  avisos das outras telas ("confirme o fechamento", "ligue Lançar pelo Neko") abrem nela, nos dois.

## Fora do escopo

- Escolher o tema: o Neko segue o sistema.
- Guardar as fotos no servidor ou passá-las de um aparelho para outro.
- Pessoas entrando no Neko: a pessoa é um nome de quem divide compras, não um usuário.
