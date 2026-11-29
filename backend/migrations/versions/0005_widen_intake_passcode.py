"""Widen service_intakes.device_passcode to hold authenticated Fernet ciphertext."""

import sqlalchemy as sa
from alembic import op

revision = "0005_widen_intake_passcode"
down_revision = "0004_workshop_intakes"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    if "service_intakes" not in inspector.get_table_names():
        return
    with op.batch_alter_table("service_intakes") as batch_op:
        batch_op.alter_column(
            "device_passcode",
            existing_type=sa.String(80),
            type_=sa.String(300),
            existing_nullable=False,
        )


def downgrade():
    with op.batch_alter_table("service_intakes") as batch_op:
        batch_op.alter_column(
            "device_passcode",
            existing_type=sa.String(300),
            type_=sa.String(80),
            existing_nullable=False,
        )
