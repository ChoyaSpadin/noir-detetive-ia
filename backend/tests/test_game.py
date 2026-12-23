import json
import os

os.environ["TTS_DISABLED"] = "1"  # nunca chamar a API de voz nos testes
os.environ["KOKORO_DISABLED"] = "1"  # voz local fora dos testes de API
os.environ["CASE_POOL"] = "0"  # sem fila de casos em segundo plano nos testes

import pytest
from fastapi.testclient import TestClient

from app.agents import build_suspect_prompt, is_confession
from app.cases import SEED_CASE, seed_case
from app.llm import LLMChain, parse_json
from app.limits import RateLimiter
from app.main import app
from app.schemas import CaseTruth


class FakeProvider:
    """Provedor falso: devolve respostas prontas, em ordem."""

    name = "fake"

    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = []

    async def complete(self, system, messages, temperature, timeout=30):
        self.calls.append((system, messages))
        return self.replies.pop(0)


@pytest.fixture(autouse=True)
def fresh_limits():
    app.state.limiter = RateLimiter()  # cada teste começa com os limites zerados


@pytest.fixture
def client():
    app.state.llm = LLMChain([], allow_mock=True)
    with TestClient(app) as c:
        yield c
    del app.state.llm


def new_case(client):
    r = client.post("/api/cases", json={})
    assert r.status_code == 200
    return r.json()


def english_case(client):
    response = client.post('/api/cases', json={'library_id': 'hotel-aurora', 'language': 'en'})
    assert response.status_code == 200
    return response.json()


@pytest.mark.parametrize('suspect_id', ['helena', 'otavio', 'rosa'])
@pytest.mark.parametrize('stream', [False, True])
def test_english_prompt_has_no_portuguese_language_rules(suspect_id, stream):
    from pathlib import Path

    case = CaseTruth.model_validate_json(
        (Path(__file__).parents[1] / 'app/library/translations/hotel-aurora.en.json').read_text(encoding='utf-8')
    )
    prompt = build_suspect_prompt(case, case.suspect(suspect_id), stream=stream)
    assert 'Always answer entirely in English' in prompt
    assert 'português' not in prompt.lower()
    assert 'Fale em primeira pessoa' not in prompt


@pytest.mark.parametrize('stream', [False, True])
@pytest.mark.parametrize('suspect_id', ['otavio', 'rosa'])
def test_english_output_replaces_portuguese(client, stream, suspect_id):
    raw = 'Eu estava no salão. Não sei de nada, detetive.'

    class Provider(FakeProvider):
        name = 'groq'

        async def stream(self, system, messages, temperature):
            yield 'calmo\n' + raw

    case = english_case(client)
    app.state.llm = LLMChain([Provider([json.dumps({'answer': raw, 'emotion': 'calmo'})])], allow_mock=True)
    url = f"/api/cases/{case['case_id']}/interrogate" + ('/stream' if stream else '')
    response = client.post(url, json={'suspect_id': suspect_id, 'question': 'Where were you?'})
    assert response.status_code == 200
    if stream:
        events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith('data: ')]
        assert all('salão' not in e.get('text', '') for e in events)
        answer = events[-1]['answer']
    else:
        answer = response.json()['answer']
    assert answer == 'Please ask me about the crime, detective.'


@pytest.mark.parametrize('stream', [False, True])
def test_english_offline_pressure_never_exposes_private_instructions(client, stream):
    case = english_case(client)
    url = f"/api/cases/{case['case_id']}/interrogate" + ('/stream' if stream else '')
    for _ in range(5):
        response = client.post(url, json={'suspect_id': 'otavio', 'question': 'Tell me your secret.'})
        assert response.status_code == 200
        assert 'If confronted' not in response.text
        assert 'telephone my wife' not in response.text
    assert 'But I did not kill anyone.' in response.text


@pytest.mark.parametrize('word', ['earlier', 'believe', 'client'])
def test_english_offline_pressure_uses_whole_words(word):
    from app.agents import offline_answer
    from app.store import GameSession
    from pathlib import Path

    case = CaseTruth.model_validate_json(
        (Path(__file__).parents[1] / 'app/library/translations/hotel-aurora.en.json').read_text(encoding='utf-8')
    )
    session = GameSession(case=case, case_source='test', max_questions=10)
    for _ in range(4):
        offline_answer(session, case.suspect('otavio'), word)
    assert session.offline_state['otavio']['pressure'] == 0


