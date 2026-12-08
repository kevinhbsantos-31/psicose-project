# Site: da demonstração à versão real (afiliados, cupons e loja)

Plano para o proprietário decidir. **Nada aqui foi aprovado nem implementado.** Data: 16/11/2026.

## 1. O que existe hoje (demonstração)

O site (`apps/web`) é HTML/CSS/JS puro, roda só no navegador e guarda tudo no `localStorage`. Não há login real,
nem banco, nem pagamento. Tudo que aparece é marcado como DEMONSTRAÇÃO.

- **Área do afiliado** (`#/afiliado`):
  - painel, link, indicações, vendas, comissões e pagamentos;
  - **campanhas**: links com nome, no formato `#/r/CODIGO/campanha`;
  - **pedidos de cupom** (D-60).
- **Painel do administrador** (`#/admin`):
  - afiliados e pagamentos aos sábados;
  - **cupons**: aprovar ou recusar pedidos, ajustar o desconto e a quantidade, criar, ativar e desativar.
- **Regras de comissão** (`packages/finance`, testadas):
  - 50% do líquido, vitalícia (D-41);
  - ciclo de sábado (D-42);
  - estorno em reembolso.
- **Trilha do site**: 6 faixas sorteadas e trocadas a cada 1–3 min (D-62 pede ao menos 7: falta 1 faixa).

## 2. O que a versão real precisa

| # | Peça | O que é | Custo previsto |
|---|---|---|---|
| 1 | **Banco** (Supabase do PSICOSE) | Tabelas: `affiliates`, `referrals` (vínculo imutável), `campaigns`, `coupon_requests`, `coupons`, `coupon_redemptions`, `orders`, `commissions`, `payouts`, com regras de acesso (RLS) por papel: administrador, afiliado e usuário (D-60) | Plano Free do Supabase (o staging já existe; a produção é a PT-10) |
| 2 | **Login no site** | Mesmas contas do app (Supabase Auth). E-mail e senha; código só na confirmação do cadastro (D-47). Hoje a demonstração ainda pede código a cada entrada, como na regra antiga D-24 | Free |
| 3 | **Servidor do site** | Worker na Cloudflare que calcula valores, comissões e cupons. O navegador nunca decide valores | Workers Free |
| 4 | **Pagamento** (PT-09) | PIX e cripto (D-61), por um intermediador com aviso automático (*webhook*) de pagamento confirmado. Só então a venda vale e a compra chega à conta no app | Sem mensalidade nos intermediadores comuns, mas cobram taxa por venda: **comparar antes** |
| 5 | **Hospedagem do site** | Cloudflare Pages com domínio próprio | Pages Free; o domínio é pago à parte (opcional) |
| 6 | **Entrega no app** | O app lê as compras da conta (skins, Monstros) | — |
| 7 | **Textos legais** | Termos, privacidade e regras do programa de afiliados (PT-14) | Revisão jurídica |

Ordem sugerida: 1 → 2 → 3 → 4 em ambiente de testes (*sandbox* do intermediador) → 5 → 7 → produção.

## 3. Decisões que faltam (o proprietário decide)

1. **Intermediador de pagamento** para PIX e para cripto (PT-09). Posso montar uma comparação de taxas, prazos e documentação exigida.
2. **Carência** antes de liberar a comissão. Hoje está provisória em 7 dias.
3. **Estorno de comissão já paga**: descontar dos próximos pagamentos ou absorver?
4. **Como pagar os afiliados**: PIX manual pelo administrador (como na demonstração) ou automático?
5. **Cupons**:
   - desconto máximo permitido;
   - se o cupom de um afiliado vincula o comprador a ele quando o comprador não tem indicação;
   - um uso por cliente ou vários;
   - se acumula com outras promoções.

   Pela D-41, o desconto reduz o líquido e, portanto, a comissão.
6. **Impostos** como dedução do líquido, e regras fiscais dos afiliados.
7. **Arredondamento**: hoje está provisório em meio centavo para cima.
8. **Domínio** do site e **produção** (PT-10): ambos podem ter custo e exigem autorização.

## 4. O que não muda

- Vendas **só no site**; o app só joga (D-61).
- Sem *pay-to-win* (D-13).
- Comissão de 50% do líquido, vitalícia e com vínculo imutável (D-41).
