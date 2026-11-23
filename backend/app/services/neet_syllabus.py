"""NEET (UG) syllabus-based tests: the official syllabus tree, each student's coverage, and papers built strictly
from the topics the student has completed.

The rule that matters: a question is eligible only if it is verified, mapped to an active syllabus topic
(subtopic_id) inside an active chapter, and that topic is in the student's allowed set. If the allowed topics do not
hold enough questions, the test is refused with the counts; it is never topped up from other topics, and no AI
question is generated (AI questions carry no syllabus topic, so they can never be eligible).
"""

import random
import re
import uuid
from collections import Counter, defaultdict

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError, not_found
from app.db import utcnow
from app.models import (
    Attempt, Exam, Paper, Question, SeenQuestion, StudentCompletedTopic, StudentSyllabusProgress, SyllabusSubtopic,
    SyllabusVersion, Topic, User,
)
from app.services import blueprints as bp
from app.services import credits, papers

SLUG = "neet-ug"
SECTIONS = ("physics", "chemistry", "botany", "zoology")
SUBJECT_NAMES = {"physics": "Physics", "chemistry": "Chemistry", "botany": "Biology: Botany", "zoology": "Biology: Zoology"}
TEST_TYPES = ("practice", "chapter", "full_mock")
DIFFICULTIES = ("easy", "medium", "hard")
MIXED = {"easy": 30, "medium": 40, "hard": 30}
FULL_MOCK_PER_SECTION = 45
FREE_TYPES = ("practice", "chapter")  # practice and chapter tests are free; the full mock uses the exam's credits


def neet_exam(db: Session) -> Exam:
    exam = db.scalar(select(Exam).where(Exam.slug == SLUG))
    if exam is None:
        raise not_found("NEET (UG) exam")
    return exam


def current_version(db: Session, exam: Exam) -> SyllabusVersion | None:
    return db.scalar(select(SyllabusVersion).where(SyllabusVersion.exam_id == exam.id,
                                                   SyllabusVersion.is_current.is_(True)))


def version_year(v: SyllabusVersion) -> int | None:
    m = re.search(r"(20\d\d)", v.applies_to or "")
    return int(m.group(1)) if m else None


def all_versions(db: Session, exam: Exam) -> list[SyllabusVersion]:
    rows = db.scalars(select(SyllabusVersion).where(SyllabusVersion.exam_id == exam.id)).all()
    return sorted(rows, key=lambda v: (version_year(v) or 0, v.id))


def _tag(v: SyllabusVersion, versions: list[SyllabusVersion]) -> str:
    """current: the latest exam year with an official syllabus; upcoming: later years (provisional until the NMC
    publishes them); previous: earlier years. Derived, so publishing next year's syllabus shifts the tags."""
    official = [version_year(x) for x in versions if x.status == "official" and version_year(x)]
    cur = max(official) if official else min((version_year(x) or 0 for x in versions), default=0)
    y = version_year(v) or 0
    return "current" if y == cur else "upcoming" if y > cur else "previous"


def version_for(db: Session, exam: Exam, year: int | None = None, user: User | None = None) -> SyllabusVersion | None:
    """The syllabus for an exam year: the one asked for, else the student's saved target year, else the default."""
    versions = all_versions(db, exam)
    if year is not None:
        for v in versions:
            if version_year(v) == year:
                return v
        years = ", ".join(str(version_year(v)) for v in versions) or "none"
        raise AppError(422, "unknown_syllabus_year", f"No NEET syllabus for {year}. Years available: {years}")
    if user is not None:
        row = db.get(StudentSyllabusProgress, (user.id, exam.id))
        if row is not None and row.syllabus_version_id:
            saved = next((v for v in versions if v.id == row.syllabus_version_id), None)
            if saved is not None:
                return saved
    return next((v for v in versions if v.is_current), versions[-1] if versions else None)


def version_out(v: SyllabusVersion | None, versions: list[SyllabusVersion] | None = None) -> dict | None:
    if v is None:
        return None
    return {"id": v.id, "year": version_year(v), "label": v.label, "applies_to": v.applies_to, "status": v.status,
            "is_official_for_target_year": v.status == "official", "source_url": v.source_url,
            "notification_date": v.notification_date, "academic_year": v.academic_year,
            "verified_on": v.verified_on, "note": v.note, "is_default": v.is_current,
            "tag": _tag(v, versions) if versions else None}


