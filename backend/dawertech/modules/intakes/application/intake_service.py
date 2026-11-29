from datetime import timedelta
import time
import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from dawertech.modules.devices.infrastructure.orm_models import DeviceORM
from dawertech.modules.intakes.infrastructure.orm_models import (
    IntakePartORM,
    IntakePhotoORM,
    IntakePresetORM,
    ServiceIntakeORM,
    WorkshopSettingsORM,
    utc_now,
)
from dawertech.modules.inventory.application.movements_use_case import register_movement
from dawertech.modules.inventory.infrastructure.orm_models import MovementORM, PartORM
from dawertech.modules.inventory.infrastructure.sqlalchemy_repositories import SqlAlchemySparePartRepository
from dawertech.shared.domain.exceptions import ApiProblem, InventoryRuleError
from dawertech.shared.infrastructure.crypto import decrypt_sensitive, encrypt_sensitive

VALID_STATUSES = ("in_review", "in_repair", "ready", "delivered")
PRESET_INITIAL_STATUSES = ("in_review", "in_repair")
VALID_BILLING_MODES = ("repair", "review_only")
VALID_PHOTO_KINDS = ("id_card", "evidence", "pickup_id")
SENSITIVE_RETENTION_DAYS = 90
_LAST_AUTO_PURGE_AT = 0.0


def format_device_label(brand: str, name: str) -> str:
    clean_brand = (brand or "").strip()
    clean_name = (name or "").strip()
    if not clean_brand:
        return clean_name
    if clean_name.lower().startswith(clean_brand.lower()):
        return clean_name
    return f"{clean_brand} {clean_name}".strip()


def compute_intake_totals(
    *,
    billing_mode: str,
    labor_cents: int,
    review_fee_cents: int,
    advance_cents: int,
    parts_total_cents: int,
) -> dict[str, int]:
    # Si el cliente rechaza (review_only), solo se cobra revisión; si repara, nunca se cobra revisión.
    if billing_mode == "review_only":
        total_cents = max(0, review_fee_cents)
    else:
        total_cents = max(0, labor_cents) + max(0, parts_total_cents)

    advance = max(0, advance_cents)
    return {
        "parts_total_cents": max(0, parts_total_cents),
        "total_cents": total_cents,
        "balance_due_cents": max(0, total_cents - advance),
        "refund_due_cents": max(0, advance - total_cents),
    }


def get_or_create_workshop_settings(session: Session) -> WorkshopSettingsORM:
    settings = session.get(WorkshopSettingsORM, 1)
    if not settings:
        settings = WorkshopSettingsORM(id=1)
        session.add(settings)
        session.flush()
    return settings


def settings_data(settings: WorkshopSettingsORM) -> dict:
    return {
        "shop_name": settings.shop_name,
        "shop_ruc": settings.shop_ruc,
        "shop_address": settings.shop_address,
        "shop_phone": settings.shop_phone,
        "receipt_footer": settings.receipt_footer,
        "default_review_fee_cents": settings.default_review_fee_cents,
        "updated_at": settings.updated_at.isoformat(),
    }


def preset_data(preset: IntakePresetORM, part_stock: int | None = None) -> dict:
    part = preset.suggested_part
    return {
        "id": preset.id,
        "name": preset.name,
        "default_issue": preset.default_issue,
        "labor_cents": preset.labor_cents,
        "initial_status": preset.initial_status,
        "suggested_category": preset.suggested_category,
        "suggested_part_id": preset.suggested_part_id,
        "suggested_part": (
            {
                "id": part.id,
                "sku": part.sku,
                "name": part.name,
                "sale_cents": part.sale_cents,
                "stock": part_stock if part_stock is not None else 0,
            }
            if part and not part.archived
            else None
        ),
        "active": preset.active,
        "sort_order": preset.sort_order,
    }


def intake_part_data(item: IntakePartORM) -> dict:
    return {
        "id": item.id,
        "part_id": item.part_id,
        "part_sku": item.part.sku if item.part else "",
        "part_name": item.part.name if item.part else "",
        "part_variant": item.part.variant if item.part else "",
        "quantity": item.quantity,
        "unit_price_cents": item.unit_price_cents,
        "subtotal_cents": item.quantity * item.unit_price_cents,
        "released_at": item.released_at.isoformat() if item.released_at else None,
        "created_at": item.created_at.isoformat(),
    }