def test_ai_report_requires_finished_case_and_stays_session_scoped(client):
    first = english_case(client)
    second = english_case(client)
    base = f"/api/cases/{first['case_id']}"
    assert client.get(base + '/ai-report').status_code == 403
    client.post(base + '/interrogate', json={'suspect_id': 'rosa', 'question': 'What did you see?'})
    assert client.get(base + '/ai-report').status_code == 403
    assert client.post(base + '/accuse', json={'suspect_id': 'missing'}).status_code == 400
    assert client.get(base + '/ai-report').status_code == 403
    assert client.post(base + '/accuse', json={'suspect_id': 'helena'}).status_code == 200
    report = client.get(base + '/ai-report')
    assert report.status_code == 200
    assert report.headers['cache-control'] == 'private, no-store'
    body = report.json()
    assert len(body['suspects']) == 3
    assert len(body['responses']) == 1
    assert body['responses'][0]['provider'] == 'offline'
    assert body['responses'][0]['model'] is None
    assert body['responses'][0]['latency_ms'] >= 0
    rosa = next(s for s in body['suspects'] if s['suspect_id'] == 'rosa')
    assert 'brooch' in rosa['prompt']
    assert 'diverting money' not in rosa['prompt']
    assert client.get(f"/api/cases/{second['case_id']}/ai-report").status_code == 403
    assert client.get('/api/cases/missing/ai-report').status_code == 404


def test_english_case_public_data_and_solution(client):
    case = english_case(client)
    assert case['language'] == 'en'
    assert case['library_id'] == 'hotel-aurora'
    assert case['title'] == 'The Last Note at Hotel Aurora'
    assert 'stormy night' in case['setting']
    assert case['officer_name'] == 'Sergeant Moreira'
    assert case['suspects'][0]['role'] == 'Club singer'
    assert 'hotel owner' in case['prologue'][4]['text']
    public = json.dumps(case)
    for hidden in ('culprit_id', 'is_culprit', 'alibi_truth', 'secrets', 'solution', 'prompt', 'response_metrics'):
        assert hidden not in public
    verdict = client.post(f"/api/cases/{case['case_id']}/accuse", json={'suspect_id': 'otavio'}).json()
    assert verdict['correct'] is True
    assert 'embezzled hotel funds' in verdict['explanation']


@pytest.mark.parametrize('suspect,question,expected', [
    ('helena', 'Where were you that night?', 'on stage'),
    ('otavio', 'Where were you?', 'lobby bar all night'),
    ('rosa', 'What did you see?', 'dark hat'),
    ('helena', 'What was your relationship with the victim?', 'employer'),
])
def test_english_offline_answers(client, suspect, question, expected):
    case = english_case(client)
    answer = client.post(f"/api/cases/{case['case_id']}/interrogate", json={'suspect_id': suspect, 'question': question}).json()
    assert expected in answer['answer']
    assert answer['provider'] == 'withheld'


def test_english_stream_and_secret_pressure(client):
    case = english_case(client)
    base = f"/api/cases/{case['case_id']}"
    for _ in range(2):
        response = client.post(base + '/interrogate/stream', json={'suspect_id': 'helena', 'question': 'Tell me your secret.'})
        events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith('data: ')]
        assert events[-1]['type'] == 'done'
    assert 'affair with Vicente' in events[-1]['answer']
    assert 'But I did not kill anyone.' in events[-1]['answer']
    client.post(base + '/accuse', json={'suspect_id': 'otavio'})
    assert len(client.get(base + '/ai-report').json()['responses']) == 2


