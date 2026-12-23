import { t } from './i18n'
import { useState, useRef, useCallback, useEffect, useMemo, memo, lazy, Suspense } from 'react'
import {
  api,
  ApiError,
  type AccuseResponse,
  type Emotion,
  type PublicCase,
} from './api'
import type { CutsceneState } from './scene/Scene'

// O 3D (three + modelos) fica num pacote separado: a interface abre antes da cena carregar.
const Scene = memo(lazy(() => import('./scene/Scene').then((m) => ({ default: m.Scene }))))
const EMPTY_SUSPECTS: PublicCase['suspects'] = []
import { IllustratedIntro } from './ui/IllustratedIntro'
import { useLocale, getLocale } from './i18n'
import { IntroScreen } from './ui/IntroScreen'
import { CutsceneOverlay } from './ui/CutsceneOverlay'
import { HUD } from './ui/HUD'
import { SuspectTabs } from './ui/SuspectTabs'
import { ChatSheet, type ChatMessage } from './ui/ChatSheet'
import { AccuseModal } from './ui/AccuseModal'
import { VerdictScreen } from './ui/VerdictScreen'
import { SoundControl } from './ui/SoundControl'
import { setAmbienceVolume, startAmbience } from './audio/ambience'
import { stopAnswer, stopSpeaking } from './audio/voice'
import { SpeechQueue } from './audio/speechQueue'

type GamePhase = 'intro' | 'cutscene' | 'briefing' | 'playing' | 'verdict'

function completionSignal() {
  let resolve: () => void = () => {}
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}

