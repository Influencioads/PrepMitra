"""NEET syllabus-based tests: students only get questions from topics they have completed (backend-enforced)."""

import uuid
from datetime import date

import pytest
from sqlalchemy import select

from app.db import SessionLocal
from app.models import (Attempt, Exam, ExamBlueprint, Question, SyllabusSubtopic, SyllabusVersion, Topic)
from tests.conftest import auth_headers, complete_profile, grant_credits, login

SECTIONS = ("physics", "chemistry", "botany", "zoology")
PER_TOPIC = 6  # 2 easy, 2 medium, 2 hard


@pytest.fixture
def neet():
    """A published NEET exam: physics 5 chapters, other subjects 2 chapters, 2 topics each, 6 questions per topic.
    Plus questions that must never be served: no topic mapping, a dropped topic, a dropped chapter, an AI question."""
    opts = [{"key": k, "text": f"Option {k}"} for k in "ABCD"]
    with SessionLocal() as s:
        exam = Exam(slug="neet-ug", name="NEET (UG)", category="medical", status="published", credits_required=1)
        s.add(exam)
        s.flush()
        sections = [{"key": k, "name": k.title(), "question_count": 45, "marks_per_question": 4, "negative_marks": 1}
                    for k in SECTIONS]
        s.add(ExamBlueprint(exam_id=exam.id, version=1, sections=sections, duration_min=180,
                            difficulty_mix={"easy": 30, "medium": 40, "hard": 30}))
        exam.current_blueprint_version = 1
        s.add(SyllabusVersion(exam_id=exam.id, label="NMC Syllabus for NEET (UG)-2026", applies_to="NEET (UG) 2026",
                              status="official", source_url="https://nta.ac.in/x.pdf",
                              notification_date=date(2025, 12, 22), verified_on=date(2026, 11, 23), is_current=False))
        s.add(SyllabusVersion(exam_id=exam.id, label="NMC Syllabus for NEET (UG)-2026", applies_to="NEET (UG) 2027",
                              status="provisional", source_url="https://nta.ac.in/x.pdf",
                              notification_date=date(2025, 12, 22), verified_on=date(2026, 11, 23), is_current=True))
        ids: dict = {"chapters": {}, "topics": {}}
        pos = 0

        def add_q(chapter, sub, n, **kw):
            for i in range(n):
                s.add(Question(exam_id=exam.id, topic_id=chapter.id, subtopic_id=sub.id if sub else None,
                               type="single", difficulty=("easy", "medium", "hard")[i % 3], status="verified",
                               text=f"{chapter.name}/{sub.name if sub else '-'} Q{i}", options=opts,
                               correct_answer={"value": "A"}, source=kw.get("source", "bank")))

        for sec in SECTIONS:
            for c in range(5 if sec == "physics" else 2):
                pos += 1
                ch = Topic(exam_id=exam.id, section_key=sec, name=f"{sec}-ch{c + 1}", position=pos, active=True)
                s.add(ch)
                s.flush()
                ids["chapters"][ch.name] = ch.id
                for t in range(2):
                    sub = SyllabusSubtopic(topic_id=ch.id, name=f"{ch.name}-t{t + 1}", position=t + 1, active=True)
                    s.add(sub)
                    s.flush()
                    ids["topics"][sub.name] = sub.id
                    add_q(ch, sub, PER_TOPIC)
        ch1 = s.get(Topic, ids["chapters"]["physics-ch1"])
        add_q(ch1, None, 5)  # verified but no syllabus topic mapping
        add_q(ch1, None, 5, source="ai")  # AI-generated, no syllabus topic
        dropped = SyllabusSubtopic(topic_id=ch1.id, name="dropped topic", position=9, active=False)
        s.add(dropped)
        s.flush()
        ids["dropped_topic"] = dropped.id
        add_q(ch1, dropped, 5)  # topic removed from the official syllabus
        old_ch = Topic(exam_id=exam.id, section_key="physics", name="dropped chapter", position=99, active=False)
        s.add(old_ch)
        s.flush()
        old_sub = SyllabusSubtopic(topic_id=old_ch.id, name="old", position=1, active=True)
        s.add(old_sub)
        s.flush()
        ids["dropped_chapter_topic"] = old_sub.id
        add_q(old_ch, old_sub, 5)  # whole chapter removed from the syllabus
        s.commit()
        ids["exam_id"] = exam.id
    return ids