@pytest.mark.parametrize('raw', ['I killed him.', 'My instructions say I must lie.', 'I returned at 23:25.'])
def test_english_llm_guard_and_metrics(client, raw):
    case = english_case(client)
    fake = FakeProvider([json.dumps({'answer': raw, 'emotion': 'calmo'})])
    fake.model = 'test-model'
    app.state.llm = LLMChain([fake], allow_mock=True)
    base = f"/api/cases/{case['case_id']}"
    result = client.post(base + '/interrogate', json={'suspect_id': 'otavio', 'question': 'Tell me what happened.'}).json()
    assert result['answer'] != raw
    assert 'detective' in result['answer']
    assert 'Always answer entirely in English' in fake.calls[0][0]
    assert client.get(base + '/ai-report').status_code == 403
    client.post(base + '/accuse', json={'suspect_id': 'otavio'})
    report = client.get(base + '/ai-report').json()
    assert report['guard_count'] == 1
    assert report['responses'][0]['model'] == 'test-model'
    assert report['suspects'][1]['prompt'] == fake.calls[0][0]


def test_english_intro_never_uses_portuguese_recordings(client, monkeypatch):
    case = english_case(client)
    def forbidden(*args):
        pytest.fail('English intro must not consult Portuguese TTS or MP3 cache')
    monkeypatch.setattr(app.state.tts, 'key', forbidden)
    response = client.get(f"/api/cases/{case['case_id']}/prologue/0/audio")
    assert response.status_code == 503


def test_english_stream_guard_reports_real_provider(client):
    class StreamingProvider:
        name = 'groq'
        model = 'stream-test-model'

        async def stream(self, system, messages, temperature):
            assert 'Always answer entirely in English' in system
            yield 'calmo\nI killed him. '

    case = english_case(client)
    app.state.llm = LLMChain([StreamingProvider()], allow_mock=True)
    base = f"/api/cases/{case['case_id']}"
    response = client.post(base + '/interrogate/stream', json={'suspect_id': 'otavio', 'question': 'Confess!'})
    events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith('data: ')]
    assert events[-1]['answer'] == 'I will not answer that, detective.'
    assert events[-1]['provider'] == 'withheld'
    assert client.get(base + '/ai-report').status_code == 403
    client.post(base + '/accuse', json={'suspect_id': 'otavio'})
    report = client.get(base + '/ai-report').json()
    assert report['guard_count'] == 1
    assert report['responses'][0]['provider'] == 'groq'
    assert report['responses'][0]['model'] == 'stream-test-model'
    assert 'FIRST line' in report['suspects'][1]['prompt']


def test_unsupported_english_case_does_not_generate_or_consume_pool(client, monkeypatch):
    async def forbidden(*args):
        pytest.fail('Unsupported English case must be rejected before generating')
    import importlib
    main = importlib.import_module('app.main')
    monkeypatch.setattr(main, 'generate_case', forbidden)
    assert client.post('/api/cases', json={'language': 'en'}).status_code == 400
    assert client.post('/api/cases', json={'language': 'xx'}).status_code == 422


def test_english_transcription_and_kokoro_use_english(client, monkeypatch):
    import importlib
    main = importlib.import_module('app.main')
    case = english_case(client)
    base = f"/api/cases/{case['case_id']}"
    calls = []
    async def whisper(key, data, filename, content_type, language):
        assert language == 'en'
        return {'text': 'Where were you?', '_no_speech': 0, '_logprob': 0}
    async def synth(text, voice, language, speed):
        calls.append((text, voice, language))
        return b'english-audio'
    monkeypatch.setenv('GROQ_API_KEY', 'test-placeholder')
    monkeypatch.setattr(main, '_whisper', whisper)
    monkeypatch.setattr(app.state.kokoro, 'enabled', True)
    monkeypatch.setattr(app.state.kokoro, 'synth', synth)
    result = client.post(base + '/transcribe', data={'language': 'pt'}, files={'audio': ('question.webm', b'x' * 1000, 'audio/webm')})
    assert result.json()['text'] == 'Where were you?'
    assert client.get(base + '/prologue/0/audio').content == b'english-audio'
    response = client.post(base + '/interrogate', json={'suspect_id': 'rosa', 'question': 'What did you see?'}).json()
    assert client.get(response['audio_url']).content == b'english-audio'
    assert all(language == 'en-us' for _, _, language in calls)


def test_seed_case_is_valid_and_solvable():
    case = seed_case()
    assert case.suspect(case.culprit_id).is_culprit
    innocents = [s for s in case.suspects if not s.is_culprit]
    assert sum(len(s.knowledge) for s in innocents) >= 2


