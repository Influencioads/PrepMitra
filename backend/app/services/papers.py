"""Paper assembly (PDF 6.1 "accumulation"): verified bank first, generate only the missing slots, never serve a
question the user has already seen. Papers are pre-generated in the background so Start is instant."""

import logging
import random
import uuid
from collections import Counter, defaultdict

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import Exam, ExamBlueprint, Paper, Question, QuestionTranslation, SeenQuestion, Topic, UserTopicMastery
from app.services import blueprints as bp
from app.services.question_pipeline import generate_question, translate_question

log = logging.getLogger(__name__)
MAX_GENERATION_TRIES = 3


def current_blueprint(db: Session, exam: Exam) -> ExamBlueprint:
    if exam.current_blueprint_version is None:
        raise AppError(409, "no_blueprint", "This exam has no active blueprint yet")
    b = db.scalar(select(ExamBlueprint).where(ExamBlueprint.exam_id == exam.id,
                                              ExamBlueprint.version == exam.current_blueprint_version))
    if b is None:
        raise AppError(409, "no_blueprint", "This exam has no active blueprint yet")
    return b


def seen_ids(db: Session, user_id) -> set:
    if user_id is None:
        return set()
    return set(db.scalars(select(SeenQuestion.question_id).where(SeenQuestion.user_id == user_id)))


def weak_topic_boost(db: Session, user_id, exam_id) -> dict[int, float]:
    """Memory module: topics with low mastery get up to 2x the blueprint weight in this user's next paper."""
    if user_id is None:
        return {}
    rows = db.execute(select(UserTopicMastery.topic_id, UserTopicMastery.mastery_score)
                      .join(Topic, Topic.id == UserTopicMastery.topic_id)
                      .where(UserTopicMastery.user_id == user_id, Topic.exam_id == exam_id)).all()
    return {tid: round(1.0 + max(0.0, 1.0 - 2 * m), 3) for tid, m in rows if m < 0.5}


def _exam_has_sets(db: Session, exam: Exam) -> bool:
    return db.scalar(select(Question.id).where(Question.exam_id == exam.id, Question.status == "verified",
                                               Question.stimulus_id.is_not(None)).limit(1)) is not None


def _available_sets(db: Session, exam: Exam, topic_id: int, excluded: set) -> list[list[Question]]:
    """Complete sets of a topic that can be served now: every member verified and not excluded, in set order.
    A set with any member out of service (draft, quarantined, already seen) is skipped, never served partly."""
    # Members of one set can carry different topics (a computer caselet touching memory and hardware), so load
    # whole sets and file each under the topic of its first question.
    stim_ids = select(Question.stimulus_id).where(Question.exam_id == exam.id, Question.topic_id == topic_id,
                                                  Question.stimulus_id.is_not(None)).distinct()
    groups: dict = defaultdict(list)
    for q in db.scalars(select(Question).where(Question.exam_id == exam.id, Question.stimulus_id.in_(stim_ids))):
        groups[q.stimulus_id].append(q)
    out = []
    for m in groups.values():
        m.sort(key=lambda q: (q.set_position or 0, q.created_at))
        if m[0].topic_id == topic_id and all(
                q.status == "verified" and q.id not in excluded and q.type == "single" for q in m):
            out.append(m)
    return out