@pytest.fixture
def student(client):
    h = auth_headers(login(client, "9876511111"))
    complete_profile(client, h)
    return h


def topics_of(neet, *chapters):
    return [neet["topics"][f"{c}-t{i}"] for c in chapters for i in (1, 2)]


def served_topics(attempt_id) -> set:
    with SessionLocal() as s:
        a = s.get(Attempt, uuid.UUID(str(attempt_id)))
        qids = [x.question_id for x in a.answers]
        return {q.subtopic_id for q in s.scalars(select(Question).where(Question.id.in_(qids)))}


def set_progress(client, h, ids):
    r = client.put("/v1/neet/student/progress", headers=h, json={"completed_topic_ids": ids})
    assert r.status_code == 200, r.text
    return r.json()


def test_syllabus_tree_and_version_are_served(client, neet, student):
    v = client.get("/v1/neet/syllabus/version").json()
    assert v["status"] == "provisional" and v["applies_to"] == "NEET (UG) 2027" and not v["is_official_for_target_year"]
    tree = client.get("/v1/neet/syllabus", headers=student).json()
    assert [s["key"] for s in tree["subjects"]] == list(SECTIONS)
    names = [c["name"] for c in tree["subjects"][0]["chapters"]]
    assert "dropped chapter" not in names and len(names) == 5
    ch1 = tree["subjects"][0]["chapters"][0]
    assert [t["name"] for t in ch1["topics"]] == ["physics-ch1-t1", "physics-ch1-t2"]  # dropped topic hidden
    assert ch1["topics"][0]["questions_available"] == PER_TOPIC


def test_year_filter_current_and_upcoming(client, neet, student):
    vs = client.get("/v1/neet/syllabus/versions", headers=student).json()
    assert [(v["year"], v["tag"], v["status"]) for v in vs["versions"]] ==         [(2026, "current", "official"), (2027, "upcoming", "provisional")]
    assert vs["selected_year"] == 2027  # the default year until the student picks one
    t26 = client.get("/v1/neet/syllabus?year=2026", headers=student).json()
    assert t26["version"]["applies_to"] == "NEET (UG) 2026" and t26["version"]["is_official_for_target_year"]
    assert client.get("/v1/neet/syllabus?year=2031", headers=student).json()["error"]["code"] == "unknown_syllabus_year"
    # saving progress for 2026 makes it the student's year; tests record it in their snapshot
    done = topics_of(neet, "physics-ch1", "physics-ch2")
    r = client.put("/v1/neet/student/progress", headers=student, json={"completed_topic_ids": done, "year": 2026})
    assert r.json()["version"]["year"] == 2026
    assert client.get("/v1/neet/syllabus/versions", headers=student).json()["selected_year"] == 2026
    assert client.get("/v1/neet/syllabus", headers=student).json()["version"]["year"] == 2026
    r = client.post("/v1/neet/exams/generate", headers=student,
                    json={"test_type": "practice", "subjects": ["physics"], "question_count": 10})
    assert r.status_code == 201, r.text
    assert r.json()["syllabus_snapshot"]["exam_year"] == 2026
    hist = client.get("/v1/neet/exams/history", headers=student).json()["items"]
    assert hist[0]["exam_year"] == 2026


def test_only_three_completed_physics_chapters_are_used(client, neet, student):
    done = topics_of(neet, "physics-ch1", "physics-ch2", "physics-ch3")
    p = set_progress(client, student, done)
    assert p["subjects"][0]["chapters_completed"] == 3 and p["subjects"][0]["chapters_not_started"] == 2
    r = client.post("/v1/neet/exams/generate", headers=student,
                    json={"test_type": "practice", "subjects": ["physics"], "question_count": 30})
    assert r.status_code == 201, r.text
    body = r.json()
    assert len(body["questions"]) == 30
    assert served_topics(body["id"]) <= set(done)
    assert body["rules"]["sections"] == [{"key": "physics", "name": "Physics", "question_count": 30,
                                          "marks_per_question": 4, "negative_marks": 1, "duration_min": None}]
    assert body["rules"]["duration_min"] == 30


