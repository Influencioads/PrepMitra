"""Imports the curated banking question bank (docs/question-bank) into the catalog.

For each of the six banking exams it makes sure both stages exist (the Mains exams are created if missing), adds the
bank's syllabus topics to every section, and activates a new blueprint built from the official 2026 pattern
(docs/question-bank/exam_patterns.json) whose sections draw only on those topics, so papers come from the bank
instead of AI generation. Each finished bank question is then stored once per exam stage whose sections test its
subject (the Question model is per exam), keyed by its bank ID so a re-run updates instead of duplicating.

    python -m app.services.bank_import                       # import as draft (not served until approved)
    python -m app.services.bank_import --status verified     # serve in mock tests now
    python -m app.services.bank_import --dry-run             # report what would change

Which bank files count as finished is read from docs/question-bank/viewer/index.json
(docs/question-bank/tools/build_viewer_index.py).
"""

import argparse
import json
import logging
from collections import Counter
from pathlib import Path

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models import Exam, ExamBlueprint, Question, QuestionTranslation, Stimulus, Topic
from app.services import blueprints as bp
from app.services import question_sets

log = logging.getLogger(__name__)

DEFAULT_BANK = Path(__file__).resolve().parents[3] / "docs" / "question-bank"
EXAM_SLUGS = {"IBPS_PO": "ibps-po", "IBPS_CSA": "ibps-clerk", "IBPS_RRB_OS1": "ibps-rrb-officer",
              "IBPS_RRB_OA": "ibps-rrb-office-assistant", "SBI_PO": "sbi-po", "SBI_JA": "sbi-junior-associate"}
DIFFICULTY = {"Basic": "easy", "Intermediate": "medium", "Advanced": "hard"}
MIX = {"easy": 30, "medium": 40, "hard": 30}  # the bank's own split
# Share of a section's topic weight per subject when one section tests two subjects (real papers lean this way).
SUBJECT_SHARE = {"Reasoning Ability": 0.7, "Computer Knowledge": 0.3,
                 "General Awareness and Current Affairs": 0.5, "Banking and Financial Awareness": 0.5}
INSTRUCTIONS = ("Read each question carefully. Unanswered questions get 0 marks; each wrong answer loses one quarter "
                "of the marks for that question. Each section is separately timed.")


def load_bank(bank: Path) -> tuple[dict, dict, list[dict]]:
    patterns = json.loads((bank / "exam_patterns.json").read_text(encoding="utf-8"))
    taxonomy = json.loads((bank / "taxonomy.json").read_text(encoding="utf-8"))
    index = json.loads((bank / "viewer" / "index.json").read_text(encoding="utf-8"))
    questions = []
    for f in index["files"]:
        if "sample" in Path(f["path"]).name:
            continue  # BATCH_000_sample is an approval sample, not part of the bank until a reviewer approves it
        doc = json.loads((bank / "viewer" / f["path"]).resolve().read_text(encoding="utf-8"))
        stimuli = {s["stimulus_id"]: s for s in doc["stimuli"]}
        for q in doc["questions"]:
            q["_stimulus"] = stimuli.get(q.get("stimulus_id"))
            questions.append(q)
    return patterns, taxonomy, questions


def stage_name(exam_id: str, stage: str, patterns: dict) -> str:
    base = next(e["name"] for e in patterns["exams"] if e["exam_id"] == exam_id).split(" (")[0]
    return f"{base} {stage}"


def ensure_exam(db: Session, slug: str, name: str, stage: dict, publish: bool) -> tuple[Exam, bool]:
    exam = db.scalar(select(Exam).where(Exam.slug == slug))
    created = exam is None
    description = (f"{name} mock: {sum(s['questions'] for s in stage['sections'])} questions, "
                   f"{sum(s['max_marks'] for s in stage['sections'])} marks, {stage['duration_min']} minutes "
                   "with sectional timing, as in the official 2026 notification.")
    if created:
        exam = Exam(slug=slug, name=name, category="banking", status="published" if publish else "draft",
                    credits_required=1, description=description)
        db.add(exam)
        db.flush()
    elif publish and exam.status == "draft":
        exam.status = "published"
    if slug.endswith("-mains"):  # exams this importer owns
        exam.name, exam.description = name, description
    return exam, created


def ensure_topics(db: Session, exam: Exam, section: dict, taxonomy: dict) -> list[int]:
    """The bank's topics for this section's subjects; returns their IDs in taxonomy order."""
    existing = {(t.section_key, t.name): t for t in db.scalars(select(Topic).where(Topic.exam_id == exam.id))}
    ids = []
    for subj in taxonomy["subjects"]:
        if subj["subject"] not in section["subjects"]:
            continue
        share = SUBJECT_SHARE.get(subj["subject"], 1.0) if len(section["subjects"]) > 1 else 1.0
        for t in subj["topics"]:
            weight = round(100 * share * t["target"] / subj["target"], 3)
            topic = existing.get((section["section_key"], t["topic"]))
            if topic is None:
                topic = Topic(exam_id=exam.id, section_key=section["section_key"], name=t["topic"], weightage=weight)
                db.add(topic)
                db.flush()
            else:
                topic.weightage = weight
            ids.append(topic.id)
    return ids