def versions_list(db: Session, exam: Exam, user: User | None = None) -> dict:
    """Every NEET exam year we hold a syllabus for, tagged current / upcoming / previous, plus the selected one."""
    versions = all_versions(db, exam)
    sel = version_for(db, exam, None, user)
    return {"versions": [version_out(v, versions) for v in versions],
            "selected_year": version_year(sel) if sel else None}


def _chapters(db: Session, exam: Exam) -> list[Topic]:
    rows = db.scalars(select(Topic).where(Topic.exam_id == exam.id, Topic.active.is_(True),
                                          Topic.section_key.in_(SECTIONS))).all()
    return sorted(rows, key=lambda t: (SECTIONS.index(t.section_key), t.position or 0, t.name))


def _subtopics(db: Session, chapter_ids: list[int]) -> dict[int, list[SyllabusSubtopic]]:
    out: dict[int, list[SyllabusSubtopic]] = defaultdict(list)
    if chapter_ids:
        for s in db.scalars(select(SyllabusSubtopic).where(SyllabusSubtopic.topic_id.in_(chapter_ids),
                                                           SyllabusSubtopic.active.is_(True))):
            out[s.topic_id].append(s)
    for v in out.values():
        v.sort(key=lambda s: (s.position, s.name))
    return out


def _eligible_counts(db: Session, exam: Exam) -> dict[int, int]:
    """Verified, single-answer questions per active syllabus topic (what a test can draw on)."""
    rows = db.execute(select(Question.subtopic_id, func.count()).where(
        Question.exam_id == exam.id, Question.status == "verified", Question.type == "single",
        Question.subtopic_id.is_not(None)).group_by(Question.subtopic_id)).all()
    return {sid: n for sid, n in rows}


def completed_ids(db: Session, user: User, exam: Exam) -> set[int]:
    chapter_ids = [t.id for t in _chapters(db, exam)]
    active = {s.id for subs in _subtopics(db, chapter_ids).values() for s in subs}
    mine = set(db.scalars(select(StudentCompletedTopic.subtopic_id).where(StudentCompletedTopic.user_id == user.id)))
    return mine & active


def syllabus_tree(db: Session, exam: Exam, user: User | None = None, year: int | None = None) -> dict:
    """Subjects -> chapters -> topics, with question counts and (for a student) what they have completed."""
    chapters = _chapters(db, exam)
    subs = _subtopics(db, [c.id for c in chapters])
    counts = _eligible_counts(db, exam)
    done = completed_ids(db, user, exam) if user else set()
    subjects = []
    for key in SECTIONS:
        chs = []
        for c in (c for c in chapters if c.section_key == key):
            topics = [{"id": s.id, "name": s.name, "questions_available": counts.get(s.id, 0), "completed": s.id in done}
                      for s in subs.get(c.id, [])]
            n_done = sum(t["completed"] for t in topics)
            chs.append({"id": c.id, "name": c.name, "unit": c.unit_code, "branch": c.branch, "topics": topics,
                        "topics_total": len(topics), "topics_completed": n_done,
                        "status": "completed" if topics and n_done == len(topics) else
                                  "in_progress" if n_done else "not_started"})
        total = sum(c["topics_total"] for c in chs)
        n_done = sum(c["topics_completed"] for c in chs)
        subjects.append({"key": key, "name": SUBJECT_NAMES[key], "chapters": chs, "topics_total": total,
                         "topics_completed": n_done, "completion_pct": round(100 * n_done / total, 1) if total else 0.0})
    return {"exam": {"id": exam.id, "slug": exam.slug, "name": exam.name},
            "version": version_out(version_for(db, exam, year, user), all_versions(db, exam)),
            "subjects": subjects}


