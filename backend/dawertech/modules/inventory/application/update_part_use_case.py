from sqlalchemy import select
from sqlalchemy.orm import Session

from dawertech.modules.devices.infrastructure.orm_models import DeviceORM
from dawertech.modules.inventory.application.dtos import part_data
from dawertech.modules.inventory.infrastructure.orm_models import PartORM
from dawertech.modules.inventory.infrastructure.sqlalchemy_repositories import SqlAlchemySparePartRepository
from dawertech.shared.domain.exceptions import ApiProblem
from dawertech.shared.presentation.validation import nonnegative_int, optional_text, required_text

ALLOWED_PART_UPDATE_FIELDS = frozenset({
    "sku",
    "name",
    "variant",
    "category",
    "purchase_cents",
    "sale_cents",
    "min_stock",
    "device_ids",
    "archived",
    "is_universal",
})


def selected_devices(session: Session, data: dict) -> list[DeviceORM]:
    identifiers = data.get("device_ids", [])
    if not isinstance(identifiers, list) or len(identifiers) > 100 or any(isinstance(v, bool) or not isinstance(v, int) for v in identifiers):
        raise ApiProblem("invalid_field", "Revisa device_ids")
    unique_ids = set(identifiers)
    devices = list(session.scalars(select(DeviceORM).where(DeviceORM.id.in_(unique_ids)))) if unique_ids else []
    if len(devices) != len(unique_ids):
        raise ApiProblem("invalid_device", "Hay modelos de celular inexistentes")
    return devices


class UpdatePartUseCase:
    @staticmethod
    def validate_fields(data: dict) -> None:
        if not data or set(data) - ALLOWED_PART_UPDATE_FIELDS:
            raise ApiProblem("invalid_field", "Campos de repuesto inválidos")

    @staticmethod
    def execute(session: Session, *, part_id: int, data: dict) -> dict:
        UpdatePartUseCase.validate_fields(data)
        part = session.get(PartORM, part_id)
        if not part:
            raise ApiProblem("not_found", "Repuesto no encontrado", 404)
        if "sku" in data:
            sku = required_text(data, "sku", 64).upper()
            if sku != part.sku and session.scalar(select(PartORM).where(PartORM.sku == sku)):
                raise ApiProblem("duplicate_sku", "Este SKU ya existe", 409)
            part.sku = sku
        for key, maximum in (("name", 160), ("category", 80)):
            if key in data:
                setattr(part, key, required_text(data, key, maximum))
        if "variant" in data:
            part.variant = optional_text(data, "variant", 160)
        for key in ("purchase_cents", "sale_cents", "min_stock"):
            if key in data:
                setattr(part, key, nonnegative_int(data, key))
        if "is_universal" in data:
            if not isinstance(data["is_universal"], bool):
                raise ApiProblem("invalid_field", "is_universal debe ser booleano")
            part.is_universal = data["is_universal"]
        if "device_ids" in data:
            part.devices = selected_devices(session, data)
        if "archived" in data:
            if not isinstance(data["archived"], bool):
                raise ApiProblem("invalid_field", "Estado inválido")
            part.archived = data["archived"]

        repo = SqlAlchemySparePartRepository(session)
        return part_data(part, repo.stock(part.id))