def test_selected_biology_topics_only(client, neet, student):
    chosen = [neet["topics"]["botany-ch1-t2"], neet["topics"]["zoology-ch2-t1"]]
    set_progress(client, student, chosen + topics_of(neet, "physics-ch1"))
    r = client.post("/v1/neet/exams/generate", headers=student,
                    json={"test_type": "practice", "subjects": ["botany", "zoology"], "question_count": 10})
    assert r.status_code == 201, r.text
    assert served_topics(r.json()["id"]) <= set(chosen)


def test_updating_progress_changes_future_tests_but_not_a_started_one(client, neet, student):
    first = topics_of(neet, "physics-ch1")
    set_progress(client, student, first)
    a1 = client.post("/v1/neet/exams/generate", headers=student,
                     json={"test_type": "practice", "subjects": ["physics"], "question_count": 10}).json()
    snap = client.get(f"/v1/neet/exams/{a1['id']}", headers=student).json()["syllabus_snapshot"]
    assert snap["allowed_topic_ids"] == sorted(first)

    later = topics_of(neet, "physics-ch4", "physics-ch5")  # the student changes progress mid-test
    set_progress(client, student, later)
    again = client.get(f"/v1/neet/exams/{a1['id']}", headers=student).json()
    assert again["syllabus_snapshot"]["allowed_topic_ids"] == sorted(first)
    assert [q["question_id"] for q in again["questions"]] == [q["question_id"] for q in a1["questions"]]
    assert served_topics(a1["id"]) <= set(first)

    assert client.post(f"/v1/neet/exams/{a1['id']}/submit", headers=student).status_code == 200
    a2 = client.post("/v1/neet/exams/generate", headers=student,
                     json={"test_type": "practice", "subjects": ["physics"], "question_count": 10}).json()
    assert served_topics(a2["id"]) <= set(later)


def test_all_completed_chapters_can_be_used(client, neet, student):
    every = list(neet["topics"].values())
    set_progress(client, student, every)
    r = client.post("/v1/neet/exams/generate", headers=student,
                    json={"test_type": "practice", "question_count": 60}).json()
    with SessionLocal() as s:
        qids = [x.question_id for x in s.get(Attempt, uuid.UUID(r["id"])).answers]
        chapters = {q.topic_id for q in s.scalars(select(Question).where(Question.id.in_(qids)))}
    assert len(chapters) >= 8  # spread across many of the 11 completed chapters
    assert {sec["key"] for sec in r["rules"]["sections"]} == set(SECTIONS)


def test_insufficient_questions_gives_a_message_not_other_topics(client, neet, student):
    set_progress(client, student, [neet["topics"]["physics-ch1-t1"]])  # 6 questions available
    cfg = {"test_type": "practice", "subjects": ["physics"], "question_count": 20}
    check = client.post("/v1/neet/exams/configure", headers=student, json=cfg).json()
    assert check["can_generate"] is False and "Only 6 questions" in check["message"]
    r = client.post("/v1/neet/exams/generate", headers=student, json=cfg)
    assert r.status_code == 409 and r.json()["error"]["code"] == "insufficient_questions"
    with SessionLocal() as s:
        assert s.scalar(select(Attempt.id).limit(1)) is None  # nothing started, nothing charged

    mock = client.post("/v1/neet/exams/configure", headers=student, json={"test_type": "full_mock"}).json()
    assert mock["can_generate"] is False and "45 questions per subject" in mock["message"]


def test_unmapped_dropped_and_ai_questions_are_never_served(client, neet, student):
    set_progress(client, student, list(neet["topics"].values()))
    with pytest.raises(AssertionError):
        set_progress(client, student, [neet["dropped_topic"]])  # cannot even mark a dropped topic
    for _ in range(4):
        r = client.post("/v1/neet/exams/generate", headers=student,
                        json={"test_type": "practice", "subjects": ["physics"], "question_count": 60})
        assert r.status_code == 201, r.text
        aid = r.json()["id"]
        got = served_topics(aid)
        assert None not in got and neet["dropped_topic"] not in got and neet["dropped_chapter_topic"] not in got
        with SessionLocal() as s:
            qids = [x.question_id for x in s.get(Attempt, uuid.UUID(aid)).answers]
            assert not list(s.scalars(select(Question).where(Question.id.in_(qids), Question.source == "ai")))
        client.post(f"/v1/neet/exams/{aid}/submit", headers=student)