def _plan_sets(db: Session, exam: Exam, slots: list[dict], excluded: set,
               rng: random.Random) -> tuple[list[dict], dict[int, Question]]:
    """Rewrites the slot plan so passage, DI and puzzle questions come as whole sets, in order, like real papers.

    Per section the question count stays exact. A set topic is filled with complete sets; if the sets add up to
    more or fewer questions than the topic's share, the difference is taken from or given to the section's
    standalone topics. Standalone slots keep the blueprint's difficulties; set questions keep their own.
    Returns (slots, {seq: question chosen for that slot})."""
    sections: dict[str, list[dict]] = {}
    for s in slots:
        sections.setdefault(s["section_key"], []).append(s)
    out: list[dict] = []
    for key, sec in sections.items():
        if any(s["qtype"] != "single" for s in sec):
            out.extend(sec)
            continue
        topic_order = list(dict.fromkeys(s["topic_id"] for s in sec))
        need = Counter(s["topic_id"] for s in sec)
        standalone = {t: db.scalar(select(Question.id).where(
            Question.exam_id == exam.id, Question.topic_id == t, Question.status == "verified",
            Question.stimulus_id.is_(None)).limit(1)) is not None for t in topic_order}
        sets: dict[int, list[list[Question]]] = defaultdict(list)
        normal: Counter = Counter()
        for t in topic_order:
            pool = _available_sets(db, exam, t, excluded)
            rng.shuffle(pool)
            pool.sort(key=lambda m: sum(q.times_served or 0 for q in m))  # least-served sets first
            remaining = need[t]
            while remaining > 0 and pool:
                fit = [m for m in pool if len(m) <= remaining]
                if fit:
                    m = fit[0]
                elif not standalone[t] or not sets[t]:
                    m = min(pool, key=len)  # one slightly larger set beats a split set or an empty topic
                else:
                    break
                pool.remove(m)
                sets[t].append(m)
                excluded.update(q.id for q in m)
                remaining -= len(m)
            # a set-only topic never gets standalone slots: what its sets do not cover goes to other topics below
            normal[t] = max(0, remaining) if standalone[t] else 0

        def size() -> int:
            return sum(len(m) for ms in sets.values() for m in ms) + sum(normal.values())

        flexible = [t for t in topic_order if standalone[t]]
        while size() != len(sec):
            if size() < len(sec):
                pad = max(flexible or topic_order, key=lambda t: need[t])
                normal[pad] += 1
            elif any(normal[t] > 0 for t in topic_order):
                normal[max(topic_order, key=lambda t: normal[t])] -= 1
            else:  # only sets left and still too many questions: drop the most recently chosen set
                t = next(t for t in reversed(topic_order) if sets[t])
                sets[t].pop()

        diffs = [s["difficulty"] for s in sec]
        rng.shuffle(diffs)
        has_sets = any(sets.values())
        for t in topic_order:
            for m in sets[t]:
                for q in m:
                    out.append({"section_key": key, "qtype": "single", "difficulty": q.difficulty, "topic_id": t,
                                "_question": q})
            for _ in range(normal[t]):
                out.append({"section_key": key, "qtype": "single", "difficulty": diffs.pop(), "topic_id": t,
                            "flex_difficulty": has_sets})
    picks: dict[int, Question] = {}
    for i, s in enumerate(out, start=1):
        s["seq"] = i
        q = s.pop("_question", None)
        if q is not None:
            picks[i] = q
    return out, picks