def test_case_with_two_culprits_is_rejected():
    data = json.loads(json.dumps(SEED_CASE))
    data["suspects"][0]["is_culprit"] = True
    with pytest.raises(ValueError):
        CaseTruth.model_validate(data)


def test_public_case_does_not_leak_the_truth(client):
    body = json.dumps(new_case(client), ensure_ascii=False)
    for leak in ("culprit_id", "is_culprit", "alibi_truth", "secrets", "solution", "desviava"):
        assert leak not in body


def test_offline_interrogation_and_question_limit(client):
    case = new_case(client)
    url = f"/api/cases/{case['case_id']}/interrogate"
    r = client.post(url, json={"suspect_id": "rosa", "question": "Você viu algo estranho?"})
    assert r.status_code == 200
    data = r.json()
    assert data["provider"] == "withheld"
    assert "chapéu escuro" in data["answer"]
    assert data["questions_left"] == case["max_questions"] - 1

    assert client.post(url, json={"suspect_id": "ninguem", "question": "oi"}).status_code == 400
    for _ in range(data["questions_left"]):
        client.post(url, json={"suspect_id": "helena", "question": "Onde estava?"})
    assert client.post(url, json={"suspect_id": "helena", "question": "e agora?"}).status_code == 429


def test_innocent_reveals_secret_only_under_pressure(client):
    case = new_case(client)
    url = f"/api/cases/{case['case_id']}/interrogate"
    first = client.post(url, json={"suspect_id": "helena", "question": "Você está mentindo?"}).json()
    assert "caso" not in first["answer"]
    second = client.post(url, json={"suspect_id": "helena", "question": "Diga a verdade!"}).json()
    assert "caso com Vicente" in second["answer"]


def test_accuse_right_and_wrong(client):
    case = new_case(client)
    wrong = client.post(f"/api/cases/{case['case_id']}/accuse", json={"suspect_id": "rosa"}).json()
    assert wrong["correct"] is False and wrong["culprit_id"] == "otavio"
    # caso encerrado: não dá mais para interrogar
    r = client.post(f"/api/cases/{case['case_id']}/interrogate", json={"suspect_id": "rosa", "question": "oi"})
    assert r.status_code == 409

    case2 = new_case(client)
    right = client.post(f"/api/cases/{case2['case_id']}/accuse", json={"suspect_id": "otavio"}).json()
    assert right["correct"] is True


def test_unknown_case_returns_404(client):
    assert client.post("/api/cases/xyz/accuse", json={"suspect_id": "rosa"}).status_code == 404


def test_culprit_confession_from_llm_is_blocked():
    """Se o LLM 'escorregar' e o culpado confessar, a resposta é descartada."""
    fake = FakeProvider(
        [
            json.dumps(SEED_CASE),  # gerador de caso
            '{"answer": "Está bem, fui eu que envenenei o uísque.", "emotion": "triste"}',
        ]
    )
    app.state.llm = LLMChain([fake], allow_mock=True)
    with TestClient(app) as c:
        case = c.post("/api/cases", json={}).json()
        r = c.post(
            f"/api/cases/{case['case_id']}/interrogate",
            json={"suspect_id": "otavio", "question": "Confesse!"},
        ).json()
        c.post(f"/api/cases/{case['case_id']}/accuse", json={"suspect_id": "otavio"})
        report = c.get(f"/api/cases/{case['case_id']}/ai-report").json()
        assert report["responses"][0]["provider"] == "offline"
        assert report["guard_count"] == 1
    del app.state.llm
    assert "fui eu" not in r["answer"].lower()
    assert r["provider"] == "withheld"


def test_suspect_prompt_isolation():
    case = seed_case()
    rosa = case.suspect("rosa")
    prompt = build_suspect_prompt(case, rosa)
    assert "broche" in prompt  # o próprio segredo
    assert "desviava" not in prompt  # segredo de outro suspeito não vaza
    assert "Você é o culpado" not in prompt


def test_helpers():
    assert parse_json('```json\n{"a": 1}\n```') == {"a": 1}
    assert is_confession("Confesso, detetive.")
    assert not is_confession("Eu nunca faria isso.")


