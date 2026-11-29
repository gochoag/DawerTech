import os

from flask import Blueprint, current_app, g, request, send_file
from sqlalchemy import func, select

from dawertech.modules.auth.infrastructure.security import require_auth
from dawertech.modules.devices.infrastructure.orm_models import DeviceORM
from dawertech.modules.intakes.application.intake_service import (
    PRESET_INITIAL_STATUSES,
    VALID_BILLING_MODES,
    VALID_PHOTO_KINDS,
    VALID_STATUSES,
    add_part_to_intake,
    create_intake,
    deliver_intake,
    format_device_label,
    get_or_create_workshop_settings,
    intake_data,
    intake_photo_data,
    list_intakes_paged,
    list_presets_with_stock,
    maybe_auto_purge_expired_sensitive_data,
    preset_data,
    reject_intake_repair,
    release_intake_parts,
    remove_part_from_intake,
    settings_data,
)
from dawertech.modules.intakes.infrastructure.orm_models import (
    IntakePhotoORM,
    IntakePresetORM,
    ServiceIntakeORM,
    utc_now,
)
from dawertech.modules.inventory.infrastructure.orm_models import PartORM
from dawertech.modules.inventory.infrastructure.sqlalchemy_repositories import SqlAlchemySparePartRepository
from dawertech.shared.domain.exceptions import ApiProblem
from dawertech.shared.infrastructure.crypto import encrypt_sensitive
from dawertech.shared.infrastructure.database import db_session, write_session
from dawertech.shared.infrastructure.local_storage import LocalStorageService
from dawertech.shared.presentation.validation import (
    nonnegative_int,
    optional_text,
    pagination,
    payload,
    positive_int,
    required_text,
)

intakes_bp = Blueprint("intakes", __name__)


def _optional_bool(data: dict, key: str, default: bool | None = None) -> bool | None:
    if key not in data:
        return default
    value = data[key]
    if not isinstance(value, bool):
        raise ApiProblem("invalid_field", f"Revisa el campo {key}")
    return value


def _optional_positive_id(data: dict, key: str) -> int | None:
    value = data.get(key)
    if value is None or value == "":
        return None
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ApiProblem("invalid_field", f"Revisa el campo {key}")
    return value


# --- Ajustes del taller (comprobante + tarifa de revisión) ---


@intakes_bp.get("/workshop/settings")
@require_auth()
def get_workshop_settings():
    storage = LocalStorageService(current_app.config["MEDIA_DIR"])
    with write_session() as session:
        maybe_auto_purge_expired_sensitive_data(session, storage)
        settings = get_or_create_workshop_settings(session)
        return settings_data(settings)


@intakes_bp.patch("/workshop/settings")
@require_auth(owner_only=True)
def update_workshop_settings():
    data = payload()
    with write_session() as session:
        settings = get_or_create_workshop_settings(session)
        if "shop_name" in data:
            settings.shop_name = required_text(data, "shop_name", 120)
        if "shop_ruc" in data:
            settings.shop_ruc = optional_text(data, "shop_ruc", 32)
        if "shop_address" in data:
            settings.shop_address = optional_text(data, "shop_address", 200)
        if "shop_phone" in data:
            settings.shop_phone = optional_text(data, "shop_phone", 40)
        if "receipt_footer" in data:
            settings.receipt_footer = optional_text(data, "receipt_footer", 400)
        if "default_review_fee_cents" in data:
            settings.default_review_fee_cents = nonnegative_int(data, "default_review_fee_cents")
        settings.updated_at = utc_now()
        return settings_data(settings)


# --- Perfiles de acceso rápido ---


@intakes_bp.get("/workshop/presets")
@require_auth()
def list_presets():
    include_inactive = request.args.get("all") == "true" and g.current_user_role == "owner"
    with db_session() as session:
        return {"items": list_presets_with_stock(session, include_inactive=include_inactive)}