def progress(db: Session, user: User, exam: Exam, year: int | None = None) -> dict:
    tree = syllabus_tree(db, exam, user, year)
    row = db.get(StudentSyllabusProgress, (user.id, exam.id))
    per_subject = []
    for s in tree["subjects"]:
        st = Counter(c["status"] for c in s["chapters"])
        per_subject.append({"key": s["key"], "name": s["name"], "chapters_total": len(s["chapters"]),
                            "chapters_completed": st["completed"], "chapters_in_progress": st["in_progress"],
                            "chapters_not_started": st["not_started"], "topics_total": s["topics_total"],
                            "topics_completed": s["topics_completed"], "completion_pct": s["completion_pct"]})
    tot = lambda k: sum(x[k] for x in per_subject)  # noqa: E731
    topics_total = tot("topics_total")
    return {
        "version": tree["version"], "updated_at": row.updated_at if row else None,
        "completed_topic_ids": sorted(t["id"] for s in tree["subjects"] for c in s["chapters"] for t in c["topics"]
                                      if t["completed"]),
        "totals": {"chapters_total": tot("chapters_total"), "chapters_completed": tot("chapters_completed"),
                   "chapters_in_progress": tot("chapters_in_progress"),
                   "chapters_not_started": tot("chapters_not_started"), "topics_total": topics_total,
                   "topics_completed": tot("topics_completed"),
                   "completion_pct": round(100 * tot("topics_completed") / topics_total, 1) if topics_total else 0.0},
        "subjects": per_subject,
    }


def set_progress(db: Session, user: User, exam: Exam, topic_ids: list[int], year: int | None = None) -> dict:
    """Replaces the student's completed topics and records the exam year they prepare for. Only active topics of
    the syllabus are accepted."""
    chapters = _chapters(db, exam)
    active = {s.id for subs in _subtopics(db, [c.id for c in chapters]).values() for s in subs}
    unknown = set(topic_ids) - active
    if unknown:
        raise AppError(422, "unknown_syllabus_topic",
                       f"These topics are not in the current NEET syllabus: {sorted(unknown)[:10]}")
    wanted = set(topic_ids)
    have = set(db.scalars(select(StudentCompletedTopic.subtopic_id).where(StudentCompletedTopic.user_id == user.id,
                                                                          StudentCompletedTopic.subtopic_id.in_(active))))
    if have - wanted:
        db.execute(delete(StudentCompletedTopic).where(StudentCompletedTopic.user_id == user.id,
                                                       StudentCompletedTopic.subtopic_id.in_(have - wanted)))
    for sid in wanted - have:
        db.add(StudentCompletedTopic(user_id=user.id, subtopic_id=sid))
    version = version_for(db, exam, year, user)
    row = db.get(StudentSyllabusProgress, (user.id, exam.id))
    if row is None:
        row = StudentSyllabusProgress(user_id=user.id, exam_id=exam.id)
        db.add(row)
    row.updated_at, row.syllabus_version_id = utcnow(), version.id if version else None
    db.commit()
    return progress(db, user, exam, year)


# --- test configuration and generation ------------------------------------------------------------------------

def _allowed_topics(db: Session, user: User, exam: Exam, cfg: dict) -> tuple[set[int], dict[int, Topic], dict]:
    """The syllabus topics this test may draw on, after every filter. Returns (topic ids, chapter by topic, notes)."""
    if cfg["test_type"] not in TEST_TYPES:
        raise AppError(422, "invalid_test_type", f"Test type must be one of {', '.join(TEST_TYPES)}")
    chapters = _chapters(db, exam)
    subs = _subtopics(db, [c.id for c in chapters])
    chapter_of = {s.id: c for c in chapters for s in subs.get(c.id, [])}
    sections = SECTIONS if cfg["test_type"] == "full_mock" else tuple(cfg.get("subjects") or SECTIONS)
    if any(s not in SECTIONS for s in sections):
        raise AppError(422, "invalid_subject", f"Subjects must be from {', '.join(SECTIONS)}")
    allowed = {sid for sid, c in chapter_of.items() if c.section_key in sections}
    done = completed_ids(db, user, exam)
    if cfg.get("use_completed_syllabus", True):
        if not done:
            raise AppError(422, "no_completed_topics",
                           "Mark the NEET topics you have completed first; tests only use your completed syllabus.")
        allowed &= done
    if cfg.get("chapter_ids"):
        chosen = set(cfg["chapter_ids"])
        if not chosen <= {c.id for c in chapters}:
            raise AppError(422, "unknown_chapter", "One or more chapters are not in the current NEET syllabus")
        allowed = {sid for sid in allowed if chapter_of[sid].id in chosen}
    elif cfg["test_type"] == "chapter":
        raise AppError(422, "chapters_required", "Choose at least one chapter for a chapter test")
    if cfg.get("topic_ids"):
        chosen = set(cfg["topic_ids"])
        if not chosen <= set(chapter_of):
            raise AppError(422, "unknown_syllabus_topic", "One or more topics are not in the current NEET syllabus")
        if cfg.get("use_completed_syllabus", True) and not chosen <= done:
            raise AppError(422, "topic_not_completed",
                           "You picked topics you have not marked as completed. Update your progress first.")
        allowed &= chosen
    if not allowed:
        raise AppError(422, "no_topics_selected", "No completed topics match this selection.")
    return allowed, {sid: chapter_of[sid] for sid in allowed}, {"completed": done, "sections": sections}


