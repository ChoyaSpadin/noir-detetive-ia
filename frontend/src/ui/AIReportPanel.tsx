import { useState } from 'react'
import { api, type AIReport } from '../api'
import { t } from '../i18n'

// Mounted only by VerdictScreen. The API independently checks session.finished.
export function AIReportPanel({ caseId }: { caseId: string }) {
  const [report, setReport] = useState<AIReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const load = async () => {
    if (report || loading) return
    setLoading(true)
    setError(false)
    try { setReport(await api.aiReport(caseId)) }
    catch { setError(true) }
    finally { setLoading(false) }
  }
  return <details className="ai-report" onToggle={(event) => { if (event.currentTarget.open) void load() }}>
    <summary>{t('Como a IA funcionou')}</summary>
    {loading && <p role="status">{t('Carregando relatório...')}</p>}
    {error && <p role="alert">{t('Não foi possível carregar o relatório.')} <button type="button" className="btn btn-secondary btn-small" onClick={() => void load()}>{t('Tentar de novo')}</button></p>}
    {report && <>
      <p>{t('Guardas de saída acionadas')}: {report.guard_count}</p>
      <h3>{t('Respostas desta sessão')}</h3>
      {report.responses.length === 0 ? <p>{t('Nenhuma resposta nesta sessão.')}</p> : <ul>
        {report.responses.map((r, i) => <li key={i}>{report.suspects.find((s) => s.suspect_id === r.suspect_id)?.name ?? r.suspect_id}: {r.provider} / {r.model ?? '—'} · {Math.round(r.latency_ms)} ms</li>)}
      </ul>}
      {report.suspects.map((s) => <details key={s.suspect_id}>
        <summary>{s.name} — {t('Recorte do prompt')}</summary>
        <pre>{s.prompt}</pre>
      </details>)}
    </>}
    <p><a href="https://github.com/ChoyaSpadin/noir-detetive-ia/blob/main/docs/evals.md" target="_blank" rel="noreferrer">Evals</a> · <a href="https://github.com/ChoyaSpadin/noir-detetive-ia/blob/main/docs/redteam.md" target="_blank" rel="noreferrer">Red team</a></p>
  </details>
}
