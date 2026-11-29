import os

from flask import Blueprint, current_app, g, request, send_file
from sqlalchemy import func, select

from dawertech.modules.auth.infrastructure.security import require_auth
from dawertech.modules.inventory.application.dtos import movement_data, part_data
from dawertech.modules.inventory.application.import_service import (
    build_csv_template_bytes,
    build_excel_template_bytes,
    commit_import_rows,
    normalize_rows,
    parse_import_file,
)
from dawertech.modules.inventory.application.movements_use_case import register_movement
from dawertech.modules.inventory.application.name_matches import find_name_matches
from dawertech.modules.inventory.application.register_part_use_case import RegisterPartUseCase
from dawertech.modules.inventory.application.search_compatibility_use_case import SearchCompatibilityUseCase
from dawertech.modules.inventory.application.sku_generator import generate_smart_sku
from dawertech.modules.inventory.application.update_part_use_case import UpdatePartUseCase
from dawertech.modules.inventory.infrastructure.orm_models import CategoryORM, MovementORM, PartORM, VariantORM
from dawertech.modules.intakes.infrastructure.orm_models import ServiceIntakeORM
from dawertech.modules.inventory.infrastructure.sqlalchemy_repositories import SqlAlchemySparePartRepository
from dawertech.shared.domain.exceptions import ApiProblem, InventoryRuleError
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

inventory_bp = Blueprint("inventory", __name__)


@inventory_bp.get("/parts")
@require_auth()
def list_parts():
    page, limit = pagination()
    search = request.args.get("q", "").strip()[:100]
    device_id = request.args.get("device_id", type=int)
    include_archived = request.args.get("archived") == "true"
    # Sesión con `with`: si no, su conexión no vuelve al pool hasta que actúa el recolector de basura.
    with db_session() as session:
        return SearchCompatibilityUseCase(SqlAlchemySparePartRepository(session)).execute(
            device_id=device_id,
            search_term=search,
            include_archived=include_archived,
            page=page,
            limit=limit,
        )


@inventory_bp.get("/parts/name-matches")
@require_auth()
def part_name_matches():
    page, limit = pagination()
    name = required_text({"name": request.args.get("name")}, "name", 160)
    exclude_id = None
    if "exclude_id" in request.args:
        try:
            exclude_id = int(request.args["exclude_id"])
        except ValueError:
            raise ApiProblem("invalid_field", "Revisa el repuesto excluido") from None
        exclude_id = positive_int({"exclude_id": exclude_id}, "exclude_id")
    return find_name_matches(name, exclude_id=exclude_id, page=page, limit=limit)


@inventory_bp.get("/parts/<int:part_id>")
@require_auth()
def get_part(part_id: int):
    with db_session() as session:
        repo = SqlAlchemySparePartRepository(session)
        part = repo.get_by_id(part_id)
        if not part:
            raise ApiProblem("not_found", "Repuesto no encontrado", 404)
        return part_data(part, repo.stock(part.id))


@inventory_bp.get("/parts/suggest-sku")
@require_auth()
def suggest_sku():
    category = request.args.get("category", "")
    name = request.args.get("name", "")
    with db_session() as session:
        return {"sku": generate_smart_sku(session, category, name)}


@inventory_bp.get("/categories")
@inventory_bp.get("/inventory/categories")
@require_auth()
def list_categories():
    with db_session() as session:
        cats = session.scalars(select(CategoryORM).order_by(CategoryORM.name.asc())).all()
        return [{"id": c.id, "name": c.name} for c in cats]


@inventory_bp.post("/categories")
@inventory_bp.post("/inventory/categories")
@require_auth()
def create_category():
    data = payload()
    name = required_text(data, "name", 80)
    with write_session() as session:
        existing = session.scalars(
            select(CategoryORM).where(func.lower(CategoryORM.name) == name.lower())
        ).first()
        if existing:
            return {"id": existing.id, "name": existing.name}, 200
        category = CategoryORM(name=name)
        session.add(category)
        session.flush()
        return {"id": category.id, "name": category.name}, 201


@inventory_bp.get("/variants")
@inventory_bp.get("/inventory/variants")
@require_auth()
def list_variants():
    with db_session() as session:
        variants = session.scalars(select(VariantORM).order_by(VariantORM.name.asc())).all()
        return [{"id": v.id, "name": v.name} for v in variants]