def _pool(db: Session, exam: Exam, allowed: set[int], difficulty: str) -> dict[str, list[Question]]:
    """Eligible questions per section: verified, single answer, mapped to an allowed active syllabus topic."""
    stmt = select(Question).where(Question.exam_id == exam.id, Question.status == "verified",
                                  Question.type == "single", Question.subtopic_id.in_(allowed))
    if difficulty in DIFFICULTIES:
        stmt = stmt.where(Question.difficulty == difficulty)
    chapters = {t.id: t for t in db.scalars(select(Topic).where(Topic.exam_id == exam.id, Topic.active.is_(True)))}
    out: dict[str, list[Question]] = defaultdict(list)
    for q in db.scalars(stmt):
        ch = chapters.get(q.topic_id)
        if ch is not None and ch.section_key in SECTIONS:  # chapter must be active too
            out[ch.section_key].append(q)
    return out


def _plan_counts(cfg: dict, pool: dict[str, list[Question]], sections: tuple) -> dict[str, int]:
    if cfg["test_type"] == "full_mock":
        return {s: FULL_MOCK_PER_SECTION for s in SECTIONS}
    n = int(cfg["question_count"])
    avail = {s: len(pool.get(s, [])) for s in sections}
    if sum(avail.values()) < n:
        return dict(avail)  # not enough: configure() reports the shortfall, generate() refuses
    # spread across the chosen subjects in proportion to what is available, never more than available
    plan = bp.largest_remainder(n, {s: float(avail[s]) for s in sections if avail[s] > 0})
    for _ in range(len(sections)):
        over = {s: plan[s] - avail[s] for s in plan if plan[s] > avail[s]}
        if not over:
            break
        for s, extra in over.items():
            plan[s] -= extra
            room = [t for t in plan if plan[t] < avail[t]]
            for i in range(extra):
                plan[room[i % len(room)]] += 1
    return plan


def configure(db: Session, user: User, exam: Exam, cfg: dict) -> dict:
    """Checks a test configuration without starting it: how many eligible questions exist per subject."""
    cfg = _normalise(cfg)
    version = version_for(db, exam, cfg.get("year"), user)
    syllabus = version_out(version, all_versions(db, exam))
    if cfg["test_type"] == "full_mock" and not cfg["use_completed_syllabus"]:
        return {"can_generate": True, "config": cfg, "mode": "full_syllabus", "syllabus": syllabus,
                "message": "Full NEET mock from the whole official syllabus (180 questions, 1 credit)."}
    allowed, chapter_of, notes = _allowed_topics(db, user, exam, cfg)
    pool = _pool(db, exam, allowed, cfg["difficulty"])
    plan = _plan_counts(cfg, pool, notes["sections"])
    per = [{"key": s, "name": SUBJECT_NAMES[s], "available": len(pool.get(s, [])), "planned": plan.get(s, 0)}
           for s in notes["sections"]]
    short = [p for p in per if p["planned"] > p["available"]] if cfg["test_type"] == "full_mock" else []
    total_avail = sum(p["available"] for p in per)
    need = sum(plan.values()) if cfg["test_type"] == "full_mock" else cfg["question_count"]
    ok = not short and total_avail >= need
    if ok:
        msg = f"{need} questions from {len(allowed)} completed topics in {len({c.id for c in chapter_of.values()})} chapters."
    elif short:
        msg = ("A full mock needs 45 questions per subject from your completed topics. Not enough yet in: "
               + ", ".join(f"{p['name']} ({p['available']} available)" for p in short)
               + ". Mark more completed topics or take a practice test.")
    else:
        msg = (f"Only {total_avail} questions match your completed topics and filters; you asked for {need}. "
               "Choose fewer questions or a wider selection. Questions from topics you have not completed are never added.")
    return {"can_generate": ok, "config": cfg, "mode": "completed_syllabus", "syllabus": syllabus,
            "topics_used": len(allowed),
            "chapters_used": len({c.id for c in chapter_of.values()}), "subjects": per, "question_count": need,
            "message": msg}