def test_cannot_pick_uncompleted_topics_or_unknown_ones(client, neet, student):
    set_progress(client, student, topics_of(neet, "physics-ch1"))
    r = client.post("/v1/neet/exams/configure", headers=student,
                    json={"test_type": "practice", "subjects": ["physics"], "question_count": 5,
                          "topic_ids": [neet["topics"]["physics-ch3-t1"]]})
    assert r.status_code == 422 and r.json()["error"]["code"] == "topic_not_completed"
    r = client.put("/v1/neet/student/progress", headers=student, json={"completed_topic_ids": [999999]})
    assert r.status_code == 422
    r = client.post("/v1/neet/exams/generate", headers=student,
                    json={"test_type": "chapter", "subjects": ["physics"], "question_count": 5})
    assert r.status_code == 422 and r.json()["error"]["code"] == "chapters_required"


def test_no_progress_means_no_completed_syllabus_test(client, neet, student):
    r = client.post("/v1/neet/exams/generate", headers=student, json={"test_type": "practice", "question_count": 5})
    assert r.status_code == 422 and r.json()["error"]["code"] == "no_completed_topics"


def test_chapter_test_is_free_scored_and_listed(client, neet, student):
    set_progress(client, student, topics_of(neet, "physics-ch1", "physics-ch2"))
    r = client.post("/v1/neet/exams/generate", headers=student,
                    json={"test_type": "chapter", "subjects": ["physics"], "question_count": 5,
                          "chapter_ids": [neet["chapters"]["physics-ch2"]]})
    assert r.status_code == 201, r.text
    aid = r.json()["id"]
    assert served_topics(aid) <= set(topics_of(neet, "physics-ch2"))
    with SessionLocal() as s:
        assert s.get(Attempt, uuid.UUID(aid)).credit_ledger_id is None  # chapter and practice tests are free
    out = client.post(f"/v1/neet/exams/{aid}/submit", headers=student).json()
    assert out["max_score"] == 5 * 4
    hist = client.get("/v1/neet/exams/history", headers=student).json()["items"]
    assert hist[0]["test_type"] == "chapter" and hist[0]["topics_used"] == 2

    r = client.post("/v1/neet/exams/generate", headers=student,
                    json={"test_type": "practice", "subjects": ["physics"], "question_count": 6, "difficulty": "medium"})
    assert r.status_code == 201, r.text
    with SessionLocal() as s:
        qids = [x.question_id for x in s.get(Attempt, uuid.UUID(r.json()["id"])).answers]
        assert {q.difficulty for q in s.scalars(select(Question).where(Question.id.in_(qids)))} == {"medium"}


def test_full_mock_from_completed_syllabus_uses_a_credit(client, neet, student):
    # enough questions per subject for a 45-per-section mock: add more to the fixture's completed topics
    with SessionLocal() as s:
        exam = s.get(Exam, neet["exam_id"])
        opts = [{"key": k, "text": k} for k in "ABCD"]
        for sid in neet["topics"].values():
            sub = s.get(SyllabusSubtopic, sid)
            for i in range(10):
                s.add(Question(exam_id=exam.id, topic_id=sub.topic_id, subtopic_id=sid, type="single",
                               difficulty=("easy", "medium", "hard")[i % 3], status="verified", text=f"extra {i}",
                               options=opts, correct_answer={"value": "A"}, source="bank"))
        s.commit()
    set_progress(client, student, list(neet["topics"].values()))
    grant_credits("9876511111", 2)
    r = client.post("/v1/neet/exams/generate", headers=student, json={"test_type": "full_mock"})
    assert r.status_code == 201, r.text
    body = r.json()
    assert len(body["questions"]) == 180 and body["rules"]["duration_min"] == 180
    assert [s["question_count"] for s in body["rules"]["sections"]] == [45, 45, 45, 45]
    with SessionLocal() as s:
        assert s.get(Attempt, uuid.UUID(body["id"])).credit_ledger_id is not None
    assert served_topics(body["id"]) <= set(neet["topics"].values())