@inventory_bp.post("/variants")
@inventory_bp.post("/inventory/variants")
@require_auth()
def create_variant():
    data = payload()
    name = required_text(data, "name", 160)
    with write_session() as session:
        existing = session.scalars(
            select(VariantORM).where(func.lower(VariantORM.name) == name.lower())
        ).first()
        if existing:
            return {"id": existing.id, "name": existing.name}, 200
        variant = VariantORM(name=name)
        session.add(variant)
        session.flush()
        return {"id": variant.id, "name": variant.name}, 201


@inventory_bp.post("/parts")
@require_auth()
def create_part():
    data = payload()
    sku = optional_text(data, "sku", 64, default="").upper()
    name = required_text(data, "name", 160)
    category = required_text(data, "category", 80)
    variant = optional_text(data, "variant", 160)
    purchase = nonnegative_int(data, "purchase_cents", 0)
    sale = nonnegative_int(data, "sale_cents", 0)
    minimum = nonnegative_int(data, "min_stock", 0)
    initial = nonnegative_int(data, "initial_stock", 0)
    is_universal = bool(data.get("is_universal", False))
    device_ids = data.get("device_ids", [])
    if not isinstance(device_ids, list) or any(isinstance(v, bool) or not isinstance(v, int) for v in device_ids):
        raise ApiProblem("invalid_field", "Revisa device_ids")

    with write_session() as session:
        response = RegisterPartUseCase.execute(
            session,
            sku=sku,
            name=name,
            category=category,
            variant=variant,
            purchase_cents=purchase,
            sale_cents=sale,
            min_stock=minimum,
            initial_stock=initial,
            is_universal=is_universal,
            device_ids=device_ids,
            user_id=g.current_user_id,
        )
    return response, 201


@inventory_bp.patch("/parts/<int:part_id>")
@require_auth()
def update_part(part_id: int):
    data = payload()
    UpdatePartUseCase.validate_fields(data)
    with write_session() as session:
        return UpdatePartUseCase.execute(session, part_id=part_id, data=data)


@inventory_bp.get("/movements")
@require_auth()
def list_movements():
    page, limit = pagination()
    part_id = request.args.get("part_id", type=int)
    with db_session() as session:
        query = select(MovementORM)
        if part_id is not None:
            query = query.where(MovementORM.part_id == part_id)
        total = session.scalar(select(func.count()).select_from(query.subquery())) or 0
        movements = session.scalars(query.order_by(MovementORM.created_at.desc(), MovementORM.id.desc()).offset((page - 1) * limit).limit(limit))
        return {"items": [movement_data(m) for m in movements], "total": total, "page": page, "limit": limit}


@inventory_bp.post("/movements")
@require_auth()
def create_movement():
    data = payload()
    part_id = positive_int(data, "part_id")
    kind = required_text(data, "kind", 16)
    reason = required_text(data, "reason", 255)
    if kind not in {"entry", "exit", "adjustment"}:
        raise ApiProblem("invalid_kind", "Tipo de movimiento inválido")
    quantity = None if kind == "adjustment" else positive_int(data, "quantity")
    target = nonnegative_int(data, "target_stock") if kind == "adjustment" else None
    price = nonnegative_int(data, "unit_price_cents") if "unit_price_cents" in data and kind != "adjustment" else None
    try:
        with write_session() as session:
            movement, stock = register_movement(
                session, part_id=part_id, user_id=g.current_user_id, kind=kind, reason=reason,
                quantity=quantity, target_stock=target, unit_price_cents=price,
            )
            response = {"movement": movement_data(movement), "stock": stock}
    except InventoryRuleError as error:
        raise ApiProblem(error.code, error.message, error.status) from error
    return response, 201