def intake_photo_data(photo: IntakePhotoORM) -> dict:
    return {
        "id": photo.id,
        "intake_id": photo.intake_id,
        "kind": photo.kind,
        "caption": photo.caption,
        "created_at": photo.created_at.isoformat(),
    }


def intake_data(intake: ServiceIntakeORM, *, include_details: bool = True) -> dict:
    active_parts = [item for item in intake.parts if item.released_at is None]
    parts_total_cents = sum(item.quantity * item.unit_price_cents for item in active_parts)
    totals = compute_intake_totals(
        billing_mode=intake.billing_mode,
        labor_cents=intake.labor_cents,
        review_fee_cents=intake.review_fee_cents,
        advance_cents=intake.advance_cents,
        parts_total_cents=parts_total_cents,
    )
    id_photos = [photo for photo in intake.photos if photo.kind == "id_card"]
    evidence_photos = [photo for photo in intake.photos if photo.kind == "evidence"]
    pickup_photos = [photo for photo in intake.photos if photo.kind == "pickup_id"]

    payload = {
        "id": intake.id,
        "code": intake.code,
        "status": intake.status,
        "billing_mode": intake.billing_mode,
        "device_id": intake.device_id,
        "device_label": intake.device_label,
        "device_color": intake.device_color,
        "device_imei": intake.device_imei,
        "device_passcode": decrypt_sensitive(intake.device_passcode),
        "customer_name": intake.customer_name,
        "customer_id_number": intake.customer_id_number,
        "customer_phone": intake.customer_phone,
        "customer_issue": intake.customer_issue,
        "technical_notes": intake.technical_notes,
        "estimated_pickup_note": intake.estimated_pickup_note,
        "preset_id": intake.preset_id,
        "labor_cents": intake.labor_cents,
        "review_fee_cents": intake.review_fee_cents,
        "advance_cents": intake.advance_cents,
        **totals,
        "pickup_by_third_party": intake.pickup_by_third_party,
        "pickup_person_name": intake.pickup_person_name,
        "pickup_notes": intake.pickup_notes,
        "active_parts_count": len(active_parts),
        "id_photo_id": id_photos[0].id if id_photos else None,
        "id_photo_ids": [photo.id for photo in id_photos],
        "evidence_photo_ids": [photo.id for photo in evidence_photos],
        "evidence_count": len(evidence_photos),
        "id_photo_count": len(id_photos),
        "pickup_photo_count": len(pickup_photos),
        "created_at": intake.created_at.isoformat(),
        "updated_at": intake.updated_at.isoformat(),
        "delivered_at": intake.delivered_at.isoformat() if intake.delivered_at else None,
    }
    if include_details:
        payload["parts"] = [intake_part_data(item) for item in intake.parts]
        payload["photos"] = [intake_photo_data(photo) for photo in intake.photos]
    return payload


def _return_part_stock(session: Session, item: IntakePartORM, intake: ServiceIntakeORM, user_id: int, reason: str) -> None:
    if item.released_at is not None:
        return
    try:
        movement, _ = register_movement(
            session,
            part_id=item.part_id,
            user_id=user_id,
            kind="entry",
            reason=reason,
            quantity=item.quantity,
            target_stock=None,
            unit_price_cents=item.part.purchase_cents if item.part else 0,
        )
    except InventoryRuleError:
        # Si el repuesto fue archivado después de asignarse, igual restauramos la existencia en kardex.
        part = session.get(PartORM, item.part_id, with_for_update=True)
        movement = MovementORM(
            part_id=item.part_id,
            user_id=user_id,
            kind="entry",
            quantity_delta=item.quantity,
            reason=reason,
            unit_price_cents=part.purchase_cents if part else 0,
        )
        session.add(movement)
        session.flush()
    item.return_movement_id = movement.id
    item.released_at = utc_now()


