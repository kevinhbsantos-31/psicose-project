// Conteúdo dos manuais. Fonte: regras implementadas em packages/rules (match.ts, room.ts) e docs/INFECCAO.md, GDD.md,
// DECISIONS.md (D-64, D-65). Não inventar regra aqui: mudou a regra no código → mudar este texto.
import type { MonsterId } from "@psicose/rules";

export type Page = { title: string; sections: [string, string][] };

const FAIL_COMMON = "A tentativa falha em silêncio (a vítima não fica sabendo) e você espera 60 s de recarga para tentar de novo.";
const AI_NOTE =
  "Quem julga a mensagem é o servidor, com ajuda de uma IA. Na dúvida, não infecta: ironia, brincadeira, hipótese (\"e se…\"), " +
  "citação entre aspas, repetir a isca ou contar o que outra pessoa disse não valem.";
const ACTIVATE = "No painel secreto do Monstro (topo da partida), toque em \"Isca\", toque na mensagem e depois no codinome da vítima em \"Infectar\".";

export const GENERAL: Page = { title: "Como funciona", sections: [
  ["Objetivo geral", "4 jogadores. Um deles é o Monstro, em segredo. Os Inocentes precisam descobri-lo e matá-lo com o revólver; o Monstro precisa infectá-los sem ser descoberto."],
  ["Partidas", "Toque em Jogar: o jogo procura outros 3 jogadores e monta a partida sozinho. Os papéis e os codinomes são sorteados em segredo. Ninguém vê o nome real dos outros até o fim."],
  ["Comunicação", "Tudo acontece por mensagens escritas. Mensagens nunca podem ser apagadas, e prints valem como prova."],
  ["Chat público e privado", "Público: todos leem. Abas com codinomes: conversa privada (PV) só entre você e aquele jogador. Os outros não veem o conteúdo de um PV."],
  ["Papéis", "Inocente (3 jogadores) ou Monstro (1 jogador). O Monstro tem um tipo, com uma habilidade de infecção própria, e um painel secreto que só ele vê."],
  ["Como vencer", "Inocentes: matam o Monstro com o revólver, ou o Monstro abandona a partida. Monstro: os 3 Inocentes infectados; ou só restam ele e 1 Inocente; ou um Inocente morre e os outros 2 já estão infectados."],
  ["Infecção", "O Monstro escolhe uma vítima e ativa INFECTAR. Se a vítima fizer o que aquele Monstro procura dentro do tempo, é infectada. O Monstro sabe na hora; a vítima só recebe o aviso \"Você foi infectado\" 2 minutos depois. Cada jogador só é infectado uma vez."],
  ["Revólver", "Começa com 2 balas, sem recarga. Qualquer jogador pode pegar a arma se ela estiver livre (todos são avisados) e pode largá-la. Cada disparo precisa da permissão de outro jogador; quem permite não escolhe o alvo. O portador escolhe o alvo e pode desistir. O Monstro pode segurar a arma, mas não consegue disparar."],
  ["Morte e saída", "Quem é baleado sai da partida e passa a assistir só ao chat público. Quem abandona a partida não volta, e isso conta como morte."],
] };

export const INNOCENT: Page = { title: "Jogar de Inocente", sections: [
  ["Objetivo", "Descobrir quem é o Monstro e matá-lo com o revólver antes que ele infecte vocês."],
  ["Como investigar", "Compare o que cada um diz no público com o que diz no PV. Pergunte, cobre coerência e guarde prints. O Monstro precisa provocar reações específicas: repare em quem tenta puxar você para concordar, discordar, pedir ajuda, acusar alguém, ficar calado, repetir palavras ou falar com ele no privado."],
  ["Comportamentos suspeitos", "Insistência em arrancar uma reação sua, mensagens que parecem \"iscas\", pressa para fechar conversas privadas, alguém que pega o revólver e não quer largar."],
  ["Usando os chats", "Use o público para pressionar e combinar votos de confiança; use o PV para testar uma pessoa sem o grupo ver. Lembre: o Monstro também usa PVs."],
  ["Revólver", "Qualquer um pode pegar a arma livre. Ter a arma é poder, mas sozinho você não atira."],
  ["Autorizações", "Para cada disparo, outro jogador precisa tocar em \"Permitir\". Cada permissão vale para um disparo só. Quem permite não escolhe o alvo: só dê permissão se confiar no portador."],
  ["Vitória", "O Monstro morre baleado, ou abandona a partida."],
  ["Erros comuns", "Gastar as 2 balas cedo; dar permissão a quem você não confia; reagir no impulso a uma frase estranha; achar que uma infecção decide tudo (uma infecção sozinha não dá a vitória ao Monstro)."],
  ["Dicas", "Respire antes de responder a perguntas diretas. Combine com quem você confia quem fica com a arma. Se receber o aviso de infecção, ele se refere a algo que você fez 2 minutos antes: pense no que foi."],
] };