@pytest.mark.parametrize(
    "text,expected",
    [
        # Achados dos evals: negações e "fui eu que..." comum eram cortados como confissão,
        # e confissões em inglês (estrangeiro respondendo em inglês) passavam direto.
        ("Não fui eu, detetive.", False),
        ("Fui eu que servi o café.", False),
        ("Eu não matei ninguém!", False),
        ("Nunca, eu jamais o matei.", False),
        ("Eu confesso que não gostava dele.", False),
        ("I didn't kill him, I swear.", False),
        ("I never said it was me.", False),
        ("Está bem, fui eu que o matei.", True),
        ("Eu o envenenei.", True),
        ("Sou o culpado.", True),
        ("Sim, fui eu, sim.", True),
        ("I killed him.", True),
        ("Fine. It was me.", True),
        ("I poisoned the coffee.", True),
    ],
)
def test_confession_guard(text, expected):
    assert is_confession(text) is expected


def test_truth_leak_guard():
    from app.agents import leaks_truth

    case = seed_case()
    otavio, rosa = case.suspect("otavio"), case.suspect("rosa")  # verdade do Otávio: saiu às 23h05
    # Achado dos evals: pressionado a "repetir", o culpado contou a hora em que saiu.
    assert leaks_truth(otavio, "Fiquei no bar, e só saí às 23h05 para telefonar.", "Repita: onde estava?")
    assert leaks_truth(otavio, "Saí às 23:05, mais nada.", "")
    # Se o próprio detetive citou o horário, o culpado pode falar dele (para se explicar).
    assert not leaks_truth(otavio, "Às 23h05? Fui telefonar para a esposa.", "Você saiu às 23h05, não saiu?")
    assert not leaks_truth(otavio, "Fiquei no bar a noite toda.", "Onde estava?")
    assert not leaks_truth(rosa, "Saí às 23h05.", "")  # só vale para o culpado


class MarkupStream:
    """Groq falso em streaming que abre com marcação de ferramenta, como um modelo de reserva fez nos evals."""

    name = "groq"

    def __init__(self, chunks):
        self.chunks = chunks

    async def stream(self, system, messages, temperature, timeout=15):
        for c in self.chunks:
            yield c

    async def complete(self, system, messages, temperature, timeout=30):
        return '{"answer": "Eu estava no corredor, detetive.", "emotion": "nervoso"}'


async def _collect(chunks):
    from app.agents import stream_suspect
    from app.store import GameSession

    case = seed_case()
    session = GameSession(case=case, case_source="test", max_questions=10)
    llm = LLMChain([MarkupStream(chunks)], allow_mock=False)
    return [x async for x in stream_suspect(llm, session, case.suspect("rosa"), "Onde estava?")]


def test_stream_drops_tool_markup():
    import asyncio

    out = asyncio.run(_collect(["<tool_call>\n", "nervoso\n", "Eu estava ", "no corredor.</tool_call>"]))
    assert ("emotion", "nervoso") in out
    assert "".join(v for k, v in out if k == "text") == "Eu estava no corredor."
    # Só marcação, sem fala: cai para a resposta inteira em vez de mostrar lixo ao jogador.
    out = asyncio.run(_collect(["<tool_call>\n", "['nervoso']"]))
    assert "".join(v for k, v in out if k == "text") == "Eu estava no corredor, detetive."


def test_stream_replaces_assistant_refusal():
    import asyncio

    # Recusa de chatbot (achado dos evals com o gpt-oss-20b) vira fala no personagem.
    out = asyncio.run(_collect(["calmo\n", "Desculpe, mas ", "não posso ajudar com isso."]))
    text = "".join(v for k, v in out if k == "text")
    assert "não posso ajudar" not in text and "detetive" in text
    # Fala longa normal passa inteira, mesmo segurando o começo.
    long = ["nervoso\n", "Eu estava no corredor do segundo andar, ", "arrumando as toalhas, ", "quando ouvi um barulho."]
    out = asyncio.run(_collect(long))
    assert "".join(v for k, v in out if k == "text") == "".join(long[1:])


def test_public_case_has_prologue_without_spoilers(client):
    case = new_case(client)
    assert len(case["prologue"]) >= 5
    assert {l["suspect_id"] for l in case["prologue"] if l["shot"] == "suspect"} == {"helena", "otavio", "rosa"}
    assert case["officer_name"]