def ensure_blueprint(db: Session, exam: Exam, stage: dict, topic_ids: dict[str, list[int]], mix: dict = MIX,
                     instructions: str = INSTRUCTIONS) -> int | None:
    """Activates a blueprint matching the official pattern; returns the new version, or None if already current.

    A section without duration_min has no sectional timer (one timer for the paper, as in NEET)."""
    sections = []
    for s in stage["sections"]:
        per_q = round(s["max_marks"] / s["questions"], 4)
        sections.append({"key": s["section_key"], "name": s["name"], "question_count": s["questions"],
                         "marks_per_question": per_q, "negative_marks": round(per_q * stage["negative_marking_fraction"], 4),
                         "question_types": {"single": s["questions"]},
                         **({"duration_min": s["duration_min"]} if s.get("duration_min") else {}),
                         "topic_ids": topic_ids[s["section_key"]]})
    current = None
    if exam.current_blueprint_version is not None:
        current = db.scalar(select(ExamBlueprint).where(ExamBlueprint.exam_id == exam.id,
                                                        ExamBlueprint.version == exam.current_blueprint_version))
    if current is not None and current.sections == sections and current.duration_min == stage["duration_min"] \
            and current.difficulty_mix == mix:
        return None
    languages = current.languages if current is not None else ["en"]
    topic_section = {t.id: t.section_key for t in db.scalars(select(Topic).where(Topic.exam_id == exam.id))}
    errors = bp.validate(sections, stage["duration_min"], mix, languages, topic_section)
    if errors:
        raise ValueError(f"{exam.slug}: blueprint invalid: {errors}")
    version = (db.scalar(select(func.max(ExamBlueprint.version)).where(ExamBlueprint.exam_id == exam.id)) or 0) + 1
    db.add(ExamBlueprint(exam_id=exam.id, version=version, sections=sections, duration_min=stage["duration_min"],
                         marking_scheme={"unanswered": 0}, difficulty_mix=mix, languages=languages,
                         calculator_allowed=False,
                         section_switching_allowed=not any("duration_min" in s for s in sections),
                         instructions=instructions))
    exam.current_blueprint_version = version
    return version


def explanation_text(q: dict) -> str:
    s = q["solution"]
    parts = [f"Concept: {s['concept']}", s["explanation"],
             "Steps:\n" + "\n".join(f"{i}. {step}" for i, step in enumerate(s["steps"], 1))]
    if s.get("why_others_wrong"):
        parts.append(f"Why the other options are wrong: {s['why_others_wrong']}")
    checks = q["verification"].get("fact_checks") or []
    if checks:
        parts.append("Sources:\n" + "\n".join(f"- {c['source_url']} (checked {c['checked_on']})" for c in checks))
    return "\n\n".join(parts)


def ensure_stimuli(db: Session, questions: list[dict]) -> dict[str, Stimulus]:
    """Stores every shared passage/table/chart/puzzle once (keyed by its bank ID) and returns bank_id -> row.
    Chart data is normalised into the shape the client draws."""
    wanted = {q["_stimulus"]["stimulus_id"]: q["_stimulus"] for q in questions if q.get("_stimulus")}
    have = {s.bank_id: s for s in db.scalars(select(Stimulus).where(Stimulus.bank_id.in_(list(wanted))))} \
        if wanted else {}
    for sid, s in wanted.items():
        fields = {"type": s["type"], "title": s["title"][:300], "content": s["content"],
                  "chart": question_sets.normalize_chart(s.get("chart_data")), "solution": s.get("solution") or ""}
        row = have.get(sid)
        if row is None:
            row = have[sid] = Stimulus(bank_id=sid, **fields)
            db.add(row)
        else:
            for k, v in fields.items():
                setattr(row, k, v)
    db.flush()
    return have


def question_fields(q: dict, status: str, stimulus: Stimulus | None = None) -> dict:
    """Question row fields. A set question keeps only its own stem and links to its stored `stimulus`; without a
    stored stimulus (older callers) the shared material is prepended to the text as before."""
    stim = q["_stimulus"]
    if stim is None or stimulus is not None:
        text = q["question_text"]
    else:
        text = f"{stim['title']}\n\n{stim['content']}\n\n{q['question_text']}"
    tags = q["verification"]["verified_by"]
    weak = "ai:independent-check" not in tags or "web:search-confirmed" in tags
    return {
        "subtopic": q["subtopic"], "type": "single", "difficulty": DIFFICULTY[q["difficulty"]], "status": status,
        "text": text, "options": q["options"], "correct_answer": {"value": q["correct_answer"]},
        "stimulus_id": stimulus.id if stimulus is not None else None,
        "set_position": q.get("set_position") if stimulus is not None else None,
        "explanation": explanation_text(q), "shortcut": q["solution"].get("shortcut") or "",
        "expected_time_sec": q["suggested_time_seconds"], "source": "bank",
        "verified_by": ("bank:" + ",".join(tags))[:80],
        # weaker-checked questions go to the human review sample (admin review queue)
        "sampled_for_review": status == "verified" and weak,
        "generation_meta": {"bank_id": q["question_id"], "bank_review_status": q["verification"]["review_status"],
                            "stimulus_id": q.get("stimulus_id"), "set_position": q.get("set_position"),
                            "current_affairs": q.get("current_affairs"), "verification": q["verification"],
                            "bank_exam_mappings": q["exam_mappings"]},
    }


