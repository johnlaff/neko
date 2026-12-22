# Ficha da Play Store

Imagens prontas para a ficha do app (Play Console › Presença na loja › Ficha principal).
Todas usam dados inventados; nenhuma tem números reais. Os cartões aparecem como nos dados de
teste (Cartão Azul, Cartão Verde), sem logo de banco: marca de terceiros na ficha pede autorização.

Desenho da direção A (dezembro de 2026): fundo quase preto com um brilho na cor da tela, título em
Geist de duas linhas com uma palavra na cor do estado, uma frase de apoio embaixo e a tela do app
sem moldura de aparelho. As três primeiras são as que aparecem na busca. Texto em menos de 20% da
imagem, sem ranking, preço ou chamada para baixar (regras da Google para a ficha).

As telas são as do próprio app, desenhadas pelos testes (`StoreShotsTest`, e a Mia e os widgets de
`ScreenshotTest` e `WidgetShotTest`), com os mesmos números de uma imagem para a outra. Quando uma
delas mudar, refaça tudo e confira cada imagem antes do commit:

```sh
cd apps/android && ./gradlew testDebugUnitTest --rerun -Proborazzi.test.record=true && cd ../..
node apps/android/store/montar.mjs
```

O mesmo comando refaz as três capturas de celular do site instalável
(`apps/neko/public/screenshots/`) e a faixa do README (`docs/img/screens.webp`). A captura larga,
`wide-hoje.png`, é o site no escuro em 1280×800 com `ceiling(60_000)` de `apps/neko/e2e/fixtures.ts`.

Medidas: 1080×1920 (9:16, o mínimo para o app poder ser recomendado na loja) e 1024×500 no gráfico
de recursos, com o texto e a tela dentro dos 80% do meio, que a loja nunca corta, e fundo verde
(a Google pede para evitar preto e cinza escuro no gráfico de recursos).

| Arquivo | Uso | Tamanho |
|---|---|---|
| `icon-512.png` | Ícone do app | 512×512 |
| `feature-graphic.png` | Gráfico de recursos | 1024×500 |
| `phone-1-hoje.png` … `phone-6-widgets.png` | Capturas de tela do telefone | 1080×1920 |

## Textos

Os textos ficam no Play Console (não há automação para eles); quando mudarem lá, mude aqui também.

- **Nome:** Neko
- **Descrição curta:** Quanto ainda cabe no mês, lido da sua planilha.
- **Descrição completa:** O Neko lê a sua planilha de finanças do Google e mostra, todo dia,
  quanto ainda cabe no mês, as faturas antes de chegarem e como os próximos meses estão. Com o
  banco ligado, ele aponta o que ainda falta lançar e lança na planilha com um toque seu, do jeito
  que você escreveria. A planilha continua sendo a fonte da verdade: nada muda nela sem você.

### Textos alternativos (Play Console, até 140 caracteres)

- `phone-1-hoje`: Hoje: quanto ainda cabe no teto do mês, o que já foi usado e o próximo item para lançar na planilha.
- `phone-2-dia-fechado`: Dia fechado: o que foi lançado hoje na planilha, com Desfazer em cada item.
- `phone-3-mia`: A Mia responde se uma cadeira de R$ 600 em 3x cabe, com as faturas de dezembro e o valor da parcela.
- `phone-4-faturas`: Faturas: o total que sai da conta no mês e cada fatura num cartão, com fechamento e vencimento.
- `phone-5-virar-o-mes`: Virar o mês: o que entrou, saiu, sobrou do teto e foi guardado em setembro.
- `phone-6-widgets`: Widgets na tela inicial com quanto ainda cabe no teto, verde quando cabe e coral quando passou.
- `feature-graphic`: "Quanto ainda cabe no mês" e "Sua planilha, lida todo dia" ao lado do topo verde da tela Hoje.

## Marca

O ícone é uma linha de saldo do mês que vira gato: começa embaixo, sobe em duas orelhas (os
picos do mês), segura um platô e termina mais alta (o mês fecha com sobra). As pupilas em fenda
fazem dele um gato, não um "M". A linha passa das bordas, o mês anterior e o próximo, então
qualquer máscara do launcher só a encurta; o gato (orelhas, pupilas e as duas quinas) fica dentro
do círculo seguro de 66 dp do ícone adaptativo. O ícone temático (monocromático) é a mesma linha
contida, sem passar das bordas, como a marca dentro do app. O desenho mora em
`app/src/main/res/drawable/ic_launcher_foreground.xml` (e `ic_launcher_monochrome.xml` para o
ícone temático) e em `apps/neko/src/web/BrandMark.tsx`; os PNGs do site e desta ficha saem dele.
