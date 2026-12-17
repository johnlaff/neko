# Ficha da Play Store

Imagens prontas para a ficha do app (Play Console › Presença na loja › Ficha principal).
Todas usam dados inventados das capturas do Roborazzi; nenhuma tem números reais.

As capturas do telefone saem do Roborazzi (`./gradlew testDebugUnitTest
-Proborazzi.test.record=true` desenha em `app/screenshots/`, fora do Git), com o título em Faustina
400 por cima e a tela inteira num cartão, terminada no último espaço entre painéis (nada cortado no
meio); refaça-as quando uma dessas telas mudar. Mostram o estado de todo dia: sem a dica da primeira
vez nem a nota da Mia no Hoje. Faturas vai no tema escuro (o padrão do app); as outras, no claro.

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

- `phone-1-hoje`: Hoje com quanto ainda cabe no Diário do mês, a régua do ritmo e o próximo item para lançar na planilha.
- `phone-2-faturas`: Faturas no tema escuro: quanto sai da conta no mês, cada cartão com fechamento e vencimento, e as parcelas.
- `phone-3-mes`: Mês com o saldo previsto no fim do mês, os meses do ano em barras e quanto foi guardado.
- `phone-4-simular`: Simular mostra o menor saldo dos próximos meses gastando o teto, sem mudar nada na planilha.
- `phone-5-mia`: A Mia responde se uma compra parcelada cabe, com as faturas e o que ainda cabe no mês.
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
