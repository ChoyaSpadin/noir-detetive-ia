import { useSyncExternalStore } from 'react'

export type Locale = 'pt' | 'en'
const english = {
  "DECISÃO FINAL": "FINAL DECISION",
  "Quem é o culpado?": "Who is the culprit?",
  "Esta ação encerra o interrogatório. Escolha o suspeito que cometeu o crime.": "This ends the interrogation. Choose the suspect who committed the crime.",
  "Escolha o suspeito para acusar": "Choose a suspect to accuse",
  "Por que você acha que foi ele?": "Why do you think they did it?",
  "(opcional)": "(optional)",
  "Descreva sua linha de dedução, contradições no álibi ou pistas...": "Describe your deduction, contradictions or clues...",
  "Tentar de novo": "Try again",
  "Escolher outro caso": "Choose another case",
  "Voltar": "Back",
  "Registrando acusação...": "Recording accusation...",
  "Confirmar acusação": "Confirm accusation",
  "Abrindo dossiê...": "Opening case file...",
  "Acordando a delegacia...": "Waking the station...",
  "‹ Voltar ao arquivo": "‹ Back to archive",
  "VÍTIMA": "VICTIM",
  "Assumir o caso": "Take the case",
  "O servidor grátis estava dormindo. Leva até 1 minuto na primeira visita.": "The free server was sleeping. The first visit can take up to a minute.",
  "Escolha uma pasta do arquivo da delegacia.": "Choose a case file from the station archive.",
  "INÉDITO": "NEW",
  "Caso novo escrito pela IA": "New case written by AI",
  "Ninguém nunca viu este caso. Pode levar alguns segundos.": "A case nobody has seen. This may take a few seconds.",
  "Disponível assim que a delegacia acordar...": "Available once the station wakes up...",
  "Acordando a delegacia (servidor grátis): leia as pastas enquanto isso.": "Waking the station (free server): browse the case files while you wait.",
  "DIVISÃO DE HOMICÍDIOS • ARQUIVO CONFIDENCIAL": "HOMICIDE DIVISION • CONFIDENTIAL ARCHIVE",
  "NOIR: DETETIVE IA": "NOIR: AI DETECTIVE",
  "Interrogue os suspeitos. Encontre o culpado.": "Question the suspects. Find the culprit.",
  "Começar interrogatório": "Start interrogation",
  "DOSSIÊ DO CASO #": "CASE FILE #",
  "PASTA": "FILE",
  "CONFIDENCIAL": "CONFIDENTIAL",
  "Só fala inglês. Faça as perguntas em inglês.": "Speaks English only. Ask questions in English.",
  "Digite ou segure o microfone para fazer sua pergunta a": "Type or hold the microphone to question",
  "Suspeito respondendo": "Suspect is answering",
  "Sem perguntas restantes. Hora de apontar o culpado!": "No questions left. Time to name the culprit!",
  "Acusar agora": "Accuse now",
  "Idioma em que você vai falar no microfone (toque para trocar)": "Microphone language (tap to change)",
  "Enviar": "Send",
  "Interrogatório de": "Interrogation of",
  "Perguntar a": "Ask",
  "Microfone em": "Microphone in",
  "português": "Portuguese",
  "inglês": "English",
  "Toque para trocar.": "Tap to change.",
  "Estrangeiro": "Foreign visitor",
  "entende pouco português. Em inglês ele entende melhor.": "understands little Portuguese. English works better.",
  "Perguntas:": "Questions:",
  "Rever intro": "Replay intro",
  "Acusar": "Accuse",
  "Narrador": "Narrator",
  "Introdução cinematográfica do caso": "Case cinematic introduction",
  "Pular intro ›": "Skip intro ›",
  "SUSPEITO": "SUSPECT",
  "Toque para completar": "Tap to complete",
  "Toque para avançar ›": "Tap to continue ›",
  "Suspeitos": "Suspects",
  "CASO SOLUCIONADO": "CASE SOLVED",
  "DEDUÇÃO EQUIVOCADA": "WRONG DEDUCTION",
  "Você encontrou o verdadeiro culpado!": "You found the real culprit!",
  "O verdadeiro culpado escapou na chuva...": "The real culprit escaped into the rain...",
  "CULPADO DO CASO": "THE CULPRIT",
  "RELATÓRIO DE CONCLUSÃO": "FINAL REPORT",
  "Abrindo novo caso...": "Opening a new case...",
  "Novo caso": "New case",
  "Não ouvi nada. Segure o botão enquanto fala.": "I heard nothing. Hold the button while speaking.",
  "O microfone não captou sua voz. Confira qual microfone o navegador está usando (ícone na barra de endereço).": "The microphone did not pick up your voice. Check the microphone selected in your browser.",
  "Não consegui entender o áudio.": "Could not understand the audio.",
  "Sem acesso ao microfone. Libere a permissão no navegador ou digite a pergunta.": "Microphone unavailable. Allow access in your browser or type your question.",
  "Entendendo a pergunta…": "Transcribing the question…",
  "Gravando. Solte (ou toque) para parar.": "Recording. Release (or tap) to stop.",
  "Segure para perguntar falando em inglês": "Hold to ask in English",
  "Segure para perguntar falando em português": "Hold to ask in Portuguese",
  "Silenciar som": "Mute sound",
  "Ativar som": "Enable sound",
  "Volume": "Volume",
  "calmo": "calm",
  "nervoso": "nervous",
  "irritado": "irritated",
  "triste": "sad",
  "evasivo": "evasive",
  "Como a IA funcionou": "How the AI worked",
  "Guardas de saída acionadas": "Output guards triggered",
  "Respostas desta sessão": "Responses in this session",
  "Nenhuma resposta nesta sessão.": "No responses in this session.",
  "Carregando relatório...": "Loading report...",
  "Não foi possível carregar o relatório.": "Could not load report.",
  "Recorte do prompt": "Prompt slice",
  "Somente em português": "Portuguese only",
  "Não foi possível carregar o caso. Verifique a conexão com o servidor.": "Could not load the case. Check your connection.",
  "Falha ao abrir caso:": "Could not open case:",
  "a resposta demorou demais; tente novamente": "the response timed out; please retry",
  "O suspeito não pôde responder agora.": "The suspect could not answer now.",
  "Não foi possível obter a resposta": "Could not get an answer",
  "Aguarde o suspeito terminar a resposta antes de acusar.": "Wait for the suspect to finish answering before accusing.",
  "Erro ao registrar acusação.": "Could not record accusation.",
  "Não foi possível enviar a acusação": "Could not submit accusation",
  "Caso não carregado.": "Case not loaded.",
  "a conexão caiu no meio da resposta": "the connection dropped during the response",
  "Erro": "Error",
  "Caso não encontrado ou expirado. Abra um caso novo.": "Case missing or expired. Open a new case.",
  "Caso não encontrado no arquivo.": "Case not found in the archive.",
  "Este caso já foi encerrado.": "This case is already closed.",
  "Acabaram suas perguntas. Hora de acusar alguém.": "No questions left. Time to accuse someone.",
  "Suspeito inválido.": "Invalid suspect.",
  "Os suspeitos estão em silêncio (IA indisponível). Tente de novo.": "The suspects are silent (AI unavailable). Try again.",
  "Os suspeitos estão em silêncio (IA indisponível).": "The suspects are silent (AI unavailable).",
  "Reconhecimento de voz indisponível. Digite a pergunta.": "Speech recognition unavailable. Type your question.",
  "Gravação longa demais. Faça uma pergunta curta.": "Recording too long. Ask a short question.",
  "Não consegui entender o áudio agora. Tente de novo ou digite.": "Could not understand the recording. Try again or type.",
  "Não ouvi sua voz. Confira o microfone e fale perto dele.": "No voice detected. Check your microphone and speak closer.",
  "O limite diário do servidor grátis acabou. Volte amanhã.": "The free server reached its daily limit. Come back tomorrow."
} as const
export type TranslationKey = keyof typeof english
const listeners = new Set<() => void>()
function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem('noir-language')
    if (saved === 'pt' || saved === 'en') return saved
  } catch { /* storage unavailable */ }
  return navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en'
}
let locale = initialLocale()
export function getLocale(): Locale { return locale }
export function setLocale(value: Locale): void {
  locale = value
  document.documentElement.lang = value === 'en' ? 'en' : 'pt-BR'
  try { localStorage.setItem('noir-language', value) } catch { /* storage unavailable */ }
  listeners.forEach((notify) => notify())
}
export function useLocale(): Locale {
  return useSyncExternalStore((notify) => { listeners.add(notify); return () => { listeners.delete(notify) } }, getLocale)
}
export function t(key: TranslationKey): string { return locale === 'en' ? english[key] : key }

/** API errors are dynamic input: translate only known messages. */
export function translateDetail(message: string): string {
  if (locale !== 'en') return message
  if (Object.hasOwn(english, message)) return english[message as TranslationKey]
  const wait = /^Muitos pedidos seguidos\. Tente de novo em (\d+) min\.$/.exec(message)
  return wait ? `Too many requests. Try again in ${wait[1]} min.` : message
}
