# CONTEXT — Noir: Detetive IA
Jogo noir de portfólio, mobile-first: interrogar três suspeitos e acusar. Verdade privada no servidor.

## Stack e execução
- Frontend: Vite 8, React 19, TypeScript, three, R3F/drei/postprocessing; CSS puro, sem biblioteca de i18n.
- Backend: Python 3.12, FastAPI/Pydantic 2/httpx; Gemini → Groq → offline. Suspeitos preferem Groq.
- Rodar: `npm --prefix frontend run dev`; `python -m uvicorn app.main:app --app-dir backend --port 8000`.
- Render: site noir-detetive-ia.onrender.com + API noir-detetive-ia-api.onrender.com; voz em deploy/modal_voice.py.
- Credenciais fora do git; não tocar em .env. Sessões em memória: TTL 6h, máximo 500; reiniciar perde as sessões.

## Mapa
- backend/app/schemas.py ↔ frontend/src/api.ts: contrato público tipado; CaseTruth/SuspectPrivate só no servidor.
- backend/app/cases.py: seed e geração validada; library/cases/: quatro casos PT; library/audio/: MP3 PT.
- backend/app/library/translations/hotel-aurora.en.json: caso completo EN privado; frontend/src/data/hotelAurora.en.json: apenas prévia pública.
- backend/app/agents.py: prompt isolado por suspeito, offline PT/EN, guard_answer (eco, confissão, verdade), stream e idioma da fala.
- backend/app/llm.py: provedores e reservas por cota; Gemini gemini-3.8-flash, Groq gpt-oss-120b/qwen3.8-27b/gpt-oss-20b.
- backend/app/main.py: rotas, SSE, Chunker, voz, transcrição Whisper, CasePool; limits.py: limites por IP/hora e globais/dia.
- backend/app/store.py: sessão, histórico, futures de voz e diagnóstico privado (prompt_slices, response_metrics, guard_count).
- backend/app/kokoro_voice.py: Kokoro local ou RemoteKokoro/Modal; tts.py + audio_split.py: intro PT Gemini, cache e corte Whisper/pausas.
- frontend/src/App.tsx: fases intro/cutscene/briefing/playing/verdict, chat e bloqueio de envio até concluir stream/reprodução.
- frontend/src/i18n.ts: dicionário tipado, locale do navegador, localStorage noir-language, mensagens da API; seletor PT/EN em ui/IntroScreen.tsx.
- frontend/src/ui/CaseArchive.tsx: biblioteca instantânea, prévia EN do hotel; demais casos e inédito marcados Portuguese only em EN.
- frontend/src/ui/IllustratedIntro.tsx: /intro/<library_id>/<shot>.webp, cover, preload da próxima, fallback generic; officer sempre generic.
- frontend/src/ui/CutsceneOverlay.tsx + audio/: legendas, pular/rever, voz e chuva; SoundControl sempre acessível (volume/mudo persistentes).
- frontend/src/scene/Scene.tsx: só sala/suspeitos 3D; frameloop never sob imagens. Street/CrimeOffice/Silhouette/Officer removidos.
- frontend/src/scene/{Room.tsx,roomTextures.ts,CameraRig.tsx,Suspect.tsx}: visual/luzes/enquadramento; Character.tsx + outfits.ts: Quaternius CC0, rig/roupas/animação.
- frontend/src/ui/{HUD,ChatSheet,MicButton,AccuseModal,VerdictScreen,AIReportPanel}.tsx: jogo, microfone e diagnóstico pós-acusação.
- backend/tests/: jogo/inglês/gating, áudio, evals e limites; scripts/{evals,redteam}.py → docs/{evals,redteam}.md; CI pytest/lint/build.

## Contratos
- POST /api/cases {library_id?: string|null, language?: pt|en} → PublicCase (inclui language, library_id, prologue e suspeitos públicos). EN só hotel-aurora; outros retornam 400 antes de gerar.
- POST /api/cases/{id}/interrogate {suspect_id, question≤300} → answer/emotion/questions_left/provider/audio_url/audio_urls; stream: SSE emotion → piece{text,audio_url} → done{answer,emotion,questions_left,provider}. Provider público = withheld; valor real só no relatório.
- POST /api/cases/{id}/accuse {suspect_id, reasoning≤1000} → correct/culprit_id/culprit_name/explanation; encerra uma vez (409 na repetição).
- GET /api/cases/{id}/ai-report → 403 antes de acusar; depois AIReport {suspects:[{suspect_id,name,prompt}], responses:[{suspect_id,provider,model|null,latency_ms}], guard_count}; private/no-store.
- GET /api/cases/{id}/prologue/{n}/audio: PT cache/MP3/Gemini; EN Kokoro en-us, sem consultar MP3 PT, com reserva do navegador no frontend.
- POST /api/cases/{id}/transcribe: multipart audio/language; sessão EN força Whisper en; GET /voice/{n}: WAV dos trechos; GET /api/health.

## Estado — 23/12/2026
- Preservadas as alterações locais anteriores de desempenho/visual e bugs de concorrência; publicado em 24/12 (commit 9aecc45). Falta: testar em celular físico, medir FPS, 5 ilustrações, regravar GIF do README.
- Intro ilustrada com movimento/chuva CSS e reduced-motion; suspect permanece 3D; README credita Gemini/Antigravity.
- Interface PT/EN e Hotel Aurora EN (conteúdo, LLM/offline, guardas, Kokoro, transcrição e veredito); relatório recolhível só após acusar, com links GitHub para evals/redteam.
- Validação: 84 testes pytest passaram; lint e build passam com avisos; locale/persistência/mensagens conferidos em Node. Windows: usar npm.cmd; pytest temporários/cache em pasta gravável via PYTEST_ADDOPTS.
- Fora do escopo: tradução dos demais casos/inédito, teste em celular físico e validação com provedores/vozes reais; roupas com volume e avaliação da justificativa seguem pendentes.
