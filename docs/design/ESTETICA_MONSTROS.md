# Estética dos Monstros — PROPOSTA (aguardando aprovação do proprietário)

Pedido do proprietário (20/11/2026): cada Monstro com estética própria, horror grotesco inspirado no **Inferno de Dante**
e nos monstros de **jogos de dark fantasy** (Dark Souls), unido à personalidade de cada um. Futuro: skins de Monstro.
Diagnóstico da arte atual (`apps/web/public/img/monstros/`): os 10 são a mesma figura humana pálida, magra e sem rosto,
na mesma paleta; só o gesto muda. Além disso, o texto do card está "queimado" na imagem.

## Regras comuns (o que une os 10)

1. **Contrapasso de Dante:** o corpo do Monstro é o castigo do seu próprio pecado (a personalidade do card vira carne).
   O Inferno de Dante é domínio público; podemos citar círculos e castigos livremente.
2. **Jogos de dark fantasy só como referência conceitual** (como Among Us/Town of Salem no `CLAUDE.md`): corpos deformados,
   decadência, escala, tristeza no horror. **Nunca** copiar criatura, chefe, armadura ou silhueta de um jogo existente.
3. **Silhueta única:** cada Monstro precisa ser reconhecível como uma mancha preta. É a regra que garante que não se pareçam.
4. **Mesmo mundo:** foto antiga manchada, sépia, luz de lampião da esquerda (como os eventos, D-75).
   Cada Monstro ganha **uma única cor de destaque** sobre o sépia.
5. **Grotesco sem gore explícito:** deformação, costura, cera, gelo, lama, pele estranha. Sem vísceras expostas nem desmembramento detalhado.
6. **Arte sem texto:** nome, especialidade e frase passam a ser montados pela interface do card, não desenhados na imagem.
7. **Skins futuras:** mudam material, cor e adereços, mas **mantêm a silhueta**, para o Monstro continuar reconhecível.

## Fichas

| # | Monstro (pecado) | Castigo de Dante usado | Corpo e silhueta | Cor de destaque |
|---|---|---|---|---|
| 1 | **O Concordante** (consenso, manipulação pela confiança) | Hipócritas (8º círculo): mantos dourados por fora, de chumbo por dentro | Manto em forma de sino, pesado, que arrasta no chão; cabeça pequena, sempre inclinada "concordando", sobre um pescoço comprido e curvado; sorriso fixo de máscara; o manto é forrado de mãos costuradas que aplaudem | Dourado manchado |
| 2 | **O Contestador** (orgulho de estar certo, negação) | Orgulhosos curvados sob pedras (Purgatório) e semeadores de discórdia (8º círculo) | Corpo torcido para trás, coluna arqueada, carregando nas costas uma pedra de onde brotam bocas que dizem "isso nunca aconteceu"; dedo acusador comprido demais | Vermelho-ferrugem |
| 3 | **O Silencioso** (medo de se expor) | Invejosos de olhos costurados (Purgatório), aqui com a boca | Muito alto e estreito, enrolado em mortalha; boca costurada com arame; dedos longos como agulhas (as perguntas curtas e invasivas) | Cinza-azulado frio |
| 4 | **O Socorro** (dependência) | Afogados no lodo do Estige (5º círculo) | Meio corpo afundado em lama; muitos braços longos demais saindo do lodo para agarrar; tronco oco, rosto de quem implora | Verde de pântano |
| 5 | **O Delator** (paranoia coletiva, acusação) | Traidores presos no gelo do Cocito (9º círculo) | Corpo preso num bloco de gelo até a cintura; um único braço enorme e ossudo apontando; o braço é coberto de olhos | Azul-gelo |
| 6 | **O Confidente** (segredo) | Conselheiros fraudulentos envoltos em chama (8º círculo) | Curvado, inclinado como quem cochicha; corpo fechado com selos de cera, como uma carta lacrada; a cabeça é uma chama presa numa gaiola; bocas nas palmas das mãos | Âmbar de cera de vela |
| 7 | **O Eco** (contágio da linguagem) | Coro dos condenados que repetem o mesmo lamento | Massa de rostos fundidos num só corpo; pescoço comprido com bocas enfileiradas como tubos de órgão, todas abertas na mesma palavra | Latão oxidado |
| 8 | **O Reflexo** (pertencimento, identidade) | Gerião (fraude): rosto de homem justo, corpo de serpente | Dois corpos colados de costas, um perfeito e um inacabado, de cera derretida; rosto liso de espelho rachado, que mostra quem olha; cacos encravados na pele | Prata de mercúrio |
| 9 | **O Anfitrião** (hospitalidade, permissão) | Portão do Inferno ("deixai toda esperança") | Altíssimo, de fraque apodrecido, sempre curvado em reverência; a caixa torácica abre como porta dupla e dentro há só escuridão; molho de chaves feitas de dedos | Carmim de veludo |
| 10 | **O Observador** (sugestão, paranoia) | Lúcifer de três rostos (9º círculo) e as rodas cheias de olhos | Corpo torto, sempre meio escondido atrás de um batente; cabeça feita de olhos em hastes, a maioria fechados; as bordas do corpo somem, como se ninguém pudesse confirmar que ele está ali | Amarelo doentio |

