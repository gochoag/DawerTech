import csv
import io
from decimal import Decimal, InvalidOperation

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from dawertech.modules.devices.infrastructure.orm_models import DeviceORM
from dawertech.modules.inventory.application.dtos import part_data
from dawertech.modules.inventory.application.sku_generator import generate_smart_sku
from dawertech.modules.inventory.infrastructure.orm_models import MovementORM, PartORM
from dawertech.shared.domain.exceptions import ApiProblem

CSV_COLUMNS = [
    "sku",
    "name",
    "variant",
    "category",
    "quantity",
    "purchase_usd",
    "sale_usd",
    "min_stock",
    "compatible_models",
]


def price_cents(value: str) -> int:
    try:
        price = Decimal(str(value))
        if not price.is_finite() or price < 0 or price > Decimal("10000000") or price.as_tuple().exponent < -2:
            raise InvalidOperation
        return int(price * 100)
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("Precio inválido") from None


def whole_number(value) -> int:
    if type(value) is int:
        result = value
    elif isinstance(value, str) and value.isdecimal():
        result = int(value)
    else:
        raise ValueError("Cantidad o mínimo inválido")
    if result < 0 or result > 1_000_000_000:
        raise ValueError("Cantidad o mínimo inválido")
    return result


def normalize_rows(raw_rows: list[dict], session: Session) -> tuple[list[dict], list[dict]]:
    normalized = []
    errors = []
    seen = set()
    if not isinstance(raw_rows, list) or not raw_rows or len(raw_rows) > 500:
        raise ApiProblem("invalid_import", "El CSV debe tener entre 1 y 500 filas")
    for index, row in enumerate(raw_rows, start=2):
        try:
            if not isinstance(row, dict):
                raise ValueError("Fila inválida")
            sku = str(row.get("sku", "")).strip().upper()
            name = str(row.get("name", "")).strip()
            variant = str(row.get("variant", "")).strip()
            category = str(row.get("category", "")).strip()
            if not sku:
                sku = generate_smart_sku(session, category, name)
            if len(sku) > 64 or not name or len(name) > 160 or len(variant) > 160 or not category or len(category) > 80:
                raise ValueError("SKU, nombre, variante o categoría inválidos")
            if sku in seen or session.scalar(select(PartORM.id).where(PartORM.sku == sku)):
                raise ValueError("SKU duplicado")
            seen.add(sku)
            quantity = whole_number(row.get("quantity", 0))
            minimum = whole_number(row.get("min_stock", 0))
            if "purchase_cents" in row or "sale_cents" in row:
                if type(row.get("purchase_cents")) is not int or type(row.get("sale_cents")) is not int:
                    raise ValueError("Precio inválido")
                purchase = row["purchase_cents"]
                sale = row["sale_cents"]
                if purchase < 0 or sale < 0 or purchase > 1_000_000_000 or sale > 1_000_000_000:
                    raise ValueError("Precio inválido")
                device_ids = row.get("device_ids", [])
                if not isinstance(device_ids, list) or len(device_ids) > 100 or any(type(value) is not int for value in device_ids):
                    raise ValueError("Modelos compatibles inválidos")
                known = set(session.scalars(select(DeviceORM.id).where(DeviceORM.id.in_(device_ids))))
                if known != set(device_ids):
                    raise ValueError("Celular no encontrado")
            else:
                purchase = price_cents(row.get("purchase_usd", "0"))
                sale = price_cents(row.get("sale_usd", "0"))
                compatible = row.get("compatible_models", "")
                if not isinstance(compatible, str):
                    raise ValueError("Modelos compatibles inválidos")
                device_ids = []
                for model in [item.strip() for item in compatible.split(";") if item.strip()]:
                    if "|" not in model:
                        raise ValueError("Usa Marca|Modelo para cada celular compatible")
                    brand, model_name = [part.strip() for part in model.split("|", 1)]
                    device_id = session.scalar(
                        select(DeviceORM.id).where(
                            func.lower(DeviceORM.brand) == brand.lower(),
                            func.lower(DeviceORM.name) == model_name.lower(),
                        )
                    )
                    if device_id is None:
                        raise ValueError(f"Celular no encontrado: {model}")
                    device_ids.append(device_id)
            normalized.append({
                "sku": sku,
                "name": name,
                "variant": variant,
                "category": category,
                "quantity": quantity,
                "purchase_cents": purchase,
                "sale_cents": sale,
                "min_stock": minimum,
                "device_ids": sorted(set(device_ids)),
            })
        except (ValueError, TypeError) as exc:
            errors.append({"row": index, "message": str(exc)})
    return normalized, errors


def build_csv_template_bytes() -> io.BytesIO:
    example = ["", "Display OLED", "Negro", "Pantallas", "3", "25.50", "42.00", "1", "Apple|iPhone 13;Apple|iPhone 13 Pro"]
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(CSV_COLUMNS)
    writer.writerow(example)
    output.seek(0)
    return io.BytesIO(output.getvalue().encode("utf-8"))