@intakes_bp.post("/workshop/presets")
@require_auth(owner_only=True)
def create_preset():
    data = payload()
    name = required_text(data, "name", 80)
    default_issue = optional_text(data, "default_issue", 300)
    labor_cents = nonnegative_int(data, "labor_cents", 0)
    initial_status = optional_text(data, "initial_status", 24, "in_repair") or "in_repair"
    if initial_status not in PRESET_INITIAL_STATUSES:
        raise ApiProblem("invalid_field", "El estado inicial debe ser En revisión o En reparación")
    suggested_category = optional_text(data, "suggested_category", 80)
    suggested_part_id = _optional_positive_id(data, "suggested_part_id")
    sort_order = nonnegative_int(data, "sort_order", 0)

    with write_session() as session:
        existing = session.scalar(select(IntakePresetORM.id).where(func.lower(IntakePresetORM.name) == name.lower()))
        if existing:
            raise ApiProblem("duplicate_preset", "Ya existe un acceso rápido con ese nombre", 409)
        part_stock = None
        if suggested_part_id is not None:
            part = session.get(PartORM, suggested_part_id)
            if not part or part.archived:
                raise ApiProblem("not_found", "El repuesto sugerido no existe o está archivado", 404)
            part_stock = SqlAlchemySparePartRepository(session).stock(part.id)

        preset = IntakePresetORM(
            name=name,
            default_issue=default_issue,
            labor_cents=labor_cents,
            initial_status=initial_status,
            suggested_category=suggested_category,
            suggested_part_id=suggested_part_id,
            sort_order=sort_order,
        )
        session.add(preset)
        session.flush()
        session.refresh(preset, attribute_names=["suggested_part"])
        return preset_data(preset, part_stock), 201


@intakes_bp.patch("/workshop/presets/<int:preset_id>")
@require_auth(owner_only=True)
def update_preset(preset_id: int):
    data = payload()
    with write_session() as session:
        preset = session.get(IntakePresetORM, preset_id)
        if not preset:
            raise ApiProblem("not_found", "Acceso rápido no encontrado", 404)
        if "name" in data:
            new_name = required_text(data, "name", 80)
            dup = session.scalar(
                select(IntakePresetORM.id).where(
                    func.lower(IntakePresetORM.name) == new_name.lower(),
                    IntakePresetORM.id != preset_id,
                )
            )
            if dup:
                raise ApiProblem("duplicate_preset", "Ya existe un acceso rápido con ese nombre", 409)
            preset.name = new_name
        if "default_issue" in data:
            preset.default_issue = optional_text(data, "default_issue", 300)
        if "labor_cents" in data:
            preset.labor_cents = nonnegative_int(data, "labor_cents")
        if "initial_status" in data:
            status = optional_text(data, "initial_status", 24)
            if status not in PRESET_INITIAL_STATUSES:
                raise ApiProblem("invalid_field", "El estado inicial debe ser En revisión o En reparación")
            preset.initial_status = status
        if "suggested_category" in data:
            preset.suggested_category = optional_text(data, "suggested_category", 80)
        if "suggested_part_id" in data:
            suggested_part_id = _optional_positive_id(data, "suggested_part_id")
            if suggested_part_id is not None:
                part = session.get(PartORM, suggested_part_id)
                if not part or part.archived:
                    raise ApiProblem("not_found", "El repuesto sugerido no existe o está archivado", 404)
            preset.suggested_part_id = suggested_part_id
        if "active" in data:
            preset.active = bool(_optional_bool(data, "active", True))
        if "sort_order" in data:
            preset.sort_order = nonnegative_int(data, "sort_order")

        session.flush()
        session.refresh(preset, attribute_names=["suggested_part"])
        part_stock = (
            SqlAlchemySparePartRepository(session).stock(preset.suggested_part_id)
            if preset.suggested_part_id
            else None
        )
        return preset_data(preset, part_stock)