def release_intake_parts(session: Session, intake: ServiceIntakeORM, *, user_id: int, reason: str) -> int:
    released = 0
    for item in intake.parts:
        if item.released_at is None:
            _return_part_stock(session, item, intake, user_id, reason)
            released += 1
    return released


def add_part_to_intake(
    session: Session,
    intake: ServiceIntakeORM,
    *,
    user_id: int,
    part_id: int,
    quantity: int,
    unit_price_cents: int | None,
) -> IntakePartORM:
    if intake.status == "delivered":
        raise ApiProblem("intake_delivered", "Reabre el ingreso antes de agregar repuestos.", 409)
    if intake.billing_mode == "review_only":
        raise ApiProblem("review_only_mode", "Este ingreso está marcado como solo revisión. Cambia a reparación para asignar repuestos.", 409)

    try:
        movement, _ = register_movement(
            session,
            part_id=part_id,
            user_id=user_id,
            kind="exit",
            reason=f"Uso en ingreso {intake.code}",
            quantity=quantity,
            target_stock=None,
            unit_price_cents=unit_price_cents,
        )
    except InventoryRuleError as error:
        raise ApiProblem(error.code, error.message, error.status) from error

    item = IntakePartORM(
        intake_id=intake.id,
        part_id=part_id,
        quantity=quantity,
        unit_price_cents=movement.unit_price_cents or 0,
        exit_movement_id=movement.id,
    )
    session.add(item)
    intake.updated_at = utc_now()
    session.flush()
    session.refresh(intake, attribute_names=["parts"])
    return item


def remove_part_from_intake(session: Session, intake: ServiceIntakeORM, item_id: int, *, user_id: int) -> None:
    if intake.status == "delivered":
        raise ApiProblem("intake_delivered", "Reabre el ingreso antes de quitar repuestos.", 409)
    item = next((entry for entry in intake.parts if entry.id == item_id), None)
    if not item:
        raise ApiProblem("not_found", "Repuesto no encontrado en este ingreso", 404)
    if item.released_at is None:
        _return_part_stock(session, item, intake, user_id, f"Devolución ingreso {intake.code}")
        intake.updated_at = utc_now()
        session.flush()


def create_intake(
    session: Session,
    *,
    user_id: int,
    device_id: int | None,
    device_label: str,
    device_color: str,
    device_imei: str,
    device_passcode: str,
    customer_name: str,
    customer_id_number: str,
    customer_phone: str,
    customer_issue: str,
    technical_notes: str,
    estimated_pickup_note: str,
    preset_id: int | None,
    status: str,
    labor_cents: int,
    review_fee_cents: int | None,
    advance_cents: int,
    initial_parts: list[dict] | None = None,
) -> ServiceIntakeORM:
    if status not in VALID_STATUSES or status == "delivered":
        raise ApiProblem("invalid_status", "Estado inicial no válido para un nuevo ingreso")

    resolved_label = device_label.strip()
    if device_id is not None:
        device = session.get(DeviceORM, device_id)
        if not device:
            raise ApiProblem("not_found", "El modelo de celular seleccionado no existe", 404)
        if not resolved_label:
            resolved_label = format_device_label(device.brand, device.name)
    if not resolved_label:
        raise ApiProblem("invalid_field", "Indica el modelo del celular")

    if preset_id is not None and not session.get(IntakePresetORM, preset_id):
        preset_id = None

    settings = get_or_create_workshop_settings(session)
    resolved_review_fee = settings.default_review_fee_cents if review_fee_cents is None else review_fee_cents

    now = utc_now()
    intake = ServiceIntakeORM(
        code=f"TMP-{uuid.uuid4().hex[:12]}",
        status=status,
        billing_mode="repair",
        device_id=device_id,
        device_label=resolved_label,
        device_color=device_color,
        device_imei=device_imei,
        device_passcode=encrypt_sensitive(device_passcode),
        customer_name=customer_name,
        customer_id_number=customer_id_number,
        customer_phone=customer_phone,
        customer_issue=customer_issue,
        technical_notes=technical_notes,
        estimated_pickup_note=estimated_pickup_note,
        preset_id=preset_id,
        labor_cents=labor_cents,
        review_fee_cents=resolved_review_fee,
        advance_cents=advance_cents,
        created_by_id=user_id,
        created_at=now,
        updated_at=now,
    )
    session.add(intake)
    session.flush()
    intake.code = f"ING-{intake.id:04d}"
    session.flush()

    for entry in initial_parts or []:
        add_part_to_intake(
            session,
            intake,
            user_id=user_id,
            part_id=entry["part_id"],
            quantity=entry["quantity"],
            unit_price_cents=entry.get("unit_price_cents"),
        )
    return intake