def build_excel_template_bytes() -> io.BytesIO:
    import openpyxl
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Catálogo Repuestos"

    header_font = Font(name="Arial", size=11, bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="2A2F63", end_color="2A2F63", fill_type="solid")
    thin_border = Border(
        left=Side(style="thin", color="000000"),
        right=Side(style="thin", color="000000"),
        top=Side(style="thin", color="000000"),
        bottom=Side(style="thin", color="000000"),
    )

    ws.append(CSV_COLUMNS)
    for col_num in range(1, len(CSV_COLUMNS) + 1):
        cell = ws.cell(row=1, column=col_num)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = thin_border
    ws.row_dimensions[1].height = 26

    sample_rows = [
        ["", "Pantalla OLED Incell", "Negro", "Pantallas", 5, 22.50, 45.00, 2, "Apple|iPhone 13;Apple|iPhone 13 Pro"],
        ["", "Batería Galaxy S21", "Original", "Baterías", 4, 12.00, 25.00, 1, "Samsung|Galaxy S21"],
        ["", "Pin de carga tipo C", "Universal", "Pines de carga", 20, 1.50, 5.00, 5, ""],
    ]

    for r_idx, row in enumerate(sample_rows, start=2):
        ws.append(row)
        for c_idx in range(1, len(row) + 1):
            cell = ws.cell(row=r_idx, column=c_idx)
            cell.font = Font(name="Arial", size=10)
            cell.border = thin_border
            if c_idx in (5, 8):
                cell.alignment = Alignment(horizontal="center")
            elif c_idx in (6, 7):
                cell.number_format = "$#,##0.00"
                cell.alignment = Alignment(horizontal="right")
        ws.row_dimensions[r_idx].height = 20

    widths = [18, 30, 20, 20, 16, 18, 18, 14, 45]
    for idx, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = width

    ws.views.sheetView[0].showGridLines = True

    bio = io.BytesIO()
    wb.save(bio)
    bio.seek(0)
    return bio


def parse_import_file(file_bytes: bytes, *, filename: str, mimetype: str) -> list[dict]:
    lower_name = (filename or "").lower()
    is_excel = (
        lower_name.endswith(".xlsx")
        or lower_name.endswith(".xls")
        or (mimetype == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" and not lower_name.endswith(".csv"))
    )

    if is_excel:
        try:
            import openpyxl

            wb = openpyxl.load_workbook(io.BytesIO(file_bytes), data_only=True)
            ws = wb.active
            rows = list(ws.iter_rows(values_only=True))
            if not rows:
                raise ApiProblem("invalid_file", "El archivo Excel está vacío")
            header_row = [str(c).strip().lower() if c is not None else "" for c in rows[0]]
            col_map = {}
            for col_idx, h in enumerate(header_row):
                for k in CSV_COLUMNS:
                    if k in h:
                        col_map[k] = col_idx
                        break
            if len(col_map) < 4:
                col_map = {col: i for i, col in enumerate(CSV_COLUMNS) if i < len(header_row)}
            raw_rows = []
            for r in rows[1:]:
                if not any(r):
                    continue
                row_dict = {}
                for k in CSV_COLUMNS:
                    val = r[col_map[k]] if k in col_map and col_map[k] < len(r) else ""
                    row_dict[k] = str(val).strip() if val is not None else ""
                raw_rows.append(row_dict)
            return raw_rows
        except Exception as exc:
            if isinstance(exc, ApiProblem):
                raise
            raise ApiProblem("invalid_file", f"Error al leer el archivo Excel: {str(exc)}") from exc

    try:
        content = file_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ApiProblem("invalid_encoding", "El archivo debe estar en codificación UTF-8") from None
    reader = csv.DictReader(io.StringIO(content))
    if not reader.fieldnames or [col.strip().lower() for col in reader.fieldnames] != CSV_COLUMNS:
        raise ApiProblem("invalid_columns", "Las columnas del archivo no coinciden con la plantilla")
    return [{k.strip().lower(): (v.strip() if isinstance(v, str) else v) for k, v in row.items()} for row in reader]


def commit_import_rows(session: Session, raw_rows: list[dict], *, user_id: int) -> list[dict]:
    normalized, errors = normalize_rows(raw_rows, session)
    if errors:
        raise ApiProblem("validation_error", "Corrige las filas antes de importar", 422, {"errors": errors})
    parts = []
    for row in normalized:
        devices = list(session.scalars(select(DeviceORM).where(DeviceORM.id.in_(row["device_ids"])))) if row["device_ids"] else []
        part = PartORM(
            sku=row["sku"],
            name=row["name"],
            variant=row["variant"],
            category=row["category"],
            purchase_cents=row["purchase_cents"],
            sale_cents=row["sale_cents"],
            min_stock=row["min_stock"],
        )
        part.devices = devices
        session.add(part)
        session.flush()
        if row["quantity"]:
            session.add(MovementORM(
                part_id=part.id,
                user_id=user_id,
                kind="entry",
                quantity_delta=row["quantity"],
                reason="Carga masiva",
                unit_price_cents=row["purchase_cents"],
            ))
        parts.append(part_data(part, row["quantity"]))
    return parts
