"""Question sets: chart normalisation, bank validation, and papers that serve whole passage/DI/puzzle sets."""

import json
import uuid
from pathlib import Path

import pytest
from sqlalchemy import select

from app.models import Exam, ExamBlueprint, Question, Stimulus, Topic
from app.services import blueprints as bp
from app.services import papers
from app.services.question_sets import has_markdown_table, normalize_chart, table_problems, validate_bank

BANK = Path(__file__).resolve().parents[2] / "docs" / "question-bank"


# --- chart normalisation: every layout used in the bank becomes one drawable shape -------------------------------

@pytest.mark.parametrize("raw, kind, n", [
    ({"chart": "bar", "x": ["Jan", "Feb"], "series": [{"name": "Units", "values": [4, 5]}]}, "bar", 1),
    ({"chart": "bar", "x": ["A", "B"], "series": [{"name": "X", "values": [1, 2]}, {"name": "Y", "values": [3, 4]}]},
     "grouped_bar", 2),
    ({"chart_type": "line", "x": ["2021", "2022"], "unit": "rs_crore",
      "series": [{"name": "Disbursed", "values": [120, 150]}]}, "line", 1),
    ({"chart": "stacked_bar", "x": ["P", "Q"], "series": [{"name": "F", "values": [1, 2]},
                                                          {"name": "N", "values": [3, 4]}]}, "stacked_bar", 2),
])
def test_axis_charts_normalise(raw, kind, n):
    c = normalize_chart(raw)
    assert c["kind"] == kind and len(c["series"]) == n and len(c["x"]) == len(c["series"][0]["values"])


@pytest.mark.parametrize("raw, pies, total", [
    ({"chart": "pie", "unit": "degrees", "total_amount": 72000,
      "series": [{"name": "Rent", "value": 90}, {"name": "Food", "value": 270}]}, 1, 72000),
    ({"chart": "pie", "total": 3500, "unit": "percent",
      "slices": [{"label": "Sales", "value": 40}, {"label": "IT", "value": 60}]}, 1, 3500),
    ({"chart_type": "pie", "unit": "degrees", "total_rs_crore": 720, "labels": ["Roads", "Water"],
      "values": [180, 180]}, 1, 720),
    ({"chart": "two_pies", "pies": [{"title": "All", "total": 3600, "series": [{"name": "A", "value": 60},
                                                                              {"name": "B", "value": 40}]},
                                    {"title": "Girls", "total": 1500, "series": [{"name": "A", "value": 50},
                                                                                 {"name": "B", "value": 50}]}]},
     2, 3600),
    ({"chart": "pie_pair", "totals_lakh": {"2024": 40, "2025": 50},
      "series": [{"name": "2024", "slices": [{"label": "P", "value": 30}, {"label": "Q", "value": 70}]},
                 {"name": "2025", "slices": [{"label": "P", "value": 26}, {"label": "Q", "value": 74}]}]}, 2, 40),
    ({"chart_type": "two_pies", "labels": ["Day 1", "Day 2"], "all_visitors": {"total": 60000, "percent": [40, 60]},
      "women_visitors": {"total": 24000, "percent": [55, 45]}}, 2, 60000),
    ({"chart_type": "pie", "unit": "percent", "labels": ["PO", "Clerk"],
      "series": [{"name": "2025", "total": 3200, "values": [40, 60]},
                 {"name": "2026", "total": 4000, "values": [45, 55]}]}, 2, 3200),
])
def test_pie_layouts_normalise(raw, pies, total):
    c = normalize_chart(raw)
    assert c["kind"] == "pie" and len(c["pies"]) == pies and c["pies"][0]["total"] == total
    assert all(len(p["labels"]) == len(p["values"]) > 0 for p in c["pies"])


def test_table_only_data_and_bad_charts():
    assert normalize_chart({"columns": ["a", "b"], "rows": [["x", 1]]}) is None  # the Markdown table is shown
    assert normalize_chart(None) is None
    with pytest.raises(ValueError):
        normalize_chart({"chart": "bar", "x": ["A", "B"], "series": [{"name": "X", "values": [1]}]})
    with pytest.raises(ValueError):
        normalize_chart({"chart": "radar"})


def test_markdown_table_checks():
    good = "Intro\n\n| Branch | Deposits |\n|---|---:|\n| Pune | 400 |\n"
    assert has_markdown_table(good) and table_problems(good) == []
    broken = "| Letter | A | B |\n|---|---|---|\n| C | o | d | e |\n| 4 |\n"
    assert table_problems(broken)
    assert not has_markdown_table("Arrangement: 586 293 741")


# --- validation of the bank itself -------------------------------------------------------------------------------

def _q(qid, stim=None, pos=None, **kw):
    q = {"question_id": qid, "stimulus_id": stim, "set_position": pos, "question_text": "Find the value.",
         "options": [{"key": k, "text": t} for k, t in zip("ABCD", ("1", "2", "3", "4"))], "correct_answer": "B",
         "solution": {"explanation": "Because.", "steps": ["Step"]}}
    q.update(kw)
    return q


def test_validate_bank_flags_what_breaks_a_set_on_screen():
    stimuli = {
        "S1": {"stimulus_id": "S1", "type": "data_table", "title": "T", "content": "Study the following table: none"},
        "S2": {"stimulus_id": "S2", "type": "chart", "title": "C", "content": "A bar graph with no data at all."},
    }
    qs = [_q("Q1", "S1", 1), _q("Q2", "S1", 3), _q("Q3", "S1", 4), _q("Q4", "S2", 1), _q("Q5", "S2", 2),
          _q("Q6", "S2", 3), _q("Q7", correct_answer="E"), _q("Q8", "MISSING", 1)]
    errors, _ = validate_bank(stimuli, qs)
    text = "\n".join(errors)
    assert "S1: says 'table' but has no Markdown table" in text
    assert "S1: set positions" in text
    assert "S2: chart set has neither drawable chart_data nor a data table" in text
    assert "Q7: correct answer 'E' is not an option" in text
    assert "Q8: points to missing stimulus MISSING" in text