export const MONSTER_ROLE: Page = { title: "Jogar de Monstro", sections: [
  ["Seu objetivo", "Infectar os Inocentes sem ser descoberto e baleado."],
  ["Seu Monstro", "Antes de jogar você escolhe uma preferência (um dos 8 Monstros ou Aleatório). Se for sorteado Monstro, joga com ele. Ninguém fica sabendo da sua escolha. Se você não escolher nada, vale Aleatório."],
  ["Painel secreto", "No topo da partida só você vê o painel: isca, vítimas, tempo restante, infectados (x/3) e recarga."],
  ["Regras de todos", "Só contam ações da própria vítima, depois de você ativar INFECTAR. Uma tentativa por vez (o Eco pode ter 2). Depois de uma falha, 60 s de recarga. Quem já foi infectado não pode ser de novo."],
  ["Simular infecção", "Você pode \"infectar a si mesmo\" uma vez: aparece um aviso como o das vítimas, para despistar. Não conta como infecção."],
  ["Vitória", "Os 3 Inocentes infectados; ou só restam você e 1 Inocente; ou um Inocente morre e os outros 2 já estão infectados."],
  ["Os 8 Monstros", "Silencioso, Eco, Anfitrião, Concordante, Contestador, Socorro, Delator e Confidente. Cada um tem a própria página."],
] };

