"""Syllabus coverage: syllabus versions, syllabus topics under chapters, student coverage, per-attempt test config and
syllabus snapshot.

Backward compatible: new tables, and nullable or defaulted columns on topics, questions and attempts. Existing
exams, papers and attempts work unchanged; the NEET import fills the new syllabus data.

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-23

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0007'
down_revision: Union[str, Sequence[str], None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSONB = postgresql.JSONB(astext_type=sa.Text())
TS = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table('syllabus_versions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('exam_id', sa.Uuid(), nullable=False),
    sa.Column('label', sa.String(length=200), nullable=False),
    sa.Column('applies_to', sa.String(length=40), nullable=False),
    sa.Column('status', sa.String(length=20), nullable=False),
    sa.Column('source_url', sa.Text(), nullable=False),
    sa.Column('notification_date', sa.Date(), nullable=True),
    sa.Column('academic_year', sa.String(length=20), nullable=True),
    sa.Column('verified_on', sa.Date(), nullable=True),
    sa.Column('note', sa.Text(), nullable=False, server_default=''),
    sa.Column('is_current', sa.Boolean(), nullable=False, server_default=sa.true()),
    sa.Column('created_at', TS, server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', TS, server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['exam_id'], ['exams.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_syllabus_versions_exam_id', 'syllabus_versions', ['exam_id'])

    op.add_column('topics', sa.Column('unit_code', sa.String(length=40), nullable=True))
    op.add_column('topics', sa.Column('branch', sa.String(length=40), nullable=True))
    op.add_column('topics', sa.Column('position', sa.Integer(), nullable=True))
    op.add_column('topics', sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()))

    op.create_table('syllabus_subtopics',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('topic_id', sa.Integer(), nullable=False),
    sa.Column('name', sa.String(length=200), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
    sa.ForeignKeyConstraint(['topic_id'], ['topics.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('topic_id', 'name'),
    )
    op.create_index('ix_syllabus_subtopics_topic_id', 'syllabus_subtopics', ['topic_id'])

    op.add_column('questions', sa.Column('subtopic_id', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_questions_subtopic_id', 'questions', 'syllabus_subtopics', ['subtopic_id'], ['id'],
                          ondelete='SET NULL')
    op.create_index('ix_questions_subtopic_id', 'questions', ['subtopic_id'])

    op.create_table('student_completed_topics',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('subtopic_id', sa.Integer(), nullable=False),
    sa.Column('completed_at', TS, server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['subtopic_id'], ['syllabus_subtopics.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('user_id', 'subtopic_id'),
    )
    op.create_index('ix_student_completed_topics_subtopic_id', 'student_completed_topics', ['subtopic_id'])

    op.create_table('student_syllabus_progress',
    sa.Column('user_id', sa.Uuid(), nullable=False),
    sa.Column('exam_id', sa.Uuid(), nullable=False),
    sa.Column('syllabus_version_id', sa.Integer(), nullable=True),
    sa.Column('updated_at', TS, server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['exam_id'], ['exams.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['syllabus_version_id'], ['syllabus_versions.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('user_id', 'exam_id'),
    )

    op.add_column('attempts', sa.Column('config', JSONB, nullable=True))
    op.add_column('attempts', sa.Column('syllabus_snapshot', JSONB, nullable=True))


def downgrade() -> None:
    op.drop_column('attempts', 'syllabus_snapshot')
    op.drop_column('attempts', 'config')
    op.drop_table('student_syllabus_progress')
    op.drop_index('ix_student_completed_topics_subtopic_id', table_name='student_completed_topics')
    op.drop_table('student_completed_topics')
    op.drop_index('ix_questions_subtopic_id', table_name='questions')
    op.drop_constraint('fk_questions_subtopic_id', 'questions', type_='foreignkey')
    op.drop_column('questions', 'subtopic_id')
    op.drop_index('ix_syllabus_subtopics_topic_id', table_name='syllabus_subtopics')
    op.drop_table('syllabus_subtopics')
    op.drop_column('topics', 'active')
    op.drop_column('topics', 'position')
    op.drop_column('topics', 'branch')
    op.drop_column('topics', 'unit_code')
    op.drop_index('ix_syllabus_versions_exam_id', table_name='syllabus_versions')
    op.drop_table('syllabus_versions')