def _normalise(cfg: dict) -> dict:
    out = dict(cfg)
    out["test_type"] = out.get("test_type") or "practice"
    out["use_completed_syllabus"] = bool(out.get("use_completed_syllabus", True))
    out["difficulty"] = out.get("difficulty") or "mixed"
    if out["difficulty"] not in (*DIFFICULTIES, "mixed"):
        raise AppError(422, "invalid_difficulty", "Difficulty must be easy, medium, hard or mixed")
    if out["test_type"] == "full_mock":
        out["question_count"] = FULL_MOCK_PER_SECTION * len(SECTIONS)
        out["duration_min"] = 180
        out["subjects"] = list(SECTIONS)
    else:
        n = int(out.get("question_count") or 20)
        if not 5 <= n <= 90:
            raise AppError(422, "invalid_question_count", "Choose between 5 and 90 questions")
        out["question_count"] = n
        out["duration_min"] = int(out.get("duration_min") or n)  # NEET pace: about one minute per question
        if not 5 <= out["duration_min"] <= 180:
            raise AppError(422, "invalid_duration", "Duration must be between 5 and 180 minutes")
        out["subjects"] = list(out.get("subjects") or SECTIONS)
    return out


def _pick(pool: list[Question], n: int, difficulty: str, seen: set, rng: random.Random) -> list[Question]:
    """n questions spread over the allowed topics (round-robin), unseen first; mixed difficulty aims at 30/40/30."""
    if difficulty == "mixed":
        want = bp.largest_remainder(n, MIXED)
        by_diff = {d: [q for q in pool if q.difficulty == d] for d in DIFFICULTIES}
        picked: list[Question] = []
        for d in DIFFICULTIES:
            picked += _spread(by_diff[d], min(want[d], len(by_diff[d])), seen, rng)
        if len(picked) < n:  # another difficulty, still only from allowed topics
            rest = [q for q in pool if q not in picked]
            picked += _spread(rest, n - len(picked), seen, rng)
        return picked
    return _spread(pool, n, seen, rng)


def _spread(pool: list[Question], n: int, seen: set, rng: random.Random) -> list[Question]:
    by_topic: dict[int, list[Question]] = defaultdict(list)
    for q in pool:
        by_topic[q.subtopic_id].append(q)
    for qs in by_topic.values():
        rng.shuffle(qs)
        qs.sort(key=lambda q: (q.id in seen, q.times_served or 0))
    order = list(by_topic)
    rng.shuffle(order)
    out: list[Question] = []
    while len(out) < n and any(by_topic[t] for t in order):
        for t in order:
            if by_topic[t] and len(out) < n:
                out.append(by_topic[t].pop(0))
    return out