def assemble_paper(db: Session, exam: Exam, *, user_id=None, allow_generate: bool = True, seed: int | None = None,
                   topic_boost: dict[int, float] | None = None) -> Paper:
    blueprint = current_blueprint(db, exam)
    topics = db.scalars(select(Topic).where(Topic.exam_id == exam.id)).all()
    topic_by_id = {t.id: t for t in topics}
    sections = {s["key"]: s for s in blueprint.sections}
    try:
        slots = bp.plan_slots(blueprint.sections, blueprint.difficulty_mix, topics, seed=seed, topic_boost=topic_boost)
    except ValueError as e:
        raise AppError(409, "blueprint_incomplete", str(e))

    excluded = seen_ids(db, user_id)
    items, chosen = [], {}
    rng = random.Random(seed)
    if _exam_has_sets(db, exam):
        slots, set_picks = _plan_sets(db, exam, slots, excluded, rng)
    else:
        set_picks = {}
    for slot in slots:
        if slot["seq"] in set_picks:  # a member of a whole passage/DI/puzzle set, chosen above
            q = set_picks[slot["seq"]]
            excluded.add(q.id)
            chosen[str(q.id)] = q
            items.append({"seq": slot["seq"], "question_id": str(q.id), "section_key": slot["section_key"]})
            continue
        # A question that belongs to a passage/DI/puzzle set is only ever served with its whole set.
        base = select(Question).where(
            Question.exam_id == exam.id, Question.topic_id == slot["topic_id"], Question.status == "verified",
            Question.type == slot["qtype"], Question.stimulus_id.is_(None))
        order = (Question.times_served, Question.created_at)
        candidates = db.scalars(base.where(Question.difficulty == slot["difficulty"]).order_by(*order).limit(50)).all()
        candidates = [q for q in candidates if q.id not in excluded]
        if not candidates and slot.get("flex_difficulty"):
            candidates = [q for q in db.scalars(base.order_by(*order).limit(50)).all() if q.id not in excluded]
        q = rng.choice(candidates[:10]) if candidates else None
        tries = 0
        while q is None and allow_generate and tries < MAX_GENERATION_TRIES:
            tries += 1
            q = generate_question(db, exam=exam, topic=topic_by_id[slot["topic_id"]],
                                  section_name=sections[slot["section_key"]].get("name", slot["section_key"]),
                                  difficulty=slot["difficulty"], qtype=slot["qtype"], languages=blueprint.languages)
        if q is None:
            raise AppError(503, "paper_unavailable",
                           "We could not prepare a fresh paper right now. Your credit was not used; please try again shortly.")
        excluded.add(q.id)
        chosen[str(q.id)] = q
        items.append({"seq": slot["seq"], "question_id": str(q.id), "section_key": slot["section_key"]})

    problems = bp.check_paper(blueprint.sections, blueprint.difficulty_mix, items, chosen)
    if problems:  # defensive: the slot plan guarantees this, so a failure here is a bug
        raise AppError(500, "paper_mismatch", "; ".join(problems))
    paper = Paper(exam_id=exam.id, blueprint_version=blueprint.version, items=items, status="ready")
    db.add(paper)
    db.flush()
    return paper


def pick_paper(db: Session, exam: Exam, user_id) -> Paper:
    """Users with weak topics get a personal paper that leans towards them (bank first, so it is still cheap).
    Everyone else gets a pre-generated paper with no question they have seen, else a fresh personal one."""
    blueprint = current_blueprint(db, exam)
    boost = weak_topic_boost(db, user_id, exam.id)
    if boost:
        return assemble_paper(db, exam, user_id=user_id, topic_boost=boost)
    seen = {str(s) for s in seen_ids(db, user_id)}
    ready = db.scalars(select(Paper).where(Paper.exam_id == exam.id, Paper.status == "ready",
                                           Paper.blueprint_version == blueprint.version)
                       .order_by(Paper.created_at).with_for_update(skip_locked=True).limit(20)).all()
    ids = {uuid.UUID(i["question_id"]) for p in ready for i in p.items}
    pulled = {str(q) for q in db.scalars(select(Question.id).where(
        Question.id.in_(ids), Question.status != "verified"))} if ids else set()
    for p in ready:
        if any(i["question_id"] in pulled for i in p.items):
            # A question was taken out of service after this paper was built (e.g. quarantined by 3 user flags);
            # retire the paper so the pre-generation job replaces it.
            p.status = "retired"
            continue
        if not any(i["question_id"] in seen for i in p.items):
            return p
    return assemble_paper(db, exam, user_id=user_id)


def ensure_translations(db: Session, question_ids: list, language: str) -> None:
    if language == "en":
        return
    have = set(db.scalars(select(QuestionTranslation.question_id).where(
        QuestionTranslation.question_id.in_(question_ids), QuestionTranslation.language == language)))
    for qid in question_ids:
        if qid not in have:
            q = db.get(Question, qid)
            if q is not None:
                translate_question(db, q, language)


def pregenerate(db: Session, pool_size: int) -> int:
    """Keeps `pool_size` ready papers per published exam (background job)."""
    made = 0
    for exam in db.scalars(select(Exam).where(Exam.status == "published")).all():
        if exam.current_blueprint_version is None:
            continue
        have = db.scalar(select(func.count()).select_from(Paper).where(
            Paper.exam_id == exam.id, Paper.status == "ready",
            Paper.blueprint_version == exam.current_blueprint_version)) or 0
        for _ in range(max(0, pool_size - have)):
            try:
                assemble_paper(db, exam)
                db.commit()
                made += 1
            except AppError as e:
                db.rollback()
                log.warning("pre-generation for %s stopped: %s", exam.slug, e.message)
                break
    return made