def test_real_banking_bank_has_no_set_errors():
    stimuli, questions = {}, []
    for f in sorted((BANK / "batches").glob("BATCH_[0-9][0-9][0-9].json")):  # not the approval sample
        doc = json.loads(f.read_text(encoding="utf-8"))
        stimuli.update({s["stimulus_id"]: s for s in doc.get("stimuli", [])})
        questions += doc["questions"]
    errors, _ = validate_bank(stimuli, questions)
    assert errors == []
    charts = [s for s in stimuli.values() if s["type"] == "chart"]
    assert charts and all(normalize_chart(s.get("chart_data")) or has_markdown_table(s["content"]) for s in charts)


# --- papers serve whole sets, in order, never split ---------------------------------------------------------------

def _exam_with_sets(db, set_sizes=(5, 4, 3), standalone=20, di_weight=1.0, count=12) -> Exam:
    exam = Exam(slug=f"sets-{uuid.uuid4().hex[:6]}", name="Set test", category="banking", status="published",
                credits_required=1)
    db.add(exam)
    db.flush()
    di = Topic(exam_id=exam.id, section_key="quant", name="Tabular DI", weightage=di_weight)
    pct = Topic(exam_id=exam.id, section_key="quant", name="Percentage", weightage=1.0)
    db.add_all([di, pct])
    db.flush()
    sections = [{"key": "quant", "name": "Quant", "question_count": count, "marks_per_question": 1,
                 "negative_marks": 0.25, "topic_ids": [di.id, pct.id]}]
    db.add(ExamBlueprint(exam_id=exam.id, version=1, sections=sections, duration_min=20,
                         difficulty_mix={"easy": 30, "medium": 40, "hard": 30}))
    exam.current_blueprint_version = 1
    opts = [{"key": k, "text": k} for k in "ABCD"]
    for n, size in enumerate(set_sizes):
        stim = Stimulus(bank_id=f"STIM_T_{exam.slug}_{n}", type="data_table", title=f"Set {n}",
                        content="| A | B |\n|---|---|\n| 1 | 2 |")
        db.add(stim)
        db.flush()
        for pos in range(1, size + 1):
            db.add(Question(exam_id=exam.id, topic_id=di.id, type="single", difficulty=("easy", "medium", "hard")[pos % 3],
                            status="verified", text=f"Set {n} Q{pos}", options=opts, correct_answer={"value": "A"},
                            source="bank", stimulus_id=stim.id, set_position=pos))
    for i in range(standalone):
        db.add(Question(exam_id=exam.id, topic_id=pct.id, type="single", difficulty=("easy", "medium", "hard")[i % 3],
                        status="verified", text=f"Percent {i}", options=opts, correct_answer={"value": "A"},
                        source="bank"))
    db.commit()
    return exam


def _assert_whole_sets_in_order(items, qs):
    by_stim: dict = {}
    for i in items:
        q = qs[i["question_id"]]
        if q.stimulus_id:
            by_stim.setdefault(q.stimulus_id, []).append((i["seq"], q.set_position))
    for stim_id, members in by_stim.items():
        total = sum(1 for q in qs.values() if q.stimulus_id == stim_id)
        assert len(members) == total, "a set was served partly"
        seqs = [s for s, _ in members]
        assert seqs == list(range(seqs[0], seqs[0] + len(seqs))), "set questions are not consecutive"
        assert [p for _, p in sorted(members)] == sorted(p for _, p in members), "set questions out of order"
    return by_stim


@pytest.mark.parametrize("seed", range(6))
def test_paper_serves_whole_sets_and_keeps_section_size(db, seed):
    exam = _exam_with_sets(db)
    paper = papers.assemble_paper(db, exam, allow_generate=False, seed=seed)
    db.commit()
    qs = {str(q.id): q for q in db.scalars(select(Question).where(Question.exam_id == exam.id))}
    assert len(paper.items) == 12 and [i["seq"] for i in paper.items] == list(range(1, 13))
    by_stim = _assert_whole_sets_in_order(paper.items, qs)
    assert by_stim, "the DI topic should be filled with at least one complete set"
    b = papers.current_blueprint(db, exam)
    assert bp.check_paper(b.sections, b.difficulty_mix, paper.items, qs) == []


def test_set_with_a_pulled_question_is_never_served_partly(db):
    exam = _exam_with_sets(db, set_sizes=(5,), standalone=20)
    member = db.scalar(select(Question).where(Question.exam_id == exam.id, Question.set_position == 2))
    member.status = "quarantined"
    db.commit()
    paper = papers.assemble_paper(db, exam, allow_generate=False, seed=3)
    served = {i["question_id"] for i in paper.items}
    set_ids = {str(q.id) for q in db.scalars(select(Question).where(Question.stimulus_id == member.stimulus_id))}
    assert not served & set_ids and len(paper.items) == 12


def test_exams_without_sets_keep_the_exact_difficulty_mix(db, catalog_seeded):
    exam = db.get(Exam, catalog_seeded["mini-mock-general-aptitude"])
    b = papers.current_blueprint(db, exam)
    p = papers.assemble_paper(db, exam, seed=2)
    db.commit()
    qs = {str(q.id): q for q in db.scalars(select(Question))}
    assert bp.check_paper(b.sections, b.difficulty_mix, p.items, qs) == []
    assert not any(qs[i["question_id"]].stimulus_id for i in p.items)