def reject_intake_repair(
    session: Session,
    intake: ServiceIntakeORM,
    *,
    user_id: int,
    review_fee_cents: int | None = None,
    technical_notes: str | None = None,
    deliver_now: bool = False,
) -> int:
    released = release_intake_parts(
        session,
        intake,
        user_id=user_id,
        reason=f"Liberado por rechazo ({intake.code})",
    )
    intake.billing_mode = "review_only"
    if review_fee_cents is not None:
        intake.review_fee_cents = review_fee_cents
    if technical_notes is not None:
        intake.technical_notes = technical_notes
    now = utc_now()
    intake.status = "delivered" if deliver_now else "ready"
    intake.delivered_at = now if deliver_now else None
    intake.updated_at = now
    session.flush()
    return released


def deliver_intake(
    session: Session,
    intake: ServiceIntakeORM,
    *,
    user_id: int,
    billing_mode: str | None = None,
    labor_cents: int | None = None,
    review_fee_cents: int | None = None,
    advance_cents: int | None = None,
    customer_name: str | None = None,
    customer_id_number: str | None = None,
    pickup_by_third_party: bool | None = None,
    pickup_person_name: str | None = None,
    pickup_notes: str | None = None,
) -> int:
    released = 0
    if billing_mode is not None:
        if billing_mode not in VALID_BILLING_MODES:
            raise ApiProblem("invalid_field", "Modo de cobro inválido")
        if billing_mode == "review_only" and intake.billing_mode != "review_only":
            released = release_intake_parts(
                session,
                intake,
                user_id=user_id,
                reason=f"Liberado al entregar solo revisión ({intake.code})",
            )
        intake.billing_mode = billing_mode

    if labor_cents is not None:
        intake.labor_cents = labor_cents
    if review_fee_cents is not None:
        intake.review_fee_cents = review_fee_cents
    if advance_cents is not None:
        intake.advance_cents = advance_cents
    if customer_name is not None:
        intake.customer_name = customer_name
    if customer_id_number is not None:
        intake.customer_id_number = customer_id_number
    if pickup_by_third_party is not None:
        intake.pickup_by_third_party = pickup_by_third_party
    if pickup_person_name is not None:
        intake.pickup_person_name = pickup_person_name
    if pickup_notes is not None:
        intake.pickup_notes = pickup_notes
    if intake.pickup_by_third_party and not intake.pickup_notes:
        intake.pickup_notes = "Retiró tercero presentando cédula del titular"

    now = utc_now()
    intake.status = "delivered"
    intake.delivered_at = now
    intake.updated_at = now
    session.flush()
    return released


