# Ficha da Play Store

Imagens prontas para a ficha do app (Play Console › Presença na loja › Ficha principal).
Todas usam dados inventados das capturas do Roborazzi; nenhuma tem números reais.

As capturas do telefone saem do Roborazzi (`app/screenshots/`, fora do Git e refeito no CI a cada
PR), com o título em Faustina 400 por cima e o conteúdo da tela (sem a barra de abas) num cartão, terminado no
último espaço entre painéis: nada cortado no meio. Refaça-as quando uma dessas telas mudar. Mostram
o estado de todo dia: sem a dica da primeira vez nem a nota da Mia no Hoje. Faturas vai no tema
escuro (o padrão do app); as outras, no claro.

Medidas, em 1080×1920: faixa do título de 250 px, título centrado num só tamanho para os cinco
(o mais largo com 108 px de cada lado), cartão com cantos de 40 px e contorno `border`, a tela
reduzida para caber na altura com 56 px livres embaixo, e o corte no último vão de 24 px ou mais
entre painéis. A ficha do app instalável (`apps/neko/public/screenshots/`) usa as mesmas medidas
com as telas do site, e o README do repositório, as três primeiras em 634×1100.

| Arquivo | Uso | Tamanho |
|---|---|---|
| `icon-512.png` | Ícone do app | 512×512 |
| `feature-graphic.png` | Gráfico de recursos | 1024×500 |
| `phone-1-hoje.png` … `phone-5-mia.png` | Capturas de tela do telefone | 1080×1920 |

## Textos

Os textos ficam no Play Console (não há automação para eles); quando mudarem lá, mude aqui também.

- **Nome:** Neko
- **Descrição curta:** Quanto ainda cabe no mês, lido da sua planilha.
- **Descrição completa:** O Neko lê a sua planilha de finanças do Google e mostra, todo dia,
  quanto ainda cabe no mês, as faturas antes de chegarem e como os próximos meses estão. Com o
  banco ligado, ele aponta o que ainda falta lançar e lança na planilha com um toque seu, do jeito
  que você escreveria. A planilha continua sendo a fonte da verdade: nada muda nela sem você.

### Textos alternativos (Play Console, até 140 caracteres)

- `phone-1-hoje`: Hoje com quanto ainda cabe no Diário, a régua do ritmo e o próximo item, que só entra na planilha se você escolher Lançar.
- `phone-2-faturas`: Faturas no tema escuro: quanto sai da conta no mês, cada cartão com fechamento e vencimento, e as parcelas.
- `phone-3-mes`: Mês com o saldo previsto no fim do mês, os meses do ano em barras e o valor a guardar no mês.
- `phone-4-simular`: Simular mostra o menor saldo dos próximos meses gastando o teto, sem mudar nada na planilha.
- `phone-5-mia`: A Mia diz que a compra em 3x aperta as faturas de dezembro e que no Pix, à vista, cabe no mês.
- `feature-graphic`: A marca do Neko, uma linha de saldo que vira gato, ao lado do nome e de "Sua planilha, lida todo dia".

## Marca

O ícone é uma linha de saldo do mês que vira gato: começa embaixo, sobe em duas orelhas (os
picos do mês), segura um platô e termina mais alta (o mês fecha com sobra). As pupilas em fenda
fazem dele um gato, não um "M". A linha passa das bordas, o mês anterior e o próximo, então
qualquer máscara do launcher só a encurta; o gato (orelhas, pupilas e as duas quinas) fica dentro
do círculo seguro de 66 dp do ícone adaptativo. O ícone temático (monocromático) é a mesma linha
contida, sem passar das bordas, como a marca dentro do app. O desenho mora em
`app/src/main/res/drawable/ic_launcher_foreground.xml` (e `ic_launcher_monochrome.xml` para o
ícone temático) e em `apps/neko/src/web/BrandMark.tsx`; os PNGs do site e desta ficha saem dele.