export default function App() {
  const locale = useLocale()
  useEffect(() => { document.documentElement.lang = locale === 'en' ? 'en' : 'pt-BR' }, [locale])
  const [phase, setPhase] = useState<GamePhase>('intro')
  const [caseData, setCaseData] = useState<PublicCase | null>(null)
  const [cutsceneIndex, setCutsceneIndex] = useState<number>(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [chats, setChats] = useState<Record<string, ChatMessage[]>>({})
  const [emotions, setEmotions] = useState<Record<string, Emotion>>({})
  const [questionsLeft, setQuestionsLeft] = useState<number>(0)
  const [speakingId, setSpeakingId] = useState<string | null>(null)
  const [accuseOpen, setAccuseOpen] = useState<boolean>(false)
  const [verdict, setVerdict] = useState<AccuseResponse | null>(null)

  const [loadingCase, setLoadingCase] = useState<boolean>(false)
  const [loadingChat, setLoadingChat] = useState<boolean>(false)
  const [loadingAccuse, setLoadingAccuse] = useState<boolean>(false)
  const [caseClosed, setCaseClosed] = useState(false)

  const [caseError, setCaseError] = useState<string | null>(null)
  const [serverReady, setServerReady] = useState(false)

  // Acorda o servidor assim que o site abre (no ar, o plano grátis dorme após 15 min parado).
  useEffect(() => {
    let alive = true
    const tryWake = async () => {
      for (let i = 0; i < 60 && alive; i++) {
        if (await api.health()) {
          if (alive) setServerReady(true)
          return
        }
        await new Promise((r) => setTimeout(r, 3000))
      }
    }
    void tryWake()
    return () => {
      alive = false
    }
  }, [])
  const [chatError, setChatError] = useState<string | null>(null)
  const [accuseError, setAccuseError] = useState<string | null>(null)

  const lastQuestionRef = useRef<{ suspectId: string; question: string } | null>(
    null,
  )
  const speakingTimerRef = useRef<number | null>(null)
  const requestRef = useRef<AbortController | null>(null)
  const accusePendingRef = useRef(false)
  const speechRef = useRef<SpeechQueue | null>(null) // fala do suspeito em andamento

  useEffect(() => {
    return () => {
      requestRef.current?.abort()
      stopSpeaking()
      stopAnswer()
      speechRef.current?.stop()
      if (speakingTimerRef.current !== null) {
        window.clearTimeout(speakingTimerRef.current)
      }
    }
  }, [])

  const triggerSpeaking = useCallback((suspectId: string, durationMs = 3600) => {
    if (speakingTimerRef.current !== null) {
      window.clearTimeout(speakingTimerRef.current)
    }
    setSpeakingId(suspectId)
    speakingTimerRef.current = window.setTimeout(() => {
      setSpeakingId((prev) => (prev === suspectId ? null : prev))
    }, durationMs)
  }, [])

  const handleOpenCase = useCallback(async (libraryId: string | null = null) => {
    startAmbience('cutscene')
    setLoadingCase(true)
    setCaseError(null)
    setChatError(null)
    setAccuseError(null)
    lastQuestionRef.current = null
    try {
      const data = await api.newCase(libraryId, getLocale())
      const initialChats: Record<string, ChatMessage[]> = {}
      const initialEmotions: Record<string, Emotion> = {}
      for (const s of data.suspects) {
        initialChats[s.id] = []
        initialEmotions[s.id] = 'calmo'
      }
      setCaseData(data)
      setCaseClosed(false)
      setChats(initialChats)
      setEmotions(initialEmotions)
      setQuestionsLeft(data.questions_left)
      setSelectedId(null)
      setVerdict(null)
      setAccuseOpen(false)
      setCutsceneIndex(0)

      if (data.prologue && data.prologue.length > 0) {
        setAmbienceVolume('cutscene')
        setPhase('cutscene')
      } else {
        setAmbienceVolume('game')
        setPhase('briefing')
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t("Não foi possível carregar o caso. Verifique a conexão com o servidor.")
      setCaseError(`${t('Falha ao abrir caso:')} ${msg}`)
    } finally {
      setLoadingCase(false)
    }
  }, [])

  const handleAdvanceCutscene = useCallback(() => {
    setCutsceneIndex((prev) => prev + 1)
  }, [])

  const handleFinishCutscene = useCallback(() => {
    stopSpeaking()
    stopAnswer()
    setAmbienceVolume('game')
    setPhase('briefing')
  }, [])

  const handleReplayIntro = useCallback(() => {
    if (requestRef.current || !caseData || !caseData.prologue || caseData.prologue.length === 0) {
      return
    }
    setAccuseOpen(false)
    setCutsceneIndex(0)
    startAmbience('cutscene')
    setPhase('cutscene')
  }, [caseData])

  const handleStartInterrogation = useCallback(() => {
    if (!caseData) return
    setAmbienceVolume('game')
    setPhase('playing')
    if (caseData.suspects.length > 0) {
      setSelectedId((prev) => prev ?? caseData.suspects[0].id)
    }
  }, [caseData])

  const executeQuestion = useCallback(
    async (suspectId: string, question: string, appendPlayerBubble: boolean) => {
      if (!caseData || caseClosed || requestRef.current || accusePendingRef.current) return
      const controller = new AbortController()
      requestRef.current = controller
      setLoadingChat(true)
      setChatError(null)
      lastQuestionRef.current = { suspectId, question }

      if (appendPlayerBubble) {
        setChats((prev) => ({
          ...prev,
          [suspectId]: [
            ...(prev[suspectId] ?? []),
            { from: 'player', text: question },
          ],
        }))
      }

      // Resposta em tempo real: cada trecho chega com a sua voz e é digitado enquanto é falado.
      speechRef.current?.stop()
      stopAnswer()
      let emotion: Emotion = 'calmo'
      const upsert = (text: string, streaming: boolean) =>
        setChats((prev) => {
          const list = [...(prev[suspectId] ?? [])]
          const last = list[list.length - 1]
          const msg: ChatMessage = { from: 'suspect', text, emotion, streaming }
          if (last && last.from === 'suspect' && last.streaming) list[list.length - 1] = msg
          else list.push(msg)
          return { ...prev, [suspectId]: list }
        })
      let latest = ''
      const playback = completionSignal()
      const queue = new SpeechQueue({
        onText: (t) => {
          if (!t) return
          latest = t
          upsert(t, true)
        },
        onSpeakStart: () => triggerSpeaking(suspectId, 120000),
        onDone: () => {
          if (latest) upsert(latest, false)
          setSpeakingId((prev) => (prev === suspectId ? null : prev))
          playback.resolve()
        },
      })
      speechRef.current = queue
      let timedOut = false
      // Limita tanto a rede quanto uma reprodução de áudio que nunca termina.
      const timeout = window.setTimeout(() => {
        timedOut = true
        controller.abort()
        queue.stop()
      }, 120000)

      try {
        await api.interrogateStream(caseData.case_id, suspectId, question, (ev) => {
          if (ev.type === 'emotion') {
            emotion = ev.emotion
            setEmotions((prev) => ({ ...prev, [suspectId]: ev.emotion }))
          } else if (ev.type === 'piece') {
            queue.push(ev.text, ev.audio_url)
          } else if (ev.type === 'done') {
            setQuestionsLeft(ev.questions_left)
            queue.end()
          }
        }, controller.signal)
        await playback.promise
        if (timedOut) throw new Error(t("a resposta demorou demais; tente novamente"))
      } catch (err) {
        controller.abort()
        queue.stop()
        setSpeakingId((prev) => (prev === suspectId ? null : prev))
        if (err instanceof ApiError && err.status === 409) {
          setCaseClosed(true)
          setAccuseError(err.message)
          setAccuseOpen(true)
        }
        const msg =
          timedOut ? t("a resposta demorou demais; tente novamente") : err instanceof Error
            ? err.message
            : t("O suspeito não pôde responder agora.")
        setChatError(`${t('Não foi possível obter a resposta')} (${msg}).`)
      } finally {
        window.clearTimeout(timeout)
        if (requestRef.current === controller) requestRef.current = null
        setLoadingChat(false)
      }
    },
    [caseData, caseClosed, triggerSpeaking],
  )

  const handleSendQuestion = useCallback(
    (question: string) => {
      if (!selectedId) return
      void executeQuestion(selectedId, question, true)
    },
    [selectedId, executeQuestion],
  )

  const handleRetryLastQuestion = useCallback(() => {
    const last = lastQuestionRef.current
    if (!last) return
    void executeQuestion(last.suspectId, last.question, false)
  }, [executeQuestion])

  const handleSelectSuspect = useCallback((id: string) => {
    setSelectedId(id)
    setChatError(null)
  }, [])

  const handleConfirmAccuse = useCallback(
    async (suspectId: string, reasoning: string) => {
      if (!caseData || caseClosed || accusePendingRef.current) return
      if (requestRef.current) {
        setAccuseError(t("Aguarde o suspeito terminar a resposta antes de acusar."))
        return
      }
      accusePendingRef.current = true
      setLoadingAccuse(true)
      setAccuseError(null)
      try {
        const res = await api.accuse(caseData.case_id, suspectId, reasoning)
        setVerdict(res)
        setAccuseOpen(false)
        setSelectedId(res.culprit_id)
        setPhase('verdict')
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) setCaseClosed(true)
        const msg =
          err instanceof Error
            ? err.message
            : t("Erro ao registrar acusação.")
        setAccuseError(`${t('Não foi possível enviar a acusação')} (${msg}).`)
      } finally {
        accusePendingRef.current = false
        setLoadingAccuse(false)
      }
    },
    [caseData, caseClosed],
  )

  const handleNewCaseFromVerdict = useCallback(() => {
    setVerdict(null)
    setCaseData(null)
    setSelectedId(null)
    setPhase('intro')
  }, [])

  const suspects = caseData?.suspects ?? EMPTY_SUSPECTS
  const selectedSuspect =
    suspects.find((s) => s.id === selectedId) ?? suspects[0] ?? null
  const activeSuspectId =
    phase === 'intro' || phase === 'briefing' || phase === 'cutscene'
      ? null
      : (selectedSuspect?.id ?? null)

  const currentPrologueLine =
    phase === 'cutscene' && caseData?.prologue
      ? (caseData.prologue[cutsceneIndex] ?? caseData.prologue[0] ?? null)
      : null

  const cutsceneState = useMemo<CutsceneState | null>(() => currentPrologueLine
    ? {
        shot: currentPrologueLine.shot,
        suspectId: currentPrologueLine.suspect_id,
        lineIndex: cutsceneIndex,
      }
    : null, [currentPrologueLine, cutsceneIndex])

  return (
    <div className="game-viewport">
      <Suspense fallback={<div className="scene-container" />}>
      <Scene
        suspects={suspects}
        selectedId={activeSuspectId}
        emotions={emotions}
        speakingId={speakingId}
        cutscene={cutsceneState}
        onSelect={handleSelectSuspect}
      />
      </Suspense>

      {phase === 'cutscene' && caseData && <IllustratedIntro libraryId={caseData.library_id} lines={caseData.prologue} index={cutsceneIndex} />}

      {phase === 'cutscene' &&
        caseData &&
        caseData.prologue.length > 0 && (
          <CutsceneOverlay
            caseId={caseData.case_id}
            lines={caseData.prologue}
            lineIndex={cutsceneIndex}
            officerName={caseData.officer_name}
            setting={caseData.setting}
            suspects={suspects}
            onAdvance={handleAdvanceCutscene}
            onFinish={handleFinishCutscene}
            onSkip={handleFinishCutscene}
          />
        )}

      {(phase === 'intro' || phase === 'briefing') && (
        <IntroScreen
          caseData={phase === 'briefing' ? caseData : null}
          loading={loadingCase}
          error={caseError}
          serverReady={serverReady}
          onOpenCase={(id) => void handleOpenCase(id)}
          onStartInterrogation={handleStartInterrogation}
        />
      )}

      {phase === 'playing' && caseData && (
        <div className="playing-ui-layer">
          <div className="top-bars">
            <HUD
              title={caseData.title}
              questionsLeft={questionsLeft}
              maxQuestions={caseData.max_questions}
              onAccuseClick={() => {
                setAccuseError(null)
                setAccuseOpen(true)
              }}
              onReplayIntro={
                caseData.prologue && caseData.prologue.length > 0
                  ? handleReplayIntro
                  : undefined
              }
            />
            <SuspectTabs
              suspects={suspects}
              selectedId={selectedSuspect?.id ?? null}
              emotions={emotions}
              onSelect={handleSelectSuspect}
            />
          </div>

          <ChatSheet
            suspect={selectedSuspect}
            messages={
              selectedSuspect ? (chats[selectedSuspect.id] ?? []) : []
            }
            currentEmotion={
              selectedSuspect
                ? (emotions[selectedSuspect.id] ?? 'calmo')
                : 'calmo'
            }
            questionsLeft={caseClosed ? 0 : questionsLeft}
            loading={loadingChat || loadingAccuse}
            error={chatError}
            onSendQuestion={handleSendQuestion}
            onRetryLastQuestion={handleRetryLastQuestion}
            onTranscribe={(audio, lang) =>
              caseData ? api.transcribe(caseData.case_id, audio, lang) : Promise.reject(new Error(t("Caso não carregado.")))
            }
            onStartVoice={() => speechRef.current?.stop()}
            onOpenAccuse={() => {
              setAccuseError(null)
              setAccuseOpen(true)
            }}
          />
        </div>
      )}

      {accuseOpen && caseData && (
        <AccuseModal
          suspects={suspects}
          initialSuspectId={selectedSuspect?.id ?? null}
          loading={loadingAccuse}
          closed={caseClosed}
          error={accuseError}
          onConfirm={(suspectId, reasoning) =>
            void handleConfirmAccuse(suspectId, reasoning)
          }
          onClose={() => {
            setAccuseOpen(false)
            if (caseClosed) {
              setChatError(null)
              setAccuseError(null)
              lastQuestionRef.current = null
              setCaseData(null)
              setPhase('intro')
            }
          }}
        />
      )}

      {(phase === 'intro' || phase === 'briefing' || phase === 'verdict') && <SoundControl variant="floating" />}

      {phase === 'verdict' && verdict && (
        <VerdictScreen
          caseId={caseData!.case_id}
          verdict={verdict}
          loading={loadingCase}
          error={caseError}
          onNewCase={handleNewCaseFromVerdict}
        />
      )}
    </div>
  )
}
