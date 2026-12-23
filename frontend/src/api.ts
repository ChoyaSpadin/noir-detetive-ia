// Contrato com o backend (FastAPI). Mantenha em sincronia com backend/app/schemas.py.
import { t, translateDetail } from './i18n'

export type Emotion = 'calmo' | 'nervoso' | 'irritado' | 'triste' | 'evasivo'

export interface SuspectLook {
  color: string // cor principal do corpo, hex
  accent: string // cor de detalhe, hex
  hat: boolean
  height: number // 0.9 a 1.1, escala
  gender?: 'feminino' | 'masculino' | null
}

export interface PublicSuspect {
  id: string
  name: string
  role: string
  description: string
  look: SuspectLook
  nationality?: string | null // estrangeiro: fala com sotaque (voz Kokoro)
  speaks_portuguese?: boolean // false: só entende perguntas em inglês
}

// Cenas da intro animada, na ordem em que são tocadas.
// establishing: plano da cidade/prédio na chuva, com o letreiro do lugar e da data
// crime: o crime nas sombras (silhueta sem rosto, copo caindo, luz piscando). Nunca revela quem foi
// arrival: o detetive (jogador, câmera em primeira pessoa) chega à cena do crime
// officer: o policial fala com o detetive na cena do crime
// suspect: a câmera mostra um suspeito na sala de interrogatório (suspect_id obrigatório)
export type PrologueShot = 'establishing' | 'crime' | 'arrival' | 'officer' | 'suspect'

export interface PrologueLine {
  shot: PrologueShot
  speaker: 'narrador' | 'policial'
  text: string
  suspect_id: string | null
}

export interface PublicCase {
  language: 'pt' | 'en'
  library_id: string | null
  prologue: PrologueLine[]
  officer_name: string // ex.: "Sargento Moreira"
  case_id: string
  title: string
  setting: string
  intro: string
  victim: { name: string; description: string }
  suspects: PublicSuspect[]
  max_questions: number
  questions_left: number
}

export interface InterrogateResponse {
  answer: string
  emotion: Emotion
  questions_left: number
  provider: string // "withheld"; real provider is available in AIReport after accusation
  audio_url?: string | null // 1ª frase falada
  audio_urls?: string[] // resposta falada, frase por frase
}

export interface AccuseResponse {
  correct: boolean
  culprit_id: string
  culprit_name: string
  explanation: string
}

export interface NewCaseRequest {
  library_id?: string | null
  language?: 'pt' | 'en'
}

export interface AIResponseMetric {
  suspect_id: string
  provider: string
  model: string | null
  latency_ms: number
}

export interface AIPromptSlice {
  suspect_id: string
  name: string
  prompt: string
}

export interface AIReport {
  suspects: AIPromptSlice[]
  responses: AIResponseMetric[]
  guard_count: number
}

/** Endereço do servidor. No Render vem só o host (ex.: noir-api.onrender.com): vira https://host. */
function apiBase(): string {
  const raw = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/$/, '')
  if (!raw) return ''
  return /^https?:\/\//.test(raw) ? raw : `https://${raw}`
}

export const API_BASE = apiBase()
const BASE = API_BASE

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(translateDetail(message))
    this.status = status
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    let detail = `${t('Erro')} ${res.status}`
    try {
      const data = await res.json()
      if (data?.detail) detail = String(data.detail)
    } catch {
      /* resposta sem JSON */
    }
    throw new ApiError(res.status, detail)
  }
  return res.json() as Promise<T>
}

export type StreamEvent =
  | { type: 'emotion'; emotion: Emotion }
  | { type: 'piece'; text: string; audio_url: string | null }
  | { type: 'done'; answer: string; emotion: Emotion; questions_left: number; provider: string }
  | { type: 'error'; detail: string }

/** Interrogatório em tempo real: chama onEvent para cada trecho (texto + voz) assim que chega. */
async function interrogateStream(
  caseId: string,
  suspectId: string,
  question: string,
  onEvent: (e: StreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(`${BASE}/api/cases/${caseId}/interrogate/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ suspect_id: suspectId, question }),
    signal,
  })
  if (!res.ok || !res.body) {
    let detail = `${t('Erro')} ${res.status}`
    try {
      const data = await res.json()
      if (data?.detail) detail = String(data.detail)
    } catch {
      /* sem JSON */
    }
    throw new ApiError(res.status, detail)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      let sep = buf.indexOf('\n\n')
      while (sep >= 0) {
        const block = buf.slice(0, sep)
        buf = buf.slice(sep + 2)
        for (const line of block.split('\n')) {
          if (!line.startsWith('data: ')) continue
          const ev = JSON.parse(line.slice(6)) as StreamEvent
          if (ev.type === 'error') throw new Error(translateDetail(ev.detail))
          onEvent(ev)
          if (ev.type === 'done') return
        }
        sep = buf.indexOf('\n\n')
      }
    }
    throw new Error(t('a conexão caiu no meio da resposta'))
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

/** Pergunta falada -> texto (o backend usa o Whisper; entende português e inglês). */
async function transcribe(caseId: string, audio: Blob, language: 'pt' | 'en'): Promise<string> {
  const ext = audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm'
  const form = new FormData()
  form.append('audio', audio, `pergunta.${ext}`)
  form.append('language', language) // o jogador escolhe: sem isso o Whisper traduz
  const res = await fetch(`${BASE}/api/cases/${caseId}/transcribe`, { method: 'POST', body: form })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.detail ? translateDetail(String(data.detail)) : `${t('Erro')} ${res.status}`)
  return String(data?.text ?? '')
}

export const api = {
  interrogateStream,
  transcribe,
  newCase: (libraryId?: string | null, language: 'pt' | 'en' = 'pt') =>
    post<PublicCase>('/api/cases', { library_id: libraryId, language } satisfies NewCaseRequest),
  aiReport: async (caseId: string): Promise<AIReport> => {
    const response = await fetch(`${BASE}/api/cases/${caseId}/ai-report`, { cache: 'no-store' })
    if (!response.ok) throw new ApiError(response.status, 'Report unavailable')
    return response.json() as Promise<AIReport>
  },
  /** true quando o servidor responde (no ar, o servidor grátis pode estar acordando). */
  health: async (): Promise<boolean> => {
    try {
      const r = await fetch(`${BASE}/api/health`, { cache: 'no-store' })
      return r.ok
    } catch {
      return false
    }
  },
  interrogate: (caseId: string, suspectId: string, question: string) =>
    post<InterrogateResponse>(`/api/cases/${caseId}/interrogate`, {
      suspect_id: suspectId,
      question,
    }),
  accuse: (caseId: string, suspectId: string, reasoning: string) =>
    post<AccuseResponse>(`/api/cases/${caseId}/accuse`, {
      suspect_id: suspectId,
      reasoning,
    }),
}
