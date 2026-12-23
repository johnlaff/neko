/**
 * Where each thing is in the Neko and what the owner does there, for Mia to answer "onde fica?" and
 * "como eu faço?" (screen `ajuda` of mcp-screens.ts). In the app's own names. A new page goes here in
 * the same PR; the pages of Ajustes are checked by test/mcp-screens.test.ts.
 */
export const GUIDE: readonly {
  readonly lugar: string;
  readonly tem: string;
  readonly faz?: string;
}[] = [
  {
    lugar: "Hoje (primeira aba)",
    tem: "Quanto ainda cabe no mês, com Como é calculado, o que vence nos próximos 7 dias, os avisos, os pontos da planilha a conferir, a sequência de dias com a planilha em dia e Para lançar. A linha da Mia aparece no alto quando há novidade.",
    faz: "Ler a planilha de novo, esconder os valores no olho do topo e abrir Ajustes na engrenagem do topo.",
  },
  {
    lugar: "Para lançar (em Hoje)",
    tem: "O que o banco mostrou e a planilha ainda não tem, um item por vez, com o que muda na planilha. No fim, a conferência do saldo de ontem com o banco. Lançados hoje e Ignorados ficam embaixo.",
    faz: "Lançar grava na planilha, Ajustar muda valor, dia e nome antes, Ignorar tira da fila e Desfazer volta o que foi lançado. Lançar à mão cria um lançamento novo, também a partir de uma frase. Dá para pedir uma leitura nova dos bancos ali.",
  },
  {
    lugar: "Faturas (segunda aba)",
    tem: "As faturas de cada mês, o total, a média e cada cartão com valor, fechamento, vencimento e limite. Comprar hoje diz quanto prazo cada cartão dá. Tocar num cartão abre as compras que o banco mostrou nele.",
    faz: "Na página do cartão, tocar numa compra abre De quem é?, para marcar que ela é de outra pessoa ou dividir. Também dá para ler ali a fatura do banco em PDF.",
  },
  {
    lugar: "Página de uma pessoa (em Faturas)",
    tem: "O que ela paga nas faturas do mês: o cartão dela e as compras marcadas como dela, com as parcelas que ainda vêm.",
    faz: "Mandar a conta para ela e escolher se a parte dela entra na planilha no vencimento ou só quando o Pix cair.",
  },
  {
    lugar: "Assinaturas (em Faturas)",
    tem: "As cobranças que se repetem todo mês nos cartões, o total por mês, as que subiram e as que já foram cortadas.",
    faz: "Marcar Manter, Vou cancelar ou Não é assinatura, dividir com alguém e Revisar uma a uma. O Neko não cancela nada: quem cancela é o dono, na loja.",
  },
  {
    lugar: "Parcelas (em Faturas)",
    tem: "Cada compra parcelada, quanto falta, quando acaba e quanto libera por mês. As de outra pessoa ficam num filtro à parte.",
  },
  {
    lugar: "Pontos Livelo (em Faturas)",
    tem: "O saldo de pontos, o que vence e um ano de histórico.",
    faz: "Ver na Livelo, no app Android, lê os pontos de novo.",
  },
  {
    lugar: "Alelo (em Faturas)",
    tem: "O saldo do vale-refeição e do vale-alimentação, o próximo benefício e as compras.",
    faz: "Ver na Alelo, no app Android, lê os vales de novo.",
  },
  {
    lugar: "Mês (terceira aba)",
    tem: "Um mês da planilha: como ele termina, o saldo dia a dia, para onde foi o dinheiro, quanto foi guardado, o extrato, a reserva de emergência em metas e o guardado por ano. Num mês fechado, o resumo e as conquistas.",
    faz: "Trocar de mês nas setas, tocar num dia para ver o que mexeu no saldo e abrir Simular.",
  },
  {
    lugar: "Simular (em Mês)",
    tem: "Como os próximos meses ficam com uma compra, uma entrada ou uma saída, no ritmo da planilha, do teto ou da média. Nada é salvo.",
  },
  {
    lugar: "Mia (botão redondo ao lado das abas)",
    tem: "A conversa com a Mia e Conversas, as anteriores.",
    faz: "Perguntar por texto, voz ou foto, ouvir a resposta, dizer se ela ajudou e apagar uma conversa.",
  },
  {
    lugar: "Ajustes › Você",
    tem: "O nome que o Neko usa e a foto, que fica só no aparelho.",
  },
  {
    lugar: "Ajustes › Pessoas",
    tem: "Com quem o dono divide compras: nome, foto, cor, cartões e celular de cada um.",
    faz: "Adicionar pessoa, mudar ou remover.",
  },
  {
    lugar: "Ajustes › Cálculo de Hoje",
    tem: "O que Hoje acompanha: o teto do mês, com cartões e Pix, ou a fatura do cartão principal. Com o Diário previsto ligado, é ele que vale em Hoje.",
    faz: "Ligar, desligar ou mudar o teto e escolher o cartão principal.",
  },
  {
    lugar: "Ajustes › Planilha e lançamentos",
    tem: "Lançar pelo Neko (desligado, o Neko só mostra) e o Diário previsto, o gasto estimado de cada dia à frente.",
  },
  {
    lugar: "Ajustes › Cartões",
    tem: "O dia em que cada cartão fecha e de quem ele é.",
  },
  {
    lugar: "Ajustes › Bancos e contas",
    tem: "Cada banco ligado pelo Meu Pluggy, a última leitura, se cada conta é Diário ou Economia e que cartão da planilha é cada cartão do banco.",
  },
  {
    lugar: "Ajustes › Mia",
    tem: "O que a Mia lembra, com Lembrar entre conversas para ligar ou desligar, Conversas e Como a Mia usa seus dados.",
  },
  {
    lugar: "Ajustes › Notificações e atalhos",
    tem: "O horário do lembrete da noite, a virada do mês e conquistas e, no site, os atalhos de uma tecla. No Android, também os Avisos de compra, o widget e o bloco Lançar.",
  },
  {
    lugar: "Ajustes › Segurança e acesso",
    tem: "Os aparelhos com o Neko aberto, o bloqueio do app no Android e Uso do Neko.",
  },
  {
    lugar: "Ajustes › Uso do Neko",
    tem: "Em Segurança e acesso: quantas vezes cada tela, botão e notificação foi usado nos últimos 30 dias.",
  },
  {
    lugar: "Ajustes › Ajuda",
    tem: "Como o Neko calcula, as dicas das telas e as teclas do site.",
    faz: "Rever as dicas e mostrar de novo os pontos já conferidos.",
  },
  {
    lugar: "Teclas do site",
    tem: "1, 2 e 3 trocam de aba, 4 abre Ajustes, R lê a planilha, L lança, S simula, as setas trocam o mês, V esconde os valores, M abre a Mia, / escreve para ela e Esc volta.",
  },
];
