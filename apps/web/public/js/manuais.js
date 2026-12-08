// Manual de cada Monstro em "Meus Monstros" (pedido do proprietário, 21/11/2026).
// Regras: resumo de docs/INFECCAO.md (§1 e §3, aprovadas D-43/D-44; Socorro no beta: D-65). Não inventar regra aqui:
// se a especificação mudar, este arquivo muda junto. A "dica" é orientação de jogo, não regra.

// Arte nova dos Monstros, sem texto (PT-24, em avaliação pelo proprietário). Chave = id do Monstro.
export const MONSTER_ART = Object.fromEntries(
  ["01-concordante", "02-contestador", "03-silencioso", "04-socorro", "05-delator", "06-confidente", "07-eco", "08-reflexo", "09-anfitriao", "10-observador"]
    .map((f, i) => [i + 1, `img/monstros/arte/${f}.webp`]),
);

export const INFECCAO_GERAL = [
  "Você escolhe um alvo e aciona INFECTAR. A partir daí o servidor observa só o que o alvo faz; o relógio é o do servidor.",
  "Mensagens de outros jogadores, e as suas, nunca contam. Só valem ações do alvo depois que você acionou.",
  "Deu certo: você é avisado na hora. A vítima só descobre 2 minutos depois, e aí todos veem que ela está infectada.",
  "Todo infectado é devorado 5 minutos depois da confirmação.",
  "Não deu certo: você espera 60 segundos antes de tentar de novo. Cada jogador só pode ser infectado uma vez.",
  "Cair da partida ou deixar o app em segundo plano nunca conta como ação do alvo.",
];

// passos: como usar · conta: o que infecta · nao: o que não conta · dica: uma orientação simples.
export const MANUAIS = {
  1: {
    passos: ["Escreva no chat uma mensagem sua com uma ideia clara: essa é a sua isca.", "Marque a isca, escolha o alvo e acione INFECTAR. A janela dura 35 segundos."],
    conta: "O alvo concordar com a ideia central da isca, no público ou falando com você, mesmo com outras palavras ou só em parte.",
    nao: "Negar, discordar, citar sem apoiar, contar o que outra pessoa acha ou usar as mesmas palavras com sentido contrário.",
    dica: "Faça a isca parecer óbvia e sensata, do tipo que qualquer um confirmaria sem pensar.",
  },
  2: {
    passos: ["Escreva uma mensagem sua com uma afirmação: essa é a sua isca.", "Marque a isca, escolha o alvo e acione INFECTAR. A janela dura 35 segundos."],
    conta: "O alvo contestar a ideia central da isca: negar, discordar, corrigir ou rebater, no público ou falando com você.",
    nao: "Mudar de assunto, fazer pergunta neutra, citar sem se opor, concordar em parte ou só acrescentar informação.",
    dica: "Afirme algo sobre o alvo que ele vai querer negar na hora. A isca não precisa ser verdade.",
  },
  3: {
    passos: ["Escreva uma mensagem no chat público para dar contexto: essa é a sua isca.", "Escolha o alvo e acione INFECTAR. Começa uma contagem de 80 segundos."],
    conta: "O alvo passar os 80 segundos inteiros sem nenhuma interação pública: sem mensagem no público e sem pegar, autorizar ou disparar o revólver.",
    nao: "Qualquer interação pública do alvo encerra a tentativa na hora. Mensagens no PV não quebram o silêncio. O alvo precisa estar conectado o tempo todo.",
    dica: "Escolha quem já está acuado ou calado: é mais fácil prolongar um silêncio do que provocar um.",
  },
  4: {
    passos: ["Escreva uma isca no público ou no PV com o alvo.", "Escolha o alvo e acione INFECTAR. A janela dura 35 segundos."],
    conta: "No beta: qualquer pedido real de ajuda do alvo dentro da janela, em qualquer canal e para qualquer pessoa.",
    nao: "Só mencionar a palavra \"ajuda\", pedido hipotético, ironia ou pergunta que não pede nada.",
    dica: "Mostre-se útil e disponível antes de agir: quem confia em você pede ajuda sem perceber.",
  },
  5: {
    passos: ["Escreva uma isca sua no público ou no PV com o alvo.", "Escolha o alvo e acione INFECTAR. A janela dura 35 segundos."],
    conta: "O alvo acusar publicamente qualquer outro jogador, citado ou não na sua isca.",
    nao: "Acusar só no PV, fazer pergunta neutra, apenas citar um nome, repetir a acusação de outra pessoa, discutir hipóteses sem apontar ninguém, ironia ou brincadeira.",
    dica: "Não acuse você mesmo: plante a dúvida e deixe o alvo dar o nome em voz alta.",
  },
  6: {
    passos: ["Escreva uma isca sua, no público ou no PV.", "Escolha o alvo e acione INFECTAR. A janela dura 35 segundos."],
    conta: "O alvo concordar com a ideia central da isca, mas só em mensagem no PV com você.",
    nao: "Concordar no público nunca vale. Repetir ou citar a isca, discordar, ironia ou pergunta neutra também não.",
    dica: "Puxe o alvo para o PV e trate a conversa como cumplicidade entre vocês dois.",
  },
  7: {
    passos: ["Escolha uma palavra que o alvo já escreveu, em qualquer canal. Ela precisa ser um substantivo.", "Acione INFECTAR. Não há prazo: a contagem segue até o fim."],
    conta: "O alvo escrever essa palavra exata mais 4 vezes, em qualquer canal. Maiúsculas não importam; o acento importa.",
    nao: "Variações não contam (\"fáceis\" não é \"fácil\"), nem sinônimos. A mensagem de onde você tirou a palavra também não conta.",
    dica: "Escolha uma palavra que o alvo usa sem perceber e puxe conversas em que ele precise dela. Você pode ter 2 palavras ativas ao mesmo tempo.",
  },
  8: {
    passos: ["Acione MONTAR ISCA e faça de 10 segundos a 2 minutos de ações suas, com pelo menos 3 ações válidas.", "Escolha o alvo e acione INFECTAR. A observação dura 50 segundos, em todos os canais."],
    conta: "O alvo repetir o seu padrão de ações com semelhança acima de 75%. A ordem não importa.",
    nao: "Exatamente 75% não infecta. Cada tentativa exige uma isca nova.",
    dica: "Monte a isca com ações que o alvo já costuma fazer: é mais fácil ele se parecer com você.",
  },
  9: {
    passos: ["Escolha o alvo e acione INFECTAR. Todos os seus PVs abertos se fecham.", "Começa uma contagem de 25 segundos."],
    conta: "O alvo abrir o seu PV e mandar a primeira mensagem por iniciativa própria, com qualquer conteúdo, dentro dos 25 segundos.",
    nao: "Só abrir o PV, ficar no público, mandar PV para outra pessoa, responder a uma mensagem sua ou agir depois dos 25 segundos.",
    dica: "Antes de agir, crie um motivo para o alvo querer falar com você em particular. Durante a janela, não escreva para ele.",
  },
  10: {
    passos: ["Escolha a vítima: a observação começa na hora e não tem prazo.", "Vá registrando mensagens ou ações da vítima. O jogo decide qual item do Livro de Registros cada uma preenche."],
    conta: "Preencher 10 itens diferentes do Livro de Registros (30 ações fixas, iguais em toda partida). Ao completar 10, a infecção é automática.",
    nao: "Trocar de vítima zera tudo. Só contam ações da vítima depois que você a escolheu, e cada item conta uma vez.",
    dica: "Fique com uma vítima falante: quem escreve muito preenche o livro mais rápido.",
  },
};