@inventory_bp.get("/dashboard")
@require_auth()
def dashboard():
    with db_session() as session:
        repo = SqlAlchemySparePartRepository(session)
        parts = list(session.scalars(select(PartORM).where(PartORM.archived.is_(False))))
        stocks = repo.stocks_for([p.id for p in parts])
        low = [part_data(p, stocks.get(p.id, 0)) for p in parts if stocks.get(p.id, 0) <= p.min_stock]
        recent = session.scalars(select(MovementORM).order_by(MovementORM.created_at.desc(), MovementORM.id.desc()).limit(8))
        active_intakes_count = session.scalar(
            select(func.count(ServiceIntakeORM.id)).where(ServiceIntakeORM.status != "delivered")
        ) or 0
        ready_intakes_count = session.scalar(
            select(func.count(ServiceIntakeORM.id)).where(ServiceIntakeORM.status == "ready")
        ) or 0
        return {
            "part_count": len(parts),
            "unit_count": sum(stocks.values()),
            "low_stock_count": len(low),
            "low_stock": low[:10],
            "recent_movements": [movement_data(m) for m in recent],
            "active_intakes_count": int(active_intakes_count),
            "ready_intakes_count": int(ready_intakes_count),
        }


@inventory_bp.post("/parts/<int:part_id>/image")
@require_auth()
def upload_image(part_id: int):
    upload = request.files.get("image")
    if not upload:
        raise ApiProblem("invalid_image", "Selecciona una imagen")

    storage = LocalStorageService(current_app.config["MEDIA_DIR"])
    image_bytes = upload.read()
    image_name = storage.save_image(image_bytes)

    try:
        with write_session() as session:
            part = session.get(PartORM, part_id)
            if not part:
                raise ApiProblem("not_found", "Repuesto no encontrado", 404)
            previous = part.image_name
            part.image_name = image_name
    except Exception:
        storage.delete_image(image_name)
        raise
    if previous:
        try:
            storage.delete_image(previous)
        except OSError:
            current_app.logger.warning("No se pudo retirar una foto reemplazada; revisar limpiar-imagenes.")
    return {"has_image": True}


@inventory_bp.get("/parts/<int:part_id>/image")
@require_auth()
def get_image(part_id: int):
    with db_session() as session:
        part = session.get(PartORM, part_id)
        if not part or not part.image_name:
            raise ApiProblem("not_found", "Imagen no encontrada", 404)
        image_name = part.image_name

    storage = LocalStorageService(current_app.config["MEDIA_DIR"])
    image_path = storage.get_image_path(image_name)
    if not image_path:
        raise ApiProblem("not_found", "Imagen no encontrada", 404)
    return send_file(os.fspath(image_path), mimetype="image/webp", max_age=3600)


@inventory_bp.delete("/parts/<int:part_id>/image")
@require_auth()
def delete_image(part_id: int):
    with write_session() as session:
        part = session.get(PartORM, part_id)
        if not part:
            raise ApiProblem("not_found", "Repuesto no encontrado", 404)
        previous = part.image_name
        part.image_name = None

    if previous:
        storage = LocalStorageService(current_app.config["MEDIA_DIR"])
        try:
            storage.delete_image(previous)
        except OSError:
            current_app.logger.warning("No se pudo retirar una foto eliminada; revisar limpiar-imagenes.")
    return {"has_image": False}


@inventory_bp.get("/imports/template")
@require_auth()
def import_template():
    return send_file(
        build_csv_template_bytes(),
        mimetype="text/csv",
        as_attachment=True,
        download_name="plantilla_repuestos.csv",
    )


@inventory_bp.get("/imports/template.xlsx")
@require_auth()
def import_excel_template():
    return send_file(
        build_excel_template_bytes(),
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name="plantilla_repuestos_dawertech.xlsx",
    )


@inventory_bp.post("/imports/preview")
@require_auth()
def preview_import():
    file = request.files.get("file")
    if not file:
        raise ApiProblem("invalid_file", "Adjunta un archivo Excel (.xlsx) o CSV (.csv)")

    raw_rows = parse_import_file(
        file.read(),
        filename=file.filename or "",
        mimetype=file.mimetype or "",
    )
    with db_session() as session:
        normalized, errors = normalize_rows(raw_rows, session)
    return {"rows": normalized, "errors": errors, "count": len(normalized)}


@inventory_bp.post("/imports/commit")
@require_auth()
def commit_import():
    data = payload()
    raw_rows = data.get("rows", [])
    with write_session() as session:
        parts = commit_import_rows(session, raw_rows, user_id=g.current_user_id)
    return {"items": parts, "count": len(parts)}, 201
