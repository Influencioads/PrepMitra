"""Question sets: shared stimuli (passage, DI table/chart, caselet, puzzle) linked from questions.

Backward compatible: new table plus two nullable columns on questions; existing rows keep working unchanged until
the bank import links them.

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-21

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = '0006'
down_revision: Union[str, Sequence[str], None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSONB = postgresql.JSONB(astext_type=sa.Text())
TS = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table('stimuli',
    sa.Column('id', sa.Uuid(), nullable=False),
    sa.Column('bank_id', sa.String(length=40), nullable=False),
    sa.Column('type', sa.String(length=20), nullable=False),
    sa.Column('title', sa.String(length=300), nullable=False),
    sa.Column('content', sa.Text(), nullable=False),
    sa.Column('chart', JSONB, nullable=True),
    sa.Column('solution', sa.Text(), nullable=False, server_default=''),
    sa.Column('created_at', TS, server_default=sa.text('now()'), nullable=False),
    sa.Column('updated_at', TS, server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('bank_id'),
    )
    op.add_column('questions', sa.Column('stimulus_id', sa.Uuid(), nullable=True))
    op.add_column('questions', sa.Column('set_position', sa.Integer(), nullable=True))
    op.create_foreign_key('fk_questions_stimulus_id', 'questions', 'stimuli', ['stimulus_id'], ['id'],
                          ondelete='SET NULL')
    op.create_index('ix_questions_stimulus_id', 'questions', ['stimulus_id'])


def downgrade() -> None:
    op.drop_index('ix_questions_stimulus_id', table_name='questions')
    op.drop_constraint('fk_questions_stimulus_id', 'questions', type_='foreignkey')
    op.drop_column('questions', 'set_position')
    op.drop_column('questions', 'stimulus_id')
    op.drop_table('stimuli')