@intakes_bp.delete("/workshop/presets/<int:preset_id>")
@require_auth(owner_only=True)
def delete_preset(preset_id: int):
    with write_session() as session:
        preset = session.get(IntakePresetORM, preset_id)
        if not preset:
            raise ApiProblem("not_found", "Acceso rápido no encontrado", 404)
        session.delete(preset)
    return {"deleted": True}


# --- Ingresos de dispositivos ---


@intakes_bp.get("/intakes")
@require_auth()
def list_intakes():
    page, limit = pagination()
    status_filter = request.args.get("status", "active").strip() or "active"
    search = request.args.get("q", "").strip()[:100]
    with db_session() as session:
        return list_intakes_paged(session, status_filter=status_filter, search=search, page=page, limit=limit)


@intakes_bp.post("/intakes")
@require_auth()
def create_intake_route():
    data = payload()
    device_id = _optional_positive_id(data, "device_id")
    device_label = optional_text(data, "device_label", 180)
    if not device_id and not device_label:
        raise ApiProblem("invalid_field", "Indica el modelo del celular que ingresa")

    status = optional_text(data, "status", 24, "in_review") or "in_review"
    labor_cents = nonnegative_int(data, "labor_cents", 0)
    review_fee_cents = nonnegative_int(data, "review_fee_cents") if "review_fee_cents" in data and data["review_fee_cents"] is not None else None
    advance_cents = nonnegative_int(data, "advance_cents", 0)
    preset_id = _optional_positive_id(data, "preset_id")

    raw_parts = data.get("initial_parts", [])
    if not isinstance(raw_parts, list) or len(raw_parts) > 20:
        raise ApiProblem("invalid_field", "Revisa la lista inicial de repuestos")
    initial_parts: list[dict] = []
    for entry in raw_parts:
        if not isinstance(entry, dict):
            raise ApiProblem("invalid_field", "Repuesto inicial inválido")
        part_id = positive_int(entry, "part_id")
        quantity = positive_int(entry, "quantity")
        unit_price = (
            nonnegative_int(entry, "unit_price_cents")
            if "unit_price_cents" in entry and entry["unit_price_cents"] is not None
            else None
        )
        initial_parts.append({"part_id": part_id, "quantity": quantity, "unit_price_cents": unit_price})

    with write_session() as session:
        intake = create_intake(
            session,
            user_id=g.current_user_id,
            device_id=device_id,
            device_label=device_label,
            device_color=optional_text(data, "device_color", 40),
            device_imei=optional_text(data, "device_imei", 40),
            device_passcode=optional_text(data, "device_passcode", 80),
            customer_name=optional_text(data, "customer_name", 120),
            customer_id_number=optional_text(data, "customer_id_number", 32),
            customer_phone=optional_text(data, "customer_phone", 40),
            customer_issue=optional_text(data, "customer_issue", 500),
            technical_notes=optional_text(data, "technical_notes", 500),
            estimated_pickup_note=optional_text(data, "estimated_pickup_note", 80),
            preset_id=preset_id,
            status=status,
            labor_cents=labor_cents,
            review_fee_cents=review_fee_cents,
            advance_cents=advance_cents,
            initial_parts=initial_parts,
        )
        return intake_data(intake), 201


@intakes_bp.get("/intakes/<int:intake_id>")
@require_auth()
def get_intake(intake_id: int):
    with db_session() as session:
        intake = session.get(ServiceIntakeORM, intake_id)
        if not intake:
            raise ApiProblem("not_found", "Ingreso no encontrado", 404)
        return intake_data(intake)


