# PSICOSE — Identidade visual

Dono: Agente 4. Referência central: **logotipo oficial** (D-36). O arquivo é `assets/branding/logo-psicose.jpeg`, de 1536×1024 px.

## Regra do logotipo

- Usar sempre o arquivo original. As cópias ficam em `apps/web/public/img/` e em `apps/mobile/assets/branding/` e são idênticas: mesmo hash.
- **Nunca** recortar, filtrar, redesenhar nem converter o arquivo. Efeitos (interferência, sombra) ficam **por cima**, em CSS ou no componente.
- Pendente com o proprietário: versão **quadrada** do logotipo para o ícone do app e o favicon, e versão para a splash.

## O que o logotipo define

| Elemento | No logotipo | Como aplicar |
|---|---|---|
| Suporte | Fotografia antiga, cantos arredondados gastos, borda creme | Cards e imagens com cantos de 10 px e borda creme/sépia |
| Letras | Serifa vitoriana em caixa-alta, cor de osso rachado, contorno vermelho | Títulos em serifa clássica, cor osso, contorno ou brilho vermelho |
| Pincelada | Traço vermelho-sangue sob o nome | Sublinhado irregular sob títulos e no item ativo do menu |
| Sinal | Cortes horizontais de VHS nas letras | Corte rápido no hover e na transição de página, nunca contínuo |
| Luz | Quente e fraca, sombras densas | Fundo quase preto com vinheta e brilho âmbar discreto |
| Símbolos | Porta escura, figura cinza esguia, mão de dedos longos, papel de parede floral descascado, retrato antigo | Silhuetas provisórias em cinza esfumaçado; o logotipo como capa |

## Paleta (tokens)

| Token | Hex | Uso |
|---|---|---|
| preto-sépia | `#0d0a08` | Fundo |
| tinta | `#16110d` | Campos e áreas recuadas |
| marrom | `#2a1f16` | Painéis e cards |
| borda | `#3d2d20` | Borda gasta |
| âmbar | `#64492f` | Luz e realce |
| osso | `#ebe0cb` | Texto principal |
| osso apagado | `#b6a78c` | Texto secundário |
| creme | `#d9ccb2` | Moldura de fotografia |
| rosa floral | `#8e5d4f` | Detalhe (papel de parede) |
| vermelho | `#7a1414` / `#a3201c` | Botão principal, pincelada, alertas |

## Tipografia

- **Site:** títulos em *IM Fell English SC*, rótulos em *Special Elite*, texto corrido em *Inter*, para manter a legibilidade.
- **App:** serifa e monoespaçada do sistema, sem novas dependências. Trocar quando houver uma fonte licenciada da marca.

## Onde está aplicado

- **Site:** `apps/web/public/css/style.css`, com tokens em `:root`. Na capa, o logotipo entra em `app.js`, no `BRAND`.
- **App:**
  - paleta, fonte e o componente `Logo` em `apps/mobile/src/ui.tsx`;
  - logotipo no login;
  - estilos da sala em `RoomScreen.tsx`;
  - tema escuro no `app.json`.

## Painel principal do jogador (aprovado em 17/11/2026)

Referência visual do proprietário: menu de tábuas de madeira com medalhões à esquerda, personagem no centro e **JOGAR** em
placa de madeira no canto inferior direito. Integrada à identidade acima (tokens, logotipo oficial sem alteração, luz âmbar).

- **Itens, na mesma ordem nos dois lados:** Perfil, Estatísticas, Ranking, Conquistas, Inventário, Meus Monstros, Minhas Skins,
  Configurações. Topo direito: Como jogar, Manual e Som. Seções sem sistema pronto mostram aviso honesto, nunca dados inventados.
- **Personagem central:** silhueta neutra **provisória**, desenhada em código. Será trocada pelo personagem ou Monstro
  escolhido quando o design dos personagens for aprovado. As imagens antigas dos Monstros não são usadas no centro.
- **Site:** rota `/painel` (destino após o login; a página inicial pública não mudou). `js/painel.js` + estilos `.pn-*`
  em `css/style.css`. Tela larga: composição da referência. Até 760 px: menu à esquerda, figura à direita, JOGAR largo
  embaixo. JOGAR mostra aviso de "em desenvolvimento" até existir o cliente de jogo no navegador.
- **App:** `src/screens/HomeScreen.tsx`, em retrato (orientação global inalterada). Silhueta e ícones são os mesmos
  desenhos do site convertidos em PNG (`assets/painel/`), porque o app não tem biblioteca de SVG.

## Civis: aparências-base (aprovadas em 18/11/2026)

- Direção artística: **Dark Graphic Novel** (HQ adulta de terror psicológico: traço de tinta, aguada, sombras fortes, paleta marrom/bege/preto).
- **8 aparências-base** com a roupa padrão: Masculino 1–4 e Feminino 1–4. No jogo são só "Aparência N"; **não registram a etnia do jogador**.
- Cadastro: escolhe masculino ou feminino e depois 1 das 4 daquele tipo. Site: troca em `/painel/perfil` (só entre as 4 do mesmo tipo) (salva em `perfil.aparencia`, demonstração local no navegador); o palco do painel mostra a aparência escolhida
  ou a silhueta neutra com o botão "Escolher aparência". Imagens em `apps/web/public/img/civis/` (`m1`–`m4`, `f1`–`f4`, `.webp` + `-mini.webp`).
- Origem: SDXL Base 1.0 (licença CreativeML OpenRAIL++-M) no Kaggle, recorte com rembg (isnet-general-use). Prompts, seeds e originais em
  `C:\PSICOSE-arte\graphic-novel\` (`saida-etnias\registro.json`, `registro-parda.json`). Seeds: M 3101/3111/3123/3130, F 3201/3211/3220/3231.
- Pendente: aparência no app (Android); variações de rosto para piscar/olhar/alerta/sorriso (sem esses quadros, `QUADROS` em `palco.js` fica vazio; apontar para arquivos ausentes deixava m1 e f2 invisíveis).
- Guarda-roupa básico (D-73): camadas em `apps/web/public/img/roupas/<id>/` (`base`, `calca-<peça>`, `tronco-<camisa>-<externa|nenhuma>`), geradas por `C:\PSICOSE-arte\graphic-novel\guarda_roupa_notebook.py`. Catálogo em `js/roupas.js`; um personagem só usa as camadas depois de entrar em `ARTE_PRONTA`. Integrados em 20/11/2026: m1, m3, m4, f2, f3. A máscara da roupa de cima termina no quadril (abaixo é calça), senão o casaco comprido dos originais contamina as peças.

## Assinatura Kreative Vision (padrão institucional do proprietário, 2026-11-19)

- Rodapé do site (`footer()` em `apps/web/public/js/portal.js`) e telas de login e menu do app (`apps/mobile/src/kreative.tsx`, usado em `App.tsx`).
- Logotipo oficial sem alterações: `apps/web/public/img/kreative-logo.jpeg` e `apps/mobile/assets/branding/kreative-logo.jpeg`.
- Logo e frase abrem o Instagram oficial (`KREATIVE_INSTAGRAM`).
- Brilho verde→vermelho: hover, foco ou toque no site; halo e sublinhado ao toque no app. Sem animação quando o sistema pede redução de movimento.