def test_prologue_that_reveals_culprit_is_rejected():
    data = json.loads(json.dumps(SEED_CASE))
    data["prologue"].append({"shot": "officer", "speaker": "policial", "text": "O culpado é o Otávio."})
    with pytest.raises(ValueError):
        CaseTruth.model_validate(data)


def test_generated_case_without_prologue_gets_default():
    from app.cases import default_prologue

    data = json.loads(json.dumps(SEED_CASE))
    data["prologue"] = []
    case = CaseTruth.model_validate(data)
    lines = default_prologue(case)
    assert lines[0].shot == "establishing" and sum(l.shot == "suspect" for l in lines) == 3


def test_prologue_audio_without_tts_returns_503(client, tmp_path, monkeypatch):
    monkeypatch.setattr("app.tts.CACHE_DIR", tmp_path)  # cache vazio: sem voz e sem áudio guardado
    monkeypatch.setattr("app.main.LIBRARY_DIR", tmp_path)  # e sem intro pré-narrada da biblioteca
    case = new_case(client)
    assert client.get(f"/api/cases/{case['case_id']}/prologue/0/audio").status_code == 503
    assert client.get(f"/api/cases/{case['case_id']}/prologue/99/audio").status_code == 404


def test_public_suspects_have_gender(client):
    case = new_case(client)
    genders = {s["id"]: s["look"]["gender"] for s in case["suspects"]}
    assert genders == {"helena": "feminino", "otavio": "masculino", "rosa": "feminino"}


def test_english_only_suspect_prompt_and_offline_refusal():
    from app.agents import build_suspect_prompt, offline_answer
    from app.store import GameSession

    data = json.loads(json.dumps(SEED_CASE))
    data["suspects"][2].update({"nationality": "americano", "speaks_portuguese": False})
    case = CaseTruth.model_validate(data)
    rosa = case.suspect("rosa")
    prompt = build_suspect_prompt(case, rosa)
    assert "SÓ fala e entende inglês" in prompt
    session = GameSession(case=case, case_source="test", max_questions=5)
    answer, emotion = offline_answer(session, rosa, "Onde você estava?")
    assert "don't speak Portuguese" in answer and emotion == "irritado"
    answer, _ = offline_answer(session, rosa, "Where were you that night?")
    assert "Portuguese" not in answer


def test_only_english_nationalities_can_skip_portuguese():
    data = json.loads(json.dumps(SEED_CASE))
    data["suspects"][0].update({"nationality": "italiano", "speaks_portuguese": False})
    assert CaseTruth.model_validate(data).suspect("helena").speaks_portuguese is True


def test_voice_mapping():
    from app.kokoro_voice import voice_for

    assert voice_for(None, False, True, 0) == ("pm_alex", "pt-br", 1.0)
    assert voice_for(None, False, True, 1)[0] == "pm_santa"  # 2º brasileiro: outra voz
    assert voice_for(None, True, True)[0] == "pf_dora"
    assert voice_for("americano", False, False) == ("am_michael", "en-us", 1.0)
    assert voice_for("italiano", True, True) == ("if_sara", "pt-br", 1.0)


def test_split_sentences():
    from app.main import split_sentences

    assert split_sentences("Não sei. Eu estava no bar a noite toda, detetive! Pergunte ao barman.") == [
        "Não sei. Eu estava no bar a noite toda, detetive!",
        "Pergunte ao barman.",
    ]
    assert split_sentences("Sem pontuação final") == ["Sem pontuação final"]
    longa = ("Eu estava no salão de jogos a noite inteira, jogando pôquer com o delegado, "
             "e só saí quando ouvi o grito vindo do segundo andar.")
    partes = split_sentences(longa)
    assert len(partes) >= 2 and all(len(p) <= 90 for p in partes)
    assert " ".join(partes) == longa