@intakes_bp.patch("/intakes/<int:intake_id>")
@require_auth()
def update_intake(intake_id: int):
    data = payload()
    released_parts_count = 0
    with write_session() as session:
        intake = session.get(ServiceIntakeORM, intake_id)
        if not intake:
            raise ApiProblem("not_found", "Ingreso no encontrado", 404)

        if "device_id" in data:
            device_id = _optional_positive_id(data, "device_id")
            if device_id is not None:
                device = session.get(DeviceORM, device_id)
                if not device:
                    raise ApiProblem("not_found", "Celular no encontrado en catálogo", 404)
                intake.device_id = device_id
                if "device_label" not in data:
                    intake.device_label = format_device_label(device.brand, device.name)
            else:
                intake.device_id = None
        if "device_label" in data:
            intake.device_label = required_text(data, "device_label", 180)
        if "device_color" in data:
            intake.device_color = optional_text(data, "device_color", 40)
        if "device_imei" in data:
            intake.device_imei = optional_text(data, "device_imei", 40)
        if "device_passcode" in data:
            intake.device_passcode = encrypt_sensitive(optional_text(data, "device_passcode", 80))
        if "customer_name" in data:
            intake.customer_name = optional_text(data, "customer_name", 120)
        if "customer_id_number" in data:
            intake.customer_id_number = optional_text(data, "customer_id_number", 32)
        if "customer_phone" in data:
            intake.customer_phone = optional_text(data, "customer_phone", 40)
        if "customer_issue" in data:
            intake.customer_issue = optional_text(data, "customer_issue", 500)
        if "technical_notes" in data:
            intake.technical_notes = optional_text(data, "technical_notes", 500)
        if "estimated_pickup_note" in data:
            intake.estimated_pickup_note = optional_text(data, "estimated_pickup_note", 80)
        if "labor_cents" in data:
            intake.labor_cents = nonnegative_int(data, "labor_cents")
        if "review_fee_cents" in data:
            intake.review_fee_cents = nonnegative_int(data, "review_fee_cents")
        if "advance_cents" in data:
            intake.advance_cents = nonnegative_int(data, "advance_cents")
        if "pickup_by_third_party" in data:
            intake.pickup_by_third_party = bool(_optional_bool(data, "pickup_by_third_party", False))
        if "pickup_person_name" in data:
            intake.pickup_person_name = optional_text(data, "pickup_person_name", 120)
        if "pickup_notes" in data:
            intake.pickup_notes = optional_text(data, "pickup_notes", 255)

        if "billing_mode" in data:
            mode = optional_text(data, "billing_mode", 20)
            if mode not in VALID_BILLING_MODES:
                raise ApiProblem("invalid_field", "Modo de cobro inválido")
            if mode == "review_only" and intake.billing_mode != "review_only":
                released_parts_count = release_intake_parts(
                    session,
                    intake,
                    user_id=g.current_user_id,
                    reason=f"Liberado por cambio a solo revisión ({intake.code})",
                )
            intake.billing_mode = mode

        if "status" in data:
            new_status = optional_text(data, "status", 24)
            if new_status not in VALID_STATUSES:
                raise ApiProblem("invalid_status", "Estado de ingreso no válido")
            intake.status = new_status
            if new_status == "delivered" and intake.delivered_at is None:
                intake.delivered_at = utc_now()
            elif new_status != "delivered":
                intake.delivered_at = None

        intake.updated_at = utc_now()
        session.flush()
        response = intake_data(intake)
        response["released_parts_count"] = released_parts_count
        return response


@intakes_bp.post("/intakes/<int:intake_id>/reject")
@require_auth()
def reject_intake_route(intake_id: int):
    data = payload() if request.data else {}
    review_fee_cents = (
        nonnegative_int(data, "review_fee_cents")
        if "review_fee_cents" in data and data["review_fee_cents"] is not None
        else None
    )
    technical_notes = optional_text(data, "technical_notes", 500) if "technical_notes" in data else None
    deliver_now = bool(_optional_bool(data, "deliver_now", False))

    with write_session() as session:
        intake = session.get(ServiceIntakeORM, intake_id)
        if not intake:
            raise ApiProblem("not_found", "Ingreso no encontrado", 404)
        released = reject_intake_repair(
            session,
            intake,
            user_id=g.current_user_id,
            review_fee_cents=review_fee_cents,
            technical_notes=technical_notes,
            deliver_now=deliver_now,
        )
        response = intake_data(intake)
        response["released_parts_count"] = released
        return response


