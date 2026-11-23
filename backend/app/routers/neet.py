"""NEET (UG) syllabus-based tests. Every rule (coverage, topic eligibility, counts) is enforced here on the server;
the client only displays what these endpoints return."""

import uuid
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.deps import get_current_user
from app.core.errors import AppError
from app.core.ratelimit import hit
from app.db import get_db
from app.models import Attempt, User
from app.services import attempts as attempt_svc
from app.services import neet_syllabus as svc
from app.services import reports

router = APIRouter(prefix="/neet", tags=["neet"])


class ProgressIn(BaseModel):
    completed_topic_ids: list[int] = Field(default_factory=list, max_length=2000)
    year: int | None = Field(default=None, ge=2020, le=2100)  # the NEET exam year the student prepares for


class TestConfigIn(BaseModel):
    test_type: Literal["practice", "chapter", "full_mock"] = "practice"
    subjects: list[Literal["physics", "chemistry", "botany", "zoology"]] | None = None
    chapter_ids: list[int] | None = Field(default=None, max_length=200)
    topic_ids: list[int] | None = Field(default=None, max_length=2000)
    question_count: int | None = Field(default=None, ge=5, le=180)
    difficulty: Literal["easy", "medium", "hard", "mixed"] = "mixed"
    duration_min: int | None = Field(default=None, ge=5, le=180)
    use_completed_syllabus: bool = True
    year: int | None = Field(default=None, ge=2020, le=2100)  # syllabus year; default: the student's target year
    language: str = "en"


YearQ = Query(default=None, ge=2020, le=2100, description="NEET exam year, e.g. 2026 (current) or 2027 (upcoming)")


@router.get("/syllabus")
def syllabus(year: int | None = YearQ, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Official syllabus tree (subjects > chapters > topics) for an exam year, with completed topics marked."""
    return svc.syllabus_tree(db, svc.neet_exam(db), user, year)


@router.get("/syllabus/versions")
def syllabus_versions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """The year filter: every NEET exam year with a syllabus, tagged current / upcoming / previous."""
    return svc.versions_list(db, svc.neet_exam(db), user)


@router.get("/syllabus/version")
def syllabus_version(year: int | None = YearQ, db: Session = Depends(get_db)):
    """Which official syllabus is used for a year (default year if none), its source and whether it is official."""
    exam = svc.neet_exam(db)
    return svc.version_out(svc.version_for(db, exam, year), svc.all_versions(db, exam)) or {}


@router.get("/student/progress")
def get_progress(year: int | None = YearQ, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return svc.progress(db, user, svc.neet_exam(db), year)


@router.put("/student/progress")
def put_progress(body: ProgressIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Replaces the completed topics. Future tests use this; tests already started keep their snapshot."""
    return svc.set_progress(db, user, svc.neet_exam(db), body.completed_topic_ids, body.year)


@router.post("/exams/configure")
def configure(body: TestConfigIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Checks a test against the student's completed syllabus without starting it."""
    return svc.configure(db, user, svc.neet_exam(db), body.model_dump(exclude={"language"}))


@router.post("/exams/generate", status_code=201)
def generate(body: TestConfigIn, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Builds the paper strictly from allowed topics and starts it. 409 insufficient_questions instead of padding."""
    hit(f"neet_generate:{user.id}", 10, 60)
    exam = svc.neet_exam(db)
    a = svc.generate(db, user, exam, body.model_dump(exclude={"language"}), language=body.language)
    return attempt_svc.attempt_state(db, user, a.id) | {"config": a.config, "syllabus_snapshot": a.syllabus_snapshot}


def _neet_attempt(db: Session, user: User, exam_id: uuid.UUID) -> Attempt:
    a = db.get(Attempt, exam_id)
    if a is None or a.user_id != user.id or a.exam_id != svc.neet_exam(db).id:
        raise AppError(404, "not_found", "NEET test not found")
    return a


@router.get("/exams/history")
def history(limit: int = Query(default=50, ge=1, le=200), user: User = Depends(get_current_user),
            db: Session = Depends(get_db)):
    return {"items": svc.history(db, user, svc.neet_exam(db), limit)}


@router.get("/exams/{exam_id}")
def get_exam(exam_id: uuid.UUID, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """A NEET test (attempt): paper, timer and the config and syllabus snapshot it was generated with."""
    a = _neet_attempt(db, user, exam_id)
    return attempt_svc.attempt_state(db, user, a.id) | {"config": a.config, "syllabus_snapshot": a.syllabus_snapshot}


@router.post("/exams/{exam_id}/submit")
def submit(exam_id: uuid.UUID, response: Response, user: User = Depends(get_current_user),
           db: Session = Depends(get_db)):
    a = _neet_attempt(db, user, exam_id)
    done = attempt_svc.submit(db, user, a.id)
    r = reports.report_for_attempt(db, user, done.id)
    return {"attempt_id": done.id, "status": done.status, "score": done.score, "max_score": done.max_score,
            "percentile": done.percentile, "report_id": r.id, "report_status": r.status}
