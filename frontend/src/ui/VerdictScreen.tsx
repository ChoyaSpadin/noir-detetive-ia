import { t } from '../i18n'
import type { AccuseResponse } from '../api'
import { AIReportPanel } from './AIReportPanel'

interface VerdictScreenProps {
  caseId: string
  verdict: AccuseResponse
  loading: boolean
  error: string | null
  onNewCase: () => void
}

export function VerdictScreen({
  caseId,
  verdict,
  loading,
  error,
  onNewCase,
}: VerdictScreenProps) {
  return (
    <div className="overlay-screen verdict-overlay">
      <div className="glass-card verdict-card">
        <span
          className={`verdict-stamp ${
            verdict.correct ? 'stamp-success' : 'stamp-fail'
          }`}
        >
          {verdict.correct ? t("CASO SOLUCIONADO") : t("DEDUÇÃO EQUIVOCADA")}
        </span>

        <h1
          className={`verdict-headline ${
            verdict.correct ? 'verdict-correct' : 'verdict-wrong'
          }`}
        >
          {verdict.correct
            ? t("Você encontrou o verdadeiro culpado!")
            : t("O verdadeiro culpado escapou na chuva...")}
        </h1>

        <div className="verdict-culprit-box">
          <span className="verdict-label">{t("CULPADO DO CASO")}</span>
          <strong className="verdict-culprit-name">{verdict.culprit_name}</strong>
        </div>

        <div className="verdict-explanation">
          <span className="verdict-label">{t("RELATÓRIO DE CONCLUSÃO")}</span>
          <p>{verdict.explanation}</p>
        </div>
        <AIReportPanel key={caseId} caseId={caseId} />

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={onNewCase}
              disabled={loading}
            >
              {t("Tentar de novo")}
            </button>
          </div>
        )}

        <button
          type="button"
          className="btn btn-primary btn-large"
          onClick={onNewCase}
          disabled={loading}
        >
          {loading ? t("Abrindo novo caso...") : t("Novo caso")}
        </button>
      </div>
    </div>
  )
}