@intakes_bp.post("/intakes/<int:intake_id>/deliver")
@require_auth()
def deliver_intake_route(intake_id: int):
    data = payload() if request.data else {}
    billing_mode = optional_text(data, "billing_mode", 20) if "billing_mode" in data else None
    labor_cents = nonnegative_int(data, "labor_cents") if "labor_cents" in data and data["labor_cents"] is not None else None
    review_fee_cents = (
        nonnegative_int(data, "review_fee_cents")
        if "review_fee_cents" in data and data["review_fee_cents"] is not None
        else None
    )
    advance_cents = nonnegative_int(data, "advance_cents") if "advance_cents" in data and data["advance_cents"] is not None else None
    customer_name = optional_text(data, "customer_name", 120) if "customer_name" in data else None
    customer_id_number = optional_text(data, "customer_id_number", 32) if "customer_id_number" in data else None
    pickup_by_third_party = _optional_bool(data, "pickup_by_third_party")
    pickup_person_name = optional_text(data, "pickup_person_name", 120) if "pickup_person_name" in data else None
    pickup_notes = optional_text(data, "pickup_notes", 255) if "pickup_notes" in data else None

    with write_session() as session:
        intake = session.get(ServiceIntakeORM, intake_id)
        if not intake:
            raise ApiProblem("not_found", "Ingreso no encontrado", 404)
        released = deliver_intake(
            session,
            intake,
            user_id=g.current_user_id,
            billing_mode=billing_mode,
            labor_cents=labor_cents,
            review_fee_cents=review_fee_cents,
            advance_cents=advance_cents,
            customer_name=customer_name,
            customer_id_number=customer_id_number,
            pickup_by_third_party=pickup_by_third_party,
            pickup_person_name=pickup_person_name,
            pickup_notes=pickup_notes,
        )
        response = intake_data(intake)
        response["released_parts_count"] = released
        return response


# --- Repuestos de una orden ---


@intakes_bp.post("/intakes/<int:intake_id>/parts")
@require_auth()
def add_intake_part_route(intake_id: int):
    data = payload()
    part_id = positive_int(data, "part_id")
    quantity = positive_int(data, "quantity") if "quantity" in data else 1
    unit_price_cents = (
        nonnegative_int(data, "unit_price_cents")
        if "unit_price_cents" in data and data["unit_price_cents"] is not None
        else None
    )

    with write_session() as session:
        intake = session.get(ServiceIntakeORM, intake_id)
        if not intake:
            raise ApiProblem("not_found", "Ingreso no encontrado", 404)
        add_part_to_intake(
            session,
            intake,
            user_id=g.current_user_id,
            part_id=part_id,
            quantity=quantity,
            unit_price_cents=unit_price_cents,
        )
        return intake_data(intake), 201


@intakes_bp.patch("/intakes/<int:intake_id>/parts/<int:item_id>")
@require_auth()
def update_intake_part_route(intake_id: int, item_id: int):
    data = payload()
    unit_price_cents = nonnegative_int(data, "unit_price_cents")
    with write_session() as session:
        intake = session.get(ServiceIntakeORM, intake_id)
        if not intake:
            raise ApiProblem("not_found", "Ingreso no encontrado", 404)
        if intake.status == "delivered":
            raise ApiProblem("intake_delivered", "Reabre el ingreso antes de editar precios.", 409)
        item = next((entry for entry in intake.parts if entry.id == item_id and entry.released_at is None), None)
        if not item:
            raise ApiProblem("not_found", "Repuesto activo no encontrado en este ingreso", 404)
        item.unit_price_cents = unit_price_cents
        intake.updated_at = utc_now()
        session.flush()
        return intake_data(intake)