def run(db: Session, bank: Path, status: str, publish: bool, dry_run: bool) -> dict:
    patterns, taxonomy, questions = load_bank(bank)
    stimuli_in = {q["_stimulus"]["stimulus_id"]: q["_stimulus"] for q in questions if q.get("_stimulus")}
    errors, warnings = question_sets.validate_bank(stimuli_in, questions)
    if errors:
        raise SystemExit("Bank has problems that would break questions on screen; fix them first:\n- "
                         + "\n- ".join(errors[:50]))
    report = {"exams_created": [], "blueprints_activated": {}, "questions": Counter(), "skipped": Counter(),
              "set_warnings": len(warnings)}
    stimuli = ensure_stimuli(db, questions)
    report["stimuli"] = len(stimuli)
    # (exam stage slug) -> (exam, {subject: (section_key, {topic name: topic id})})
    targets = {}
    for e in patterns["exams"]:
        for stage in e["stages"]:
            slug = f"{EXAM_SLUGS[e['exam_id']]}-{stage['stage'].lower()}"
            # name Mains like the app's existing Prelims exam ("IBPS PO Prelims" -> "IBPS PO Mains")
            prelims = db.scalar(select(Exam).where(Exam.slug == f"{EXAM_SLUGS[e['exam_id']]}-prelims"))
            name = prelims.name.replace("Prelims", stage["stage"]) if prelims else \
                stage_name(e["exam_id"], stage["stage"], patterns)
            exam, created = ensure_exam(db, slug, name, stage, publish)
            if created:
                report["exams_created"].append(slug)
            topic_ids = {s["section_key"]: ensure_topics(db, exam, s, taxonomy) for s in stage["sections"]}
            version = ensure_blueprint(db, exam, stage, topic_ids)
            if version:
                report["blueprints_activated"][slug] = version
            names = {t.id: t.name for t in db.scalars(select(Topic).where(Topic.exam_id == exam.id))}
            subjects = {}
            for s in stage["sections"]:
                for subj in s["subjects"]:
                    subjects[subj] = (s["section_key"], {names[i]: i for i in topic_ids[s["section_key"]]})
            targets[slug] = (exam, subjects)

    for slug, (exam, subjects) in targets.items():
        changed: list = []
        have = {}
        for row in db.scalars(select(Question).where(Question.exam_id == exam.id, Question.source == "bank")):
            have[(row.generation_meta or {}).get("bank_id")] = row
        for q in questions:
            if q["subject"] not in subjects:
                continue
            _, topic_by_name = subjects[q["subject"]]
            topic_id = topic_by_name.get(q["topic"])
            if topic_id is None:
                report["skipped"][f"no topic {q['topic']}"] += 1
                continue
            stim = stimuli.get(q.get("stimulus_id") or "")
            fields = question_fields(q, status, stim) | {"topic_id": topic_id}
            row = have.get(q["question_id"])
            if row is None:
                db.add(Question(exam_id=exam.id, **fields))
                report["questions"]["added"] += 1
            else:
                fields.pop("status")  # never undo an admin's approve/quarantine/reject on re-import
                if row.text != fields["text"] or row.options != fields["options"]:
                    # translations were made from the old text (e.g. with the passage pasted in): rebuild them
                    changed.append(row.id)
                for k, v in fields.items():
                    setattr(row, k, v)
                report["questions"]["updated"] += 1
        for i in range(0, len(changed), 1000):
            db.execute(delete(QuestionTranslation).where(QuestionTranslation.question_id.in_(changed[i:i + 1000])))
        report["questions"]["translations_reset"] += len(changed)
        db.flush()
        log.info("%s: bank questions in place", slug)
    if dry_run:
        db.rollback()
    else:
        db.commit()
    report["questions"] = dict(report["questions"])
    report["skipped"] = dict(report["skipped"])
    report["bank_questions"] = len(questions)
    return report


if __name__ == "__main__":
    from app.db import SessionLocal

    logging.basicConfig(level=logging.INFO)
    ap = argparse.ArgumentParser(description="Import the curated banking question bank into the catalog")
    ap.add_argument("--bank", type=Path, default=DEFAULT_BANK, help="docs/question-bank folder")
    ap.add_argument("--status", choices=["draft", "verified"], default="draft",
                    help="draft: wait for expert approval; verified: serve in mock tests now")
    ap.add_argument("--publish", action="store_true", help="publish newly created Mains exams")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    with SessionLocal() as s:
        print(json.dumps(run(s, args.bank, args.status, args.publish, args.dry_run), indent=2))