def list_intakes_paged(
    session: Session,
    *,
    status_filter: str = "active",
    search: str = "",
    page: int = 1,
    limit: int = 30,
) -> dict:
    counts_rows = session.execute(
        select(ServiceIntakeORM.status, func.count(ServiceIntakeORM.id)).group_by(ServiceIntakeORM.status)
    ).all()
    counts = {status: 0 for status in VALID_STATUSES}
    for row_status, count in counts_rows:
        if row_status in counts:
            counts[row_status] = int(count)
    counts["active"] = sum(counts[s] for s in VALID_STATUSES if s != "delivered")
    counts["all"] = sum(counts[s] for s in VALID_STATUSES)

    query = select(ServiceIntakeORM)
    if status_filter == "active":
        query = query.where(ServiceIntakeORM.status != "delivered")
    elif status_filter in VALID_STATUSES:
        query = query.where(ServiceIntakeORM.status == status_filter)
    elif status_filter != "all":
        raise ApiProblem("invalid_field", "Filtro de estado no válido")

    if search.strip():
        pattern = f"%{search.strip()}%"
        query = query.where(
            or_(
                ServiceIntakeORM.code.ilike(pattern),
                ServiceIntakeORM.device_label.ilike(pattern),
                ServiceIntakeORM.customer_name.ilike(pattern),
                ServiceIntakeORM.customer_id_number.ilike(pattern),
                ServiceIntakeORM.customer_phone.ilike(pattern),
                ServiceIntakeORM.customer_issue.ilike(pattern),
            )
        )

    total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
    items = list(
        session.scalars(
            query.order_by(ServiceIntakeORM.updated_at.desc(), ServiceIntakeORM.id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
    )
    return {
        "items": [intake_data(item, include_details=False) for item in items],
        "page": page,
        "limit": limit,
        "total": total,
        "counts": counts,
    }


def list_presets_with_stock(session: Session, *, include_inactive: bool = False) -> list[dict]:
    query = select(IntakePresetORM)
    if not include_inactive:
        query = query.where(IntakePresetORM.active.is_(True))
    presets = list(session.scalars(query.order_by(IntakePresetORM.sort_order.asc(), IntakePresetORM.name.asc())))
    part_ids = [p.suggested_part_id for p in presets if p.suggested_part_id is not None]
    stocks = SqlAlchemySparePartRepository(session).stocks_for(part_ids) if part_ids else {}
    return [preset_data(p, stocks.get(p.suggested_part_id) if p.suggested_part_id else None) for p in presets]


def _expired_delivered_intakes(session: Session, *, retention_days: int = SENSITIVE_RETENTION_DAYS) -> list[ServiceIntakeORM]:
    cutoff = utc_now() - timedelta(days=max(1, retention_days))
    return list(
        session.scalars(
            select(ServiceIntakeORM).where(
                ServiceIntakeORM.status == "delivered",
                ServiceIntakeORM.delivered_at.is_not(None),
                ServiceIntakeORM.delivered_at <= cutoff,
            )
        )
    )


def purge_expired_sensitive_data(
    session: Session,
    storage,
    *,
    retention_days: int = SENSITIVE_RETENTION_DAYS,
    dry_run: bool = False,
) -> dict:
    # Vencida la garantía de 90 días: elimina solo fotos de cédula y claves/patrones; las evidencias se conservan.
    expired = _expired_delivered_intakes(session, retention_days=retention_days)
    id_photos_count = 0
    passcodes_count = 0
    affected_intakes = 0
    freed_bytes = 0
    files_to_delete: list[str] = []

    for intake in expired:
        id_photos = [photo for photo in intake.photos if photo.kind == "id_card"]
        has_passcode = bool((intake.device_passcode or "").strip())
        if not id_photos and not has_passcode:
            continue
        affected_intakes += 1
        id_photos_count += len(id_photos)
        if has_passcode:
            passcodes_count += 1
        for photo in id_photos:
            path = storage.get_image_path(photo.image_name) if storage else None
            if path:
                try:
                    freed_bytes += path.stat().st_size
                except OSError:
                    pass
            if not dry_run:
                files_to_delete.append(photo.image_name)
                session.delete(photo)
        if not dry_run and has_passcode:
            intake.device_passcode = ""

    if not dry_run:
        session.flush()
        if storage:
            for image_name in files_to_delete:
                try:
                    storage.delete_image(image_name)
                except OSError:
                    pass

    return {
        "retention_days": retention_days,
        "affected_intakes": affected_intakes,
        "expired_id_photos": id_photos_count,
        "expired_passcodes": passcodes_count,
        "freed_bytes": freed_bytes,
    }


def maybe_auto_purge_expired_sensitive_data(session: Session, storage) -> None:
    global _LAST_AUTO_PURGE_AT
    now_mono = time.monotonic()
    if _LAST_AUTO_PURGE_AT and (now_mono - _LAST_AUTO_PURGE_AT) < 86_400:
        return
    _LAST_AUTO_PURGE_AT = now_mono
    purge_expired_sensitive_data(session, storage, retention_days=SENSITIVE_RETENTION_DAYS, dry_run=False)