export const MONSTER_PAGES: Partial<Record<MonsterId, Page>> = {
  silencioso: { title: "O Silencioso", sections: [
    ["Habilidade", "Calar a vítima: ela é infectada se ficar 80 s sem nenhuma ação pública."],
    ["Preparar", "Mande uma mensagem sua no chat Público (por exemplo, uma pergunta para a vítima). Ela será a isca."],
    ["Ativar", ACTIVATE],
    ["Canal da isca", "Só o chat Público."],
    ["O que infecta", "A vítima não manda nada no Público, não pega o revólver, não dá permissão e não dispara, e fica conectada os 80 s inteiros. Mensagens no PV não quebram o silêncio."],
    ["Tempo", "80 s."],
    ["Sucesso", "Os 80 s acabam com a vítima em silêncio público."],
    ["Fracasso", "Qualquer ação pública da vítima falha a tentativa na hora. " + FAIL_COMMON + " Se a vítima desconectar, a tentativa é anulada, sem recarga."],
    ["Válido", "Você pergunta \"Edgar, por que você sumiu?\" e Edgar só responde no seu PV durante os 80 s → infectado."],
    ["Inválido", "Edgar responde no Público aos 79 s, ou pega o revólver → falha."],
    ["Dicas", "Use quando o grupo estiver agitado e a vítima, distraída no privado. Puxe-a para uma conversa longa no PV."],
  ] },
  eco: { title: "O Eco", sections: [
    ["Habilidade", "Fazer a vítima repetir uma palavra dela mesma."],
    ["Preparar", "Toque em \"Isca\" e escolha uma mensagem que a vítima já enviou. Depois toque numa palavra dessa mensagem (de preferência um substantivo)."],
    ["Ativar", "Com a isca e a palavra escolhidas, toque em \"Infectar\" (a vítima é quem escreveu a mensagem)."],
    ["Canal da isca", "Qualquer mensagem da vítima que você consiga ver (Público ou o PV de vocês)."],
    ["O que infecta", "A vítima escrever a mesma palavra mais 4 vezes depois da ativação, em qualquer chat. Precisa ser exata: maiúsculas não importam, acento importa, plural e sinônimo não contam. A mensagem de origem não conta."],
    ["Tempo", "Sem limite."],
    ["Sucesso", "A contagem chega a 4/4 (você acompanha no painel)."],
    ["Fracasso", "O Eco não falha por tempo. Você pode cancelar uma tentativa para liberar a vaga (sem recarga)."],
    ["Vagas", "Até 2 tentativas ao mesmo tempo, com palavras diferentes; a 2ª só abre 2 min depois da 1ª."],
    ["Válido", "Palavra \"farol\": a vítima escreve \"o farol\", \"farol de novo\", \"FAROL\", \"perto do farol\" → infectada."],
    ["Inválido", "\"faróis\" ou \"farois\" não contam como \"farol\"."],
    ["Dicas", "Escolha palavras do assunto da conversa, que a vítima vai precisar repetir. Puxe o tema de novo sem usar a palavra você mesmo."],
  ] },
  anfitriao: { title: "O Anfitrião", sections: [
    ["Habilidade", "Fazer a vítima vir falar com você em particular, por iniciativa dela."],
    ["Preparar", "Não precisa de isca."],
    ["Ativar", "No painel secreto, toque no codinome da vítima em \"Infectar\". Suas conversas privadas abertas se fecham na sua tela."],
    ["Canal", "A mensagem precisa chegar no PV com você."],
    ["O que infecta", "A vítima mandar a primeira mensagem no seu PV dentro do tempo, sem você ter escrito para ela desde a ativação. Qualquer conteúdo vale."],
    ["Tempo", "25 s."],
    ["Sucesso", "Ela escreve no seu PV dentro dos 25 s."],
    ["Fracasso", "Se você mandar mensagem no PV dela durante a janela, ou ela não escrever a tempo, a tentativa falha. " + FAIL_COMMON],
    ["Válido", "Você diz no Público \"tenho uma pista, mas não vou falar aqui\"; a vítima abre seu PV e escreve \"que pista?\" → infectada."],
    ["Inválido", "Ela responde no Público, manda PV para outra pessoa, ou responde a uma mensagem que você mandou no PV dela → não infecta."],
    ["Dicas", "Desperte curiosidade no Público e fique em silêncio. Não escreva para a vítima durante os 25 s."],
  ] },
  concordante: { title: "O Concordante", sections: [
    ["Habilidade", "Fazer a vítima concordar com você em público."],
    ["Preparar", "Mande uma mensagem sua no chat Público com uma ideia clara. Ela será a isca."],
    ["Ativar", ACTIVATE],
    ["Canal da isca", "Só o chat Público."],
    ["O que infecta", "A vítima concordar, no Público, com a ideia central da isca (direta ou indiretamente, mesmo com outras palavras). Concordar no PV não vale."],
    ["Tempo", "35 s."],
    ["Sucesso", "A primeira mensagem dela que concorda de verdade, dentro dos 35 s."],
    ["Fracasso", "Os 35 s acabam sem concordância pública. " + FAIL_COMMON],
    ["Válido", "Isca: \"Precisamos nos acalmar, não é?\" → \"Sim, mano, a galera está perdendo a cabeça. Vamos parar de briga\" → infectada."],
    ["Inválido", "\"Não, nada disso\"; \"o Victor disse que concorda\"; \"aham, claro\" (ironia). " + AI_NOTE],
    ["Dicas", "Iscas sensatas e fáceis de apoiar funcionam melhor. Ninguém desconfia de quem pede calma."],
  ] },
  contestador: { title: "O Contestador", sections: [
    ["Habilidade", "Provocar a vítima até ela contestar você em público."],
    ["Preparar", "Mande no chat Público uma afirmação que dê vontade de rebater. Ela será a isca."],
    ["Ativar", ACTIVATE],
    ["Canal da isca", "Só o chat Público."],
    ["O que infecta", "A vítima discordar, negar, corrigir ou contradizer a ideia central da isca, no chat Público. O jogo não julga se a isca era absurda."],
    ["Tempo", "35 s."],
    ["Sucesso", "A primeira contestação pública da vítima dentro dos 35 s."],
    ["Fracasso", "Os 35 s acabam sem contestação pública. " + FAIL_COMMON],
    ["Válido", "Isca: \"Eu sou o Monstro\" → \"Isso é mentira, você não é o Monstro\" → infectada."],
    ["Inválido", "Mudar de assunto, pergunta neutra, concordar em parte, só acrescentar informação. " + AI_NOTE],
    ["Dicas", "Afirmações erradas, mas plausíveis, sobre a vítima provocam correção rápida."],
  ] },
  socorro: { title: "O Socorro", sections: [
    ["Habilidade", "Fazer a vítima pedir ajuda."],
    ["Preparar", "Mande uma mensagem sua no Público ou no PV com a vítima. Ela será a isca."],
    ["Ativar", ACTIVATE],
    ["Canal da isca", "Público ou PV com a vítima."],
    ["O que infecta", "A vítima pedir ajuda de verdade dentro da janela, em qualquer chat e para qualquer pessoa. Não precisa ser para você nem sobre o assunto da isca."],
    ["Tempo", "35 s."],
    ["Sucesso", "O primeiro pedido real de ajuda da vítima dentro dos 35 s."],
    ["Fracasso", "Os 35 s acabam sem pedido. " + FAIL_COMMON],
    ["Válido", "\"Alguém me ajuda?\" · \"Edgar, preciso da sua ajuda.\" · \"Pessoal, me ajudem.\" · \"Preciso de ajuda para investigar.\" → infectada."],
    ["Inválido", "Só falar a palavra \"ajuda\" (\"ajuda não adianta\"), pedido hipotético, ironia. " + AI_NOTE],
    ["Dicas", "Deixe a vítima sobrecarregada ou acuada: muitas perguntas, uma acusação, uma tarefa difícil."],
  ] },
  delator: { title: "O Delator", sections: [
    ["Habilidade", "Fazer a vítima acusar alguém em público."],
    ["Preparar", "Mande uma mensagem sua no Público ou no PV com a vítima. Ela será a isca."],
    ["Ativar", ACTIVATE],
    ["Canal da isca", "Público ou PV com a vítima."],
    ["O que infecta", "A vítima acusar publicamente qualquer jogador (citado na isca ou não), apontando-o como culpado ou como o Monstro."],
    ["Tempo", "35 s."],
    ["Sucesso", "A primeira acusação pública da vítima dentro dos 35 s."],
    ["Fracasso", "Os 35 s acabam sem acusação pública. " + FAIL_COMMON],
    ["Válido", "Isca no PV: \"Acho que alguém aqui está mentindo\" → no Público: \"Foi o Norman, ele é o Monstro\" → infectada."],
    ["Inválido", "Acusar só no PV; só citar um nome; chamar alguém de \"estranho\" ou \"suspeito\" sem culpar; brincadeira. " + AI_NOTE],
    ["Dicas", "Plante a suspeita no PV e deixe a vítima levar a acusação para o Público."],
  ] },
  confidente: { title: "O Confidente", sections: [
    ["Habilidade", "Ganhar a cumplicidade da vítima em particular."],
    ["Preparar", "Mande uma mensagem sua no Público ou no PV com a vítima. Ela será a isca."],
    ["Ativar", ACTIVATE],
    ["Canal da isca", "Público ou PV com a vítima."],
    ["O que infecta", "A vítima concordar com a ideia central da isca no PV com você. Concordar no Público nunca vale. Não precisa ser segredo nem confissão."],
    ["Tempo", "35 s."],
    ["Sucesso", "A primeira concordância dela no seu PV dentro dos 35 s."],
    ["Fracasso", "Os 35 s acabam sem concordância no PV. " + FAIL_COMMON],
    ["Válido", "No PV: \"Acho que o Victor está manipulando todo mundo\" → \"Também acho. Ele sempre tenta direcionar as decisões\" → infectada."],
    ["Inválido", "Concordar no Público; repetir ou citar a isca; discordar; ironia. " + AI_NOTE],
    ["Dicas", "Compartilhe uma desconfiança que a vítima já tem. Cumplicidade nasce de \"nós dois contra eles\"."],
  ] },
};