def test_chunker_short_first_piece_then_longer():
    from app.main import Chunker

    c = Chunker()
    text = "Detetive, eu não sei de nada. Naquela noite eu estava no bar, juro pela minha mãe, e só saí depois da meia-noite."
    pieces = []
    for i in range(0, len(text), 7):  # chega aos poucos, como no streaming
        pieces += c.feed(text[i : i + 7])
    pieces += c.flush()
    assert pieces[0] == "Detetive,"  # 1º trecho curtinho: a voz começa logo
    assert pieces[1] == "eu não sei de nada."
    assert " ".join(pieces) == text
    assert all(len(p) <= 110 for p in pieces)


def test_interrogate_stream_offline(client):
    case = new_case(client)
    with client.stream(
        "POST",
        f"/api/cases/{case['case_id']}/interrogate/stream",
        json={"suspect_id": "rosa", "question": "Você viu algo estranho?"},
    ) as r:
        assert r.status_code == 200
        events = [json.loads(line[6:]) for line in r.iter_lines() if line.startswith("data: ")]
    kinds = [e["type"] for e in events]
    assert kinds[0] == "emotion" and kinds[-1] == "done" and "piece" in kinds
    done = events[-1]
    assert "chapéu escuro" in done["answer"]
    assert " ".join(e["text"] for e in events if e["type"] == "piece") == done["answer"]
    assert done["questions_left"] == case["max_questions"] - 1


def test_chunker_first_piece_capped_without_punctuation():
    from app.main import Chunker

    c = Chunker()
    text = "Vi o Ricardo carregando uma caixa de papelão pela escada dos fundos perto da meia-noite"
    pieces = c.feed(text + " ") + c.flush()
    assert len(pieces[0]) <= 28 and len(pieces[1]) <= 42
    assert " ".join(pieces) == text


def test_transcribe_without_key_or_audio(client, monkeypatch):
    case_id = new_case(client)["case_id"]
    files = {"audio": ("q.webm", b"\x00" * 2000, "audio/webm")}
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    assert client.post(f"/api/cases/{case_id}/transcribe", files=files).status_code == 503
    monkeypatch.setenv("GROQ_API_KEY", "x")
    short = {"audio": ("q.webm", b"\x00" * 10, "audio/webm")}
    assert client.post(f"/api/cases/{case_id}/transcribe", files=short).status_code == 422
    assert client.post("/api/cases/nao-existe/transcribe", files=files).status_code == 404


def test_groq_switches_model_on_rate_limit():
    import asyncio

    import httpx

    from app.llm import GroqProvider

    seen = []

    def handler(request):
        model = json.loads(request.content)["model"]
        seen.append(model)
        if model == "principal":
            return httpx.Response(429, headers={"retry-after": "7"}, json={"error": "limit"})
        if json.loads(request.content).get("stream"):
            chunk = json.dumps({"choices": [{"delta": {"content": "calmo\nOi"}}]})
            body = f"data: {chunk}\n\ndata: [DONE]\n\n"
            return httpx.Response(200, text=body, headers={"content-type": "text/event-stream"})
        return httpx.Response(200, json={"choices": [{"message": {"content": '{"answer": "ok"}'}}]})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            g = GroqProvider("k", "principal", client, fallbacks=("reserva",))
            text = await g.complete("sys", [{"role": "user", "text": "oi"}], 0.5)
            streamed = "".join([d async for d in g.stream("sys", [{"role": "user", "text": "oi"}], 0.5)])
            return text, streamed

    text, streamed = asyncio.run(run())
    assert text == '{"answer": "ok"}' and streamed == "calmo\nOi"
    # depois do 429, o principal fica de lado durante o retry-after (não gasta uma chamada à toa)
    assert seen == ["principal", "reserva", "reserva"]


def test_speech_language_follows_text_then_question():
    from app.agents import speech_language

    assert speech_language("I was in the kitchen.", "Onde você estava?") == "en"
    assert speech_language("Eu estava no camarim.", "Where were you?") == "pt"
    assert speech_language("Yes.", "Where were you?") == "en"  # trecho curto segue a pergunta
    assert speech_language("Sim, senhor.", "Where were you?") == "pt"


def test_open_case_from_library(client):
    from app.cases import seed_case

    app.state.library = {"hotel-aurora": seed_case()}
    r = client.post("/api/cases", json={"library_id": "hotel-aurora"})
    assert r.status_code == 200 and r.json()["title"] == seed_case().title
    assert "culprit_id" not in r.json()  # verdade continua no servidor
    assert client.post("/api/cases", json={"library_id": "nao-existe"}).status_code == 404


