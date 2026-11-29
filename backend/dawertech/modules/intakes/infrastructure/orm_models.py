from datetime import datetime, timezone

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from dawertech.modules.auth.infrastructure.orm_models import UserORM
from dawertech.modules.devices.infrastructure.orm_models import DeviceORM
from dawertech.modules.inventory.infrastructure.orm_models import MovementORM, PartORM
from dawertech.shared.infrastructure.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class WorkshopSettingsORM(Base):
    __tablename__ = "workshop_settings"
    __table_args__ = (CheckConstraint("default_review_fee_cents >= 0"),)

    id: Mapped[int] = mapped_column(primary_key=True, default=1)
    shop_name: Mapped[str] = mapped_column(String(120), nullable=False, default="DawerTech")
    shop_ruc: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    shop_address: Mapped[str] = mapped_column(String(200), nullable=False, default="")
    shop_phone: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    receipt_footer: Mapped[str] = mapped_column(
        String(400),
        nullable=False,
        default="Para retirar el equipo es obligatorio presentar la cédula del titular.",
    )
    default_review_fee_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=500)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class IntakePresetORM(Base):
    __tablename__ = "intake_presets"
    __table_args__ = (CheckConstraint("labor_cents >= 0"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False, unique=True, index=True)
    default_issue: Mapped[str] = mapped_column(String(300), nullable=False, default="")
    labor_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    initial_status: Mapped[str] = mapped_column(String(24), nullable=False, default="in_repair")
    suggested_category: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    suggested_part_id: Mapped[int | None] = mapped_column(ForeignKey("parts.id", ondelete="SET NULL"), nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    suggested_part: Mapped[PartORM | None] = relationship()


class ServiceIntakeORM(Base):
    __tablename__ = "service_intakes"
    __table_args__ = (
        CheckConstraint("labor_cents >= 0"),
        CheckConstraint("review_fee_cents >= 0"),
        CheckConstraint("advance_cents >= 0"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(24), nullable=False, unique=True, index=True)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="in_review", index=True)
    billing_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="repair")

    device_id: Mapped[int | None] = mapped_column(ForeignKey("devices.id", ondelete="SET NULL"), nullable=True)
    device_label: Mapped[str] = mapped_column(String(180), nullable=False)
    device_color: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    device_imei: Mapped[str] = mapped_column(String(40), nullable=False, default="")
    device_passcode: Mapped[str] = mapped_column(String(300), nullable=False, default="")

    customer_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    customer_id_number: Mapped[str] = mapped_column(String(32), nullable=False, default="")
    customer_phone: Mapped[str] = mapped_column(String(40), nullable=False, default="")

    customer_issue: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    technical_notes: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    estimated_pickup_note: Mapped[str] = mapped_column(String(80), nullable=False, default="")
    preset_id: Mapped[int | None] = mapped_column(ForeignKey("intake_presets.id", ondelete="SET NULL"), nullable=True)

    labor_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    review_fee_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    advance_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    pickup_by_third_party: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    pickup_person_name: Mapped[str] = mapped_column(String(120), nullable=False, default="")
    pickup_notes: Mapped[str] = mapped_column(String(255), nullable=False, default="")

    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    device: Mapped[DeviceORM | None] = relationship()
    preset: Mapped[IntakePresetORM | None] = relationship()
    created_by: Mapped[UserORM] = relationship()
    parts: Mapped[list["IntakePartORM"]] = relationship(
        back_populates="intake",
        cascade="all, delete-orphan",
        order_by="IntakePartORM.id.asc()",
        lazy="selectin",
    )
    photos: Mapped[list["IntakePhotoORM"]] = relationship(
        back_populates="intake",
        cascade="all, delete-orphan",
        order_by="IntakePhotoORM.id.asc()",
        lazy="selectin",
    )


class IntakePartORM(Base):
    __tablename__ = "intake_parts"
    __table_args__ = (
        CheckConstraint("quantity > 0"),
        CheckConstraint("unit_price_cents >= 0"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    intake_id: Mapped[int] = mapped_column(ForeignKey("service_intakes.id", ondelete="CASCADE"), nullable=False, index=True)
    part_id: Mapped[int] = mapped_column(ForeignKey("parts.id", ondelete="RESTRICT"), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price_cents: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    exit_movement_id: Mapped[int | None] = mapped_column(ForeignKey("movements.id", ondelete="SET NULL"), nullable=True)
    return_movement_id: Mapped[int | None] = mapped_column(ForeignKey("movements.id", ondelete="SET NULL"), nullable=True)
    released_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    intake: Mapped[ServiceIntakeORM] = relationship(back_populates="parts")
    part: Mapped[PartORM] = relationship(lazy="selectin")
    exit_movement: Mapped[MovementORM | None] = relationship(foreign_keys=[exit_movement_id])
    return_movement: Mapped[MovementORM | None] = relationship(foreign_keys=[return_movement_id])


class IntakePhotoORM(Base):
    __tablename__ = "intake_photos"

    id: Mapped[int] = mapped_column(primary_key=True)
    intake_id: Mapped[int] = mapped_column(ForeignKey("service_intakes.id", ondelete="CASCADE"), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(20), nullable=False, default="evidence")
    image_name: Mapped[str] = mapped_column(String(80), nullable=False)
    caption: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    intake: Mapped[ServiceIntakeORM] = relationship(back_populates="photos")
