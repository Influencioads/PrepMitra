"""Official exam syllabus (versions and topics below the chapter) and each student's syllabus coverage.

Mapping to the syllabus hierarchy: subject = Topic.section_key (physics, chemistry, botany, zoology), chapter =
Topic (one per NMC unit/chapter, with its Chemistry branch), topic = SyllabusSubtopic. Questions point to both
their chapter (topic_id) and their syllabus topic (subtopic_id).
"""

import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, Date, ForeignKey, Integer, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base, TimestampMixin, TZDateTime, utcnow


class SyllabusVersion(TimestampMixin, Base):
    """Which official syllabus an exam follows, where it came from and how sure we are."""

    __tablename__ = "syllabus_versions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    exam_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("exams.id", ondelete="CASCADE"), index=True)
    label: Mapped[str] = mapped_column(String(200))  # e.g. "NMC Syllabus for NEET (UG)-2026"
    applies_to: Mapped[str] = mapped_column(String(40))  # e.g. "NEET (UG) 2027"
    # official: published for `applies_to`; provisional: the latest official syllabus, used until it is
    status: Mapped[str] = mapped_column(String(20))
    source_url: Mapped[str] = mapped_column(Text)
    notification_date: Mapped[date | None] = mapped_column(Date)
    academic_year: Mapped[str | None] = mapped_column(String(20))
    verified_on: Mapped[date | None] = mapped_column(Date)
    note: Mapped[str] = mapped_column(Text, default="")
    is_current: Mapped[bool] = mapped_column(Boolean, default=True)


class SyllabusSubtopic(Base):
    """A syllabus topic inside a chapter (e.g. "Projectile motion" in Kinematics)."""

    __tablename__ = "syllabus_subtopics"
    __table_args__ = (UniqueConstraint("topic_id", "name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    topic_id: Mapped[int] = mapped_column(ForeignKey("topics.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(200))
    position: Mapped[int] = mapped_column(Integer, default=0)
    # False when the official syllabus drops it: questions mapped here are never served.
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class StudentCompletedTopic(Base):
    """A syllabus topic the student has marked as completed (studied)."""

    __tablename__ = "student_completed_topics"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    subtopic_id: Mapped[int] = mapped_column(ForeignKey("syllabus_subtopics.id", ondelete="CASCADE"),
                                             primary_key=True, index=True)
    completed_at: Mapped[datetime] = mapped_column(TZDateTime, default=utcnow)


class StudentSyllabusProgress(Base):
    """One row per student and exam: when the coverage was last saved and against which syllabus version."""

    __tablename__ = "student_syllabus_progress"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    exam_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("exams.id", ondelete="CASCADE"), primary_key=True)
    syllabus_version_id: Mapped[int | None] = mapped_column(ForeignKey("syllabus_versions.id", ondelete="SET NULL"))
    updated_at: Mapped[datetime] = mapped_column(TZDateTime, default=utcnow)