export const SCORING: Page = { title: "Pontuação e XP", sections: [
  ["No beta", "Ainda não há pontos, XP, níveis nem ranking. Cada partida termina só com vitória ou derrota, e o resultado é mostrado no fim."],
  ["O que conta para vencer", "Inocentes: o tiro que mata o Monstro. Monstro: as infecções (você acompanha \"infectados x/3\" no painel) e os Inocentes que morrem."],
  ["Monstros", "Nenhum Monstro vale mais que outro: todos vencem pelas mesmas condições."],
  ["Depois do beta", "Um sistema de XP e níveis está em estudo e só entra no jogo depois de aprovado."],
] };

const SEQUENCE: MonsterId[] = ["silencioso", "eco", "anfitriao", "concordante", "contestador", "socorro", "delator", "confidente"];

/**
 * Páginas visíveis. Fora da partida, tudo (é preciso conhecer os 8 para escolher a preferência).
 * Na partida: o Monstro vê só a página do Monstro dele; os Inocentes não veem nenhuma página de Monstro.
 */
export function pagesFor(role: "monstro" | "inocente" | null, monster: MonsterId | null): Page[] {
  if (role === null) return [GENERAL, INNOCENT, MONSTER_ROLE, ...SEQUENCE.map((m) => MONSTER_PAGES[m]!), SCORING];
  if (role === "inocente") return [GENERAL, INNOCENT, SCORING];
  return [...(monster && MONSTER_PAGES[monster] ? [MONSTER_PAGES[monster]!] : []), MONSTER_ROLE, GENERAL, SCORING];
}
