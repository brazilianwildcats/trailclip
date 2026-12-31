# TrailClip

[English](README.md) | **Português** | [Deutsch](README.de.md) | [Español](README.es.md) | [Français](README.fr.md)

**<https://brazilianwildcats.github.io/trailclip/>**

Solte os vídeos da sua câmera de trilha e receba um único vídeo para Shorts e Reels,
só com as partes em que aparecem animais e com a imagem seguindo o animal. Ele sai em
pé (9:16), a não ser que você escolha 4:5, 3:4, quadrado ou o formato original.

Versão modificada do [Trailcut](https://github.com/jonasvh24/trailcut), iniciada em
30/12/2026 a partir do commit `62a7c68`.

Tudo roda na aba do navegador. Os vídeos nunca são enviados para a internet, e os
arquivos originais não são alterados.

A página está em inglês, português, alemão, espanhol e francês. Ela abre no idioma do
navegador, ou no último que você escolheu no alto da página.

## O que o navegador baixa

Nada é instalado. A página carrega estes arquivos do mesmo jeito que carrega uma
imagem, e tudo roda dentro daquela aba do navegador:

| O quê | Para quê | Quando | Tamanho |
| --- | --- | --- | --- |
| A página | os botões, o corte e a junção do vídeo | ao abrir | 0,3 MB |
| MegaDetector v6 | a IA que acha os animais | na primeira vez que você processa vídeos | 9,7 MB (9.672.754 bytes) |
| ONNX Runtime Web | o motor que faz as duas IAs funcionarem | junto com o MegaDetector | 4,7 MB compactado, 26,8 MB depois de aberto |
| RTMPose para animais | a IA que acha a cabeça | na primeira vez que um animal ocupa mais de 40% da largura da imagem | 13,8 MB (13.755.438 bytes) |

São 14,7 MB, ou 28,5 MB quando aparece um animal grande. O navegador guarda os
arquivos, então isso só acontece na primeira vez. Eles são baixados de novo se o cache
do navegador for limpo, e isso também pode acontecer depois de uma atualização da página.

O motor vem do servidor público jsDelivr, e o resto vem do GitHub Pages. Os vídeos não
vão para lugar nenhum: são lidos, cortados e juntados no seu próprio computador.

## Por que duas IAs

Cada uma faz uma parte do trabalho que a outra não consegue fazer:

- **O MegaDetector acha o animal.** Ele olha o quadro inteiro e desenha uma caixa em
  volta de cada animal, pessoa ou veículo. É isso que decide quais partes do vídeo ficam
  e para onde a imagem vai. Ele não diz onde está a cabeça.
- **A RTMPose acha a cabeça.** Ela recebe só o que está dentro dessa caixa e marca os
  olhos e o nariz. Ela não consegue procurar animais em um vídeo: parte do princípio de
  que já existe um na frente dela.

A imagem em pé mostra só um terço da largura de um vídeo comum. Um animal pequeno cabe
inteiro nela, e o MegaDetector basta. De um animal grande só cabe uma parte e, só com a
caixa, a imagem podia parar no meio do corpo. Por isso a RTMPose só é carregada e usada
com animais grandes, e nunca em "Igual ao original, sem seguir o animal". Se ela não
puder ser carregada, o vídeo é feito do mesmo jeito, e a imagem segue pela direção em que
o animal anda.

Em 247 quadros com animal grande, tirados de vídeos reais de câmera de trilha, a cabeça
inteira apareceu na imagem em pé em 205 só com o MegaDetector e em 234 com as duas IAs.
Os mesmos quadros serviram para ajustar o programa.

## Como funciona

1. Cada vídeo é examinado quatro vezes por segundo.
2. Uma verificação rápida de movimento decide onde olhar com mais atenção.
3. O [MegaDetector v6](https://github.com/microsoft/CameraTraps) (o modelo mais usado com
   câmeras de trilha: animal, pessoa ou veículo) analisa esses quadros. Ele também olha a
   cada dois segundos mesmo sem movimento e continua olhando por um tempo depois de achar
   um animal, para não perder o que fica parado.
4. Quando houve movimento dentro da caixa nos últimos 3 s, basta uma nota baixa (animais
   borrados e distantes têm nota baixa). Onde nada se mexeu, a nota precisa ser alta,
   porque tocos e pontas de galho parecem animais por vários minutos.
5. Os achados viram trechos, com uma sobra (1 s antes e 2 s depois, por padrão), e são
   unidos quando há menos de 4 s entre eles.
6. Em cada trecho são escolhidas as caixas que melhor formam um único animal, e a imagem
   cortada as segue como uma câmera girada devagar: ela descansa enquanto o animal só se
   ajeita no lugar. De um animal grande, a cabeça é mantida na imagem: a
   [RTMPose](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose) para animais
   procura os olhos e o nariz e, enquanto eles não aparecem, a câmera segue pelo lado para
   onde o animal anda. A barra de data e temperatura da câmera é achada em cada vídeo e fica
   de fora: tanto a faixa lisa com escrita quanto as letras brancas direto na imagem. Nos
   outros casos, a altura inteira é usada.
7. O som de cada vídeo é aumentado quando está baixo: um ganho fixo de até 35 dB, com alvo
   de -30 LUFS, corte de graves em 50 Hz e limitador em -1,5 dBFS. Não há compressão, e
   vídeos altos não são abaixados.
8. É feito um rascunho pequeno, com até 10 s de sobra em volta de cada trecho. Na página dá
   para mover o começo e o fim de cada trecho dentro dessa sobra e escrever dois textos, cada
   um em uma de seis fontes. No topo ou embaixo, eles ficam longe do que o Shorts e o Reels
   põem por cima de um vídeo comum em um celular comprido, conforme as medidas
   [tiradas nos aplicativos](https://merginit.com/tools/safe-zone-checker) em novembro de
   2026. O YouTube e a Meta só publicam esses números para anúncios, que cobrem mais a parte
   de baixo. Quem publica em só um dos dois pode dizer qual é e usar as medidas dele. Cada
   texto também pode ser arrastado para qualquer lugar. O nome do canal ou perfil fica no
   canto de cima, à esquerda, dessa área livre, como "@nome", sobre um fundo arredondado em
   duas cores à sua escolha.
9. O arquivo é feito dos vídeos originais na hora de baixar, juntados na ordem do nome:
   1080x1920, 1080x1350, 1080x1440 ou 1080x1080. "Igual ao original, sem seguir o animal"
   não corta nada. No último meio segundo, a imagem escurece e o som baixa até sumir.

Pessoas e veículos ficam de fora, a não ser que "Manter também pessoas e veículos" esteja
marcado.

## Limites

- **Formatos:** MP4, MOV, WebM e MKV com H.264, H.265, VP9 ou AV1 (o que o navegador
  souber abrir), além do AVI de câmera de trilha com vídeo Motion-JPEG e som PCM ou IMA
  ADPCM (lido pelo próprio programa). AVI com outro tipo de vídeo, como H.264, é pulado com
  um aviso; converta para MP4 antes.
- **Barra de data e temperatura:** letras brancas sobre uma imagem muito clara (água, céu)
  podem passar sem ser notadas, e uma barra no alto também. Para letras embaixo, escolha
  "Sempre cortar a parte de baixo".
- **Navegador:** Chrome, Edge ou Safari atualizado. Sem WebGPU, a busca usa WebAssembly:
  acerta igual, mas é várias vezes mais lenta.
- **Tamanho:** o vídeo final é montado na memória, então resultados muito longos (bem mais
  de uma hora aproveitada) podem esgotar a memória.
- **Precisão:** os valores padrão foram ajustados com alguns vídeos públicos. Aumente a
  sensibilidade se faltar animal e diminua se passarem trechos vazios.

## Desenvolvimento

Não há etapa de compilação. Qualquer servidor de arquivos serve:

```sh
npm install
npm run serve         # http://127.0.0.1:8770
npm test              # tudo o que não precisa de navegador
npm run test:browser  # do começo ao fim no Chrome; precisa de vídeos em tests/footage/
```

Depois de mudar algo em `js/`, `vendor/` ou `style.css`, rode `node tools/version.mjs`: ele
põe uma versão nova nos endereços do `index.html`, para nenhum navegador misturar arquivos
velhos com novos. Um teste falha se isso for esquecido.

`tools/export_model.py` refaz o arquivo ONNX do MegaDetector a partir dos pesos publicados,
e `tools/shrink_model.py` faz o arquivo pequeno da RTMPose a partir do publicado.

| Caminho | O que é |
| --- | --- |
| `js/app.js`, `js/thumbs.js` | funcionamento da página e miniaturas dos vídeos escolhidos |
| `js/scan.js`, `js/motion.js`, `js/detector.js` | achar os animais |
| `js/head.js` | onde está a cabeça de um animal grande |
| `js/segments.js` | dos achados aos trechos |
| `js/follow.js` | qual animal seguir e o caminho da câmera |
| `js/strip.js` | a barra de data e temperatura da câmera |
| `js/loudness.js` | aumentar o som baixo |
| `js/editor.js`, `js/trim.js`, `js/caption.js` | ver, ajustar e escrever no vídeo |
| `js/safezone.js` | a parte da imagem que o Shorts e o Reels deixam livre |
| `js/cutter.js` | abrir os arquivos, cortar e juntar |
| `js/avi.js` | leitor de AVI Motion-JPEG |
| `js/texts.js`, `js/i18n.js` | os textos em cada idioma e a escolha do idioma |
| `fonts/` | as seis fontes do texto, cada uma com sua licença |
| `model/` | MegaDetector v6 (YOLOv10-c) e RTMPose-m para animais, em ONNX |
| `vendor/` | [Mediabunny](https://mediabunny.dev) (MPL-2.0) |

## Créditos e licença

- Baseado no [Trailcut](https://github.com/jonasvh24/trailcut), de jonasvh24, AGPL-3.0.
- MegaDetector v6, do Microsoft AI for Good Lab. Os pesos baseados em YOLOv10 são
  AGPL-3.0, e por isso este repositório também é AGPL-3.0.
- RTMPose-m para animais, do OpenMMLab, Apache 2.0 (`model/LICENSE-rtmpose.txt`), treinada
  com o [AP-10K](https://github.com/AlexTheBad/AP-10K) (CC BY 4.0). Alterada aqui:
  `tools/shrink_model.py` guarda os pesos em 8 bits, com 13,8 MB em vez de 54,5 MB.
- ONNX Runtime Web (MIT), carregado do jsDelivr.
- Montserrat, Anton, Bebas Neue, Merriweather, Lobster e Caveat (SIL Open Font License 1.1),
  do [Fontsource](https://fontsource.org).