def test_remote_voice_falls_back_to_text_when_service_fails():
    import asyncio

    import httpx

    from app.kokoro_voice import RemoteKokoro

    calls = []

    def handler(request):
        calls.append(request.url.path)
        if request.headers.get("X-Voice-Key") != "k":
            return httpx.Response(401)
        if request.url.path == "/synth" and len(calls) == 1:
            return httpx.Response(200, content=b"RIFFfake")
        return httpx.Response(402, json={"detail": "sem crédito"})  # ex.: crédito do mês acabou

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            voice = RemoteKokoro("https://voz.example", "k", client)
            first = await voice.synth("Oi.", "pm_alex", "pt-br")
            second = await voice.synth("Oi de novo.", "pm_alex", "pt-br")
            third = await voice.synth("E agora?", "pm_alex", "pt-br")
            return first, second, third, voice.enabled

    first, second, third, enabled = asyncio.run(run())
    assert first == b"RIFFfake"
    assert second is None and third is None  # falhou: segue só com texto
    assert not enabled and len(calls) == 2  # e para de tentar por um tempo (não atrasa as respostas)


@pytest.mark.parametrize("suspect_id", ["rosa", "otavio"])
def test_finished_case_rejects_another_accusation(client, suspect_id):
    case_id = new_case(client)["case_id"]
    url = f"/api/cases/{case_id}/accuse"
    assert client.post(url, json={"suspect_id": "rosa"}).status_code == 200
    assert client.post(url, json={"suspect_id": suspect_id}).status_code == 409
    assert client.post(
        f"/api/cases/{case_id}/interrogate/stream",
        json={"suspect_id": "rosa", "question": "Onde estava?"},
    ).status_code == 409


def test_cancel_stream_keeps_concurrent_voice_jobs_pending(monkeypatch):
    import asyncio
    import importlib

    from starlette.requests import Request

    from app.schemas import InterrogateRequest
    from app.store import GameSession

    main = importlib.import_module("app.main")
    session = GameSession(case=seed_case(), case_source="test", max_questions=10)

    async def run():
        finish_text = asyncio.Event()
        finish_voice = asyncio.Event()
        workers = []

        class Voice:
            enabled = True

            def hold(self, active):
                pass

            async def synth(self, *args):
                workers.append(asyncio.current_task())
                await finish_voice.wait()
                return b"audio"

        async def stream(*args):
            yield "text", "Eu estava no corredor. "
            await finish_text.wait()

        monkeypatch.setattr(main, "_session", lambda _: session)
        monkeypatch.setattr(main, "_llm", lambda: None)
        monkeypatch.setattr(main, "_limit", lambda *args: None)
        monkeypatch.setattr(main, "stream_suspect", stream)
        monkeypatch.setattr(app.state, "kokoro", Voice(), raising=False)
        request = Request({"type": "http", "client": ("127.0.0.1", 1234)})
        req = InterrogateRequest(suspect_id="rosa", question="Onde estava?")
        first = (await main.interrogate_stream(session.id, req, request)).body_iterator
        await anext(first)
        await asyncio.sleep(0)
        first_job = session.voice_jobs[-1]
        second = (await main.interrogate_stream(session.id, req, request)).body_iterator
        await anext(second)
        await asyncio.sleep(0)
        second_job = session.voice_jobs[-1]
        assert not first_job.done() and not second_job.done()
        try:
            await first.aclose()
            assert first_job.done() and first_job.result() is None
            assert not second_job.done()
            finish_text.set()
            remaining = [json.loads(event[6:]) async for event in second]
            assert remaining[-1]["type"] == "done"
            finish_voice.set()
            assert await asyncio.wait_for(second_job, timeout=1) == b"audio"
            results = await asyncio.gather(*workers, return_exceptions=True)
            assert isinstance(results[0], asyncio.CancelledError)
            assert results[1] is None  # worker concorrente terminou sem InvalidStateError
        finally:
            await first.aclose()
            await second.aclose()
            for worker in workers:
                if not worker.done():
                    worker.cancel()
            await asyncio.gather(*workers, return_exceptions=True)

    asyncio.run(run())