@intakes_bp.delete("/intakes/<int:intake_id>/parts/<int:item_id>")
@require_auth()
def delete_intake_part_route(intake_id: int, item_id: int):
    with write_session() as session:
        intake = session.get(ServiceIntakeORM, intake_id)
        if not intake:
            raise ApiProblem("not_found", "Ingreso no encontrado", 404)
        remove_part_from_intake(session, intake, item_id, user_id=g.current_user_id)
        return intake_data(intake)


# --- Fotos (cédula + evidencia de llegada + retiro) ---


@intakes_bp.post("/intakes/<int:intake_id>/photos")
@require_auth()
def upload_intake_photos(intake_id: int):
    uploads = request.files.getlist("images") or request.files.getlist("image") or request.files.getlist("file")
    uploads = [f for f in uploads if f and f.filename is not None]
    if not uploads:
        raise ApiProblem("invalid_image", "Selecciona al menos una imagen")

    kind = (request.form.get("kind", "evidence") or "evidence").strip()
    if kind not in VALID_PHOTO_KINDS:
        raise ApiProblem("invalid_field", "Tipo de fotografía inválido")
    caption = (request.form.get("caption", "") or "").strip()[:160]

    storage = LocalStorageService(current_app.config["MEDIA_DIR"])
    saved_names: list[str] = []
    try:
        for upload in uploads:
            raw_bytes = upload.read()
            saved_names.append(storage.save_image(raw_bytes))
            del raw_bytes
        with write_session() as session:
            intake = session.get(ServiceIntakeORM, intake_id)
            if not intake:
                raise ApiProblem("not_found", "Ingreso no encontrado", 404)
            created_photos: list[IntakePhotoORM] = []
            for name in saved_names:
                photo = IntakePhotoORM(intake_id=intake.id, kind=kind, image_name=name, caption=caption)
                session.add(photo)
                created_photos.append(photo)
            intake.updated_at = utc_now()
            session.flush()
            return {"photos": [intake_photo_data(p) for p in created_photos]}, 201
    except Exception:
        for name in saved_names:
            storage.delete_image(name)
        raise


@intakes_bp.get("/intakes/<int:intake_id>/photos/<int:photo_id>")
@require_auth(allow_query_token=False)
def get_intake_photo(intake_id: int, photo_id: int):
    with db_session() as session:
        photo = session.get(IntakePhotoORM, photo_id)
        if not photo or photo.intake_id != intake_id:
            raise ApiProblem("not_found", "Fotografía no encontrada", 404)
        image_name = photo.image_name
        photo_kind = photo.kind

    storage = LocalStorageService(current_app.config["MEDIA_DIR"])
    image_path = storage.get_image_path(image_name)
    if not image_path:
        raise ApiProblem("not_found", "Fotografía no encontrada", 404)
    response = send_file(os.fspath(image_path), mimetype="image/webp", max_age=0 if photo_kind == "id_card" else 3600)
    if photo_kind == "id_card":
        response.headers["Cache-Control"] = "private, no-store"
    return response


@intakes_bp.delete("/intakes/<int:intake_id>/photos/<int:photo_id>")
@require_auth()
def delete_intake_photo(intake_id: int, photo_id: int):
    with write_session() as session:
        photo = session.get(IntakePhotoORM, photo_id)
        if not photo or photo.intake_id != intake_id:
            raise ApiProblem("not_found", "Fotografía no encontrada", 404)
        image_name = photo.image_name
        intake = session.get(ServiceIntakeORM, intake_id)
        session.delete(photo)
        if intake:
            intake.updated_at = utc_now()

    storage = LocalStorageService(current_app.config["MEDIA_DIR"])
    try:
        storage.delete_image(image_name)
    except OSError:
        current_app.logger.warning("No se pudo retirar una foto de ingreso eliminada; revisar limpiar-imagenes.")
    return {"deleted": True}
