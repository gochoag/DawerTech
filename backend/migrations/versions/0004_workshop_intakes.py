"""Add workshop service intakes, parts usage, photos, quick presets and receipt settings."""

import sqlalchemy as sa
from alembic import op

revision = "0004_workshop_intakes"
down_revision = "0003_catalog_and_device_image"
branch_labels = None
depends_on = None


def upgrade():
    inspector = sa.inspect(op.get_bind())
    tables = set(inspector.get_table_names())

    if "workshop_settings" not in tables:
        op.create_table(
            "workshop_settings",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("shop_name", sa.String(120), nullable=False, server_default="DawerTech"),
            sa.Column("shop_ruc", sa.String(32), nullable=False, server_default=""),
            sa.Column("shop_address", sa.String(200), nullable=False, server_default=""),
            sa.Column("shop_phone", sa.String(40), nullable=False, server_default=""),
            sa.Column(
                "receipt_footer",
                sa.String(400),
                nullable=False,
                server_default="Para retirar el equipo es obligatorio presentar la cédula del titular.",
            ),
            sa.Column("default_review_fee_cents", sa.Integer(), nullable=False, server_default="500"),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("default_review_fee_cents >= 0"),
        )

    if "intake_presets" not in tables:
        op.create_table(
            "intake_presets",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("name", sa.String(80), nullable=False),
            sa.Column("default_issue", sa.String(300), nullable=False, server_default=""),
            sa.Column("labor_cents", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("initial_status", sa.String(24), nullable=False, server_default="in_repair"),
            sa.Column("suggested_category", sa.String(80), nullable=False, server_default=""),
            sa.Column("suggested_part_id", sa.Integer(), sa.ForeignKey("parts.id", ondelete="SET NULL"), nullable=True),
            sa.Column("active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("labor_cents >= 0"),
        )
        op.create_index("ix_intake_presets_name", "intake_presets", ["name"], unique=True)

    if "service_intakes" not in tables:
        op.create_table(
            "service_intakes",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("code", sa.String(24), nullable=False),
            sa.Column("status", sa.String(24), nullable=False, server_default="in_review"),
            sa.Column("billing_mode", sa.String(20), nullable=False, server_default="repair"),
            sa.Column("device_id", sa.Integer(), sa.ForeignKey("devices.id", ondelete="SET NULL"), nullable=True),
            sa.Column("device_label", sa.String(180), nullable=False),
            sa.Column("device_color", sa.String(40), nullable=False, server_default=""),
            sa.Column("device_imei", sa.String(40), nullable=False, server_default=""),
            sa.Column("device_passcode", sa.String(80), nullable=False, server_default=""),
            sa.Column("customer_name", sa.String(120), nullable=False, server_default=""),
            sa.Column("customer_id_number", sa.String(32), nullable=False, server_default=""),
            sa.Column("customer_phone", sa.String(40), nullable=False, server_default=""),
            sa.Column("customer_issue", sa.String(500), nullable=False, server_default=""),
            sa.Column("technical_notes", sa.String(500), nullable=False, server_default=""),
            sa.Column("estimated_pickup_note", sa.String(80), nullable=False, server_default=""),
            sa.Column("preset_id", sa.Integer(), sa.ForeignKey("intake_presets.id", ondelete="SET NULL"), nullable=True),
            sa.Column("labor_cents", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("review_fee_cents", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("advance_cents", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("pickup_by_third_party", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("pickup_person_name", sa.String(120), nullable=False, server_default=""),
            sa.Column("pickup_notes", sa.String(255), nullable=False, server_default=""),
            sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
            sa.CheckConstraint("labor_cents >= 0"),
            sa.CheckConstraint("review_fee_cents >= 0"),
            sa.CheckConstraint("advance_cents >= 0"),
        )
        op.create_index("ix_service_intakes_code", "service_intakes", ["code"], unique=True)
        op.create_index("ix_service_intakes_status", "service_intakes", ["status"])
        op.create_index("ix_service_intakes_created_at", "service_intakes", ["created_at"])

    if "intake_parts" not in tables:
        op.create_table(
            "intake_parts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("intake_id", sa.Integer(), sa.ForeignKey("service_intakes.id", ondelete="CASCADE"), nullable=False),
            sa.Column("part_id", sa.Integer(), sa.ForeignKey("parts.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("quantity", sa.Integer(), nullable=False),
            sa.Column("unit_price_cents", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("exit_movement_id", sa.Integer(), sa.ForeignKey("movements.id", ondelete="SET NULL"), nullable=True),
            sa.Column("return_movement_id", sa.Integer(), sa.ForeignKey("movements.id", ondelete="SET NULL"), nullable=True),
            sa.Column("released_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("quantity > 0"),
            sa.CheckConstraint("unit_price_cents >= 0"),
        )
        op.create_index("ix_intake_parts_intake_id", "intake_parts", ["intake_id"])

    if "intake_photos" not in tables:
        op.create_table(
            "intake_photos",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("intake_id", sa.Integer(), sa.ForeignKey("service_intakes.id", ondelete="CASCADE"), nullable=False),
            sa.Column("kind", sa.String(20), nullable=False, server_default="evidence"),
            sa.Column("image_name", sa.String(80), nullable=False),
            sa.Column("caption", sa.String(160), nullable=False, server_default=""),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_intake_photos_intake_id", "intake_photos", ["intake_id"])


def downgrade():
    op.drop_table("intake_photos")
    op.drop_table("intake_parts")
    op.drop_table("service_intakes")
    op.drop_table("intake_presets")
    op.drop_table("workshop_settings")