def generate(db: Session, user: User, exam: Exam, cfg: dict, language: str = "en",
             seed: int | None = None) -> Attempt:
    """Builds the paper from the allowed topics only and starts the attempt (with a snapshot of the coverage used)."""
    from app.services.attempts import begin_attempt, start_attempt
    from app.services.profile import require_complete_profile

    require_complete_profile(db, user)
    if exam.status != "published":
        raise not_found("Exam")
    open_one = db.scalar(select(Attempt).where(Attempt.user_id == user.id, Attempt.exam_id == exam.id,
                                               Attempt.status == "in_progress"))
    if open_one is not None:
        raise AppError(409, "test_in_progress", f"Finish or submit your current NEET test first ({open_one.id}).")
    cfg = _normalise(cfg)
    version = version_for(db, exam, cfg.get("year"), user)

    if cfg["test_type"] == "full_mock" and not cfg["use_completed_syllabus"]:
        attempt, _ = start_attempt(db, user, exam.id, language)  # the official full-syllabus mock (1 credit)
        attempt.config = {"test_type": "full_mock", "use_completed_syllabus": False, "difficulty": "mixed"}
        attempt.syllabus_snapshot = {"version_id": version.id if version else None,
                                     "version_label": version.label if version else None,
                                     "exam_year": version_year(version) if version else None,
                                     "applies_to": version.applies_to if version else None,
                                     "use_completed_syllabus": False, "captured_at": utcnow().isoformat()}
        db.commit()
        return attempt

    check = configure(db, user, exam, cfg)
    if not check["can_generate"]:
        raise AppError(409, "insufficient_questions", check["message"])
    allowed, chapter_of, notes = _allowed_topics(db, user, exam, cfg)
    pool = _pool(db, exam, allowed, cfg["difficulty"])
    plan = _plan_counts(cfg, pool, notes["sections"])
    seen = set(db.scalars(select(SeenQuestion.question_id).where(SeenQuestion.user_id == user.id)))
    rng = random.Random(seed)
    blueprint = papers.current_blueprint(db, exam)
    marks = {s["key"]: s for s in blueprint.sections}
    subs = {s.id: s for s in db.scalars(select(SyllabusSubtopic).where(SyllabusSubtopic.id.in_(allowed)))}

    items, sections = [], []
    for key in notes["sections"]:
        n = plan.get(key, 0)
        if n <= 0:
            continue
        chosen = _pick(pool.get(key, []), n, cfg["difficulty"], seen, rng)
        if any(q.subtopic_id not in allowed for q in chosen):  # the invariant this whole module exists for
            raise AppError(500, "syllabus_violation", "A question outside the allowed syllabus was selected")
        if len(chosen) < n:
            raise AppError(409, "insufficient_questions", check["message"])
        chosen.sort(key=lambda q: (chapter_of[q.subtopic_id].position or 0, subs[q.subtopic_id].position))
        for q in chosen:
            items.append({"seq": len(items) + 1, "question_id": str(q.id), "section_key": key})
        s = marks.get(key, {})
        sections.append({"key": key, "name": s.get("name", SUBJECT_NAMES[key]), "question_count": n,
                         "marks_per_question": s.get("marks_per_question", 4),
                         "negative_marks": s.get("negative_marks", 1)})

    paper = Paper(exam_id=exam.id, blueprint_version=blueprint.version, items=items, status="custom")
    db.add(paper)
    db.flush()
    attempt_id = uuid.uuid4()
    ledger = None if cfg["test_type"] in FREE_TYPES else credits.consume(
        db, user, exam.credits_required, "attempt", attempt_id)
    config = {**cfg, "sections": sections}
    snapshot = {"version_id": version.id if version else None, "version_label": version.label if version else None,
                "exam_year": version_year(version) if version else None,
                "applies_to": version.applies_to if version else None,
                "use_completed_syllabus": cfg["use_completed_syllabus"],
                "completed_topic_ids": sorted(notes["completed"]), "allowed_topic_ids": sorted(allowed),
                "chapter_ids": sorted({c.id for c in chapter_of.values()}),
                "captured_at": utcnow().isoformat()}
    return begin_attempt(db, user, exam, paper, language, cfg["duration_min"], attempt_id=attempt_id,
                        ledger=ledger, config=config, syllabus_snapshot=snapshot)


def history(db: Session, user: User, exam: Exam, limit: int = 50) -> list[dict]:
    rows = db.scalars(select(Attempt).where(Attempt.user_id == user.id, Attempt.exam_id == exam.id)
                      .order_by(Attempt.started_at.desc()).limit(limit)).all()
    return [{"id": a.id, "status": a.status, "started_at": a.started_at, "submitted_at": a.submitted_at,
             "score": a.score, "max_score": a.max_score,
             "test_type": (a.config or {}).get("test_type", "full_mock"),
             "question_count": (a.config or {}).get("question_count") or len(a.answers),
             "difficulty": (a.config or {}).get("difficulty", "mixed"),
             "use_completed_syllabus": (a.syllabus_snapshot or {}).get("use_completed_syllabus", False),
             "exam_year": (a.syllabus_snapshot or {}).get("exam_year"),
             "topics_used": len((a.syllabus_snapshot or {}).get("allowed_topic_ids") or [])} for a in rows]