## Como produzir (após aprovação)

1. Folha de conceito para cada Monstro (silhueta preta + 2 variações) no Kaggle, mesmo pipeline das roupas; o proprietário escolhe.
2. Arte final sem texto (retrato do card + versão de corpo inteiro para a foto da vitória, D-75).
3. O card do site e do app passa a montar o texto por cima da arte.
4. Depois: catálogo de skins de Monstro (mantendo a silhueta) — com o Agente 5 (economia, sem pay-to-win).

## Rodada 1 de conceitos (20/11/2026) — aprovada a proposta, conceitos NÃO aprovados ainda

- Gerador: `C:\PSICOSE-arte\graphic-novel\kaggle\gerar_monstros_conceito.py` (SDXL Base 1.0, seeds 8101–8103, 2× T4).
  Saída: `C:\PSICOSE-arte\graphic-novel\saida-monstros-conceito\` (`folha_<n>.jpg` = 3 variações + silhueta; `silhuetas.jpg`).
- Resultado: o mundo (sépia, tinta, luz de lampião) acertou; os **traços grotescos de cada ficha não saíram** (mãos que aplaudem,
  pedra de bocas, bloco de gelo, braço de olhos, gaiola de chama, bocas-tubo, rosto de espelho, peito-porta). O SDXL base cai em
  "encapuzado" ou "esqueleto magro", então os Monstros ainda se parecem. Melhores pontos de partida: Silencioso (A/C), Anfitrião (A),
  Observador (A), Socorro (A), Delator (A).
- Próxima rodada: guiar a forma em vez de só descrever (silhueta-guia desenhada por Monstro + img2img/ControlNet), prompt curto com
  1–2 traços por vez.

## Rodada 2 (20–21/11/2026) — guiada pela silhueta

- O proprietário gostou da linha da rodada 1 e autorizou continuar. Guias: `kaggle/guias_monstros.py` → `saida-monstros-guias/`.
  Gerador: `kaggle/gerar_monstros_r2.py` (img2img SDXL sobre a guia, forças 0,62/0,72/0,82, seed 8201). Saída: `saida-monstros-r2/`.
- Resultado: agora cada Monstro tem silhueta própria e o traço que o define (manto de mãos, mortalha costurada, braços no lodo,
  bloco de gelo, gaiola de chama, pescoço de bocas, corpos colados, peito-porta, olhar do batente). Perdeu parte do traço de
  tinta da rodada 1 (ficou mais chapado). Contestador ainda sem a pedra de bocas.
- Próximo: rodada 3 = passe de detalhe (img2img de força baixa com o estilo da rodada 1) só nas variações escolhidas.

## Rodadas 3 e 4 (21/11/2026) — acabamento

- Rodada 3 (`kaggle/gerar_monstros_r3.py`, `saida-monstros-r3/`): img2img de força 0,35–0,45 sobre a variação escolhida da rodada 2.
  **Não funcionou:** as variações saíram praticamente iguais à base. Guia nova do Contestador (pedra de bocas maior).
- Rodada 4 (`kaggle/gerar_monstros_r4.py`, `saida-monstros-r4/`): ControlNet canny SDXL prende os contornos e o estilo é repintado
  (força/peso 0,65/0,7 · 0,8/0,6 · 0,9/0,5). Variação C (0,9) devolve textura de papel, tinta e envelhecimento sem perder a forma.
  Bons: Concordante C, Silencioso C, Contestador B/C (a pedra virou uma criatura que paira sobre ele), Confidente B/C,
  Eco C, Reflexo C, Anfitrião C, Observador C. Delator e Socorro quase não mudaram (cores chapadas fortes demais).
- Ainda nada aprovado nem integrado.

## No site para avaliação (21/11/2026)

- Pedido do proprietário: os Monstros com a arte nova na loja (aba Monstros) e em "Meus Monstros", com o Manual (D-76).
  Arquivos: `apps/web/public/img/monstros/arte/<n>.webp` (600×877): variação C da rodada 4; Delator e Socorro
  da rodada 5 (`kaggle/gerar_monstros_r5.py`, abaixo).
- Os cards oficiais com texto (`img/monstros/*.jpeg`) continuam na página pública de Monstros e nas fichas.
- Arte em avaliação: o proprietário pode pedir troca de qualquer Monstro.
- Rodada 5 (21/11/2026, `saida-monstros-r5/`): Delator e Socorro com força 1,0 e peso 0,4 (variação D) recuperaram a textura;
  substituíram os provisórios no site.
