import io
import os
import uuid
from threading import RLock
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

from dawertech.shared.domain.exceptions import ApiProblem


_MEDIA_LOCK = RLock()


class LocalStorageService:
    def __init__(self, upload_dir: str | Path, max_quota_bytes: int | None = None):
        self.upload_dir = Path(upload_dir).resolve()
        self.max_quota_bytes = max_quota_bytes if max_quota_bytes is not None else int(os.getenv('DAWERTECH_MEDIA_QUOTA_MB', '10240')) * 1024 * 1024
        self.upload_dir.mkdir(parents=True, exist_ok=True)

    def usage_bytes(self) -> int:
        return sum(file.stat().st_size for file in self.upload_dir.iterdir() if file.is_file())

    def check_quota(self, incoming_bytes: int = 0) -> None:
        if self.usage_bytes() + incoming_bytes > self.max_quota_bytes:
            raise ApiProblem("media_quota", "Espacio para imágenes agotado. Libera fotos o aumenta la cuota configurada.", 507)

    def save_image(self, image_bytes: bytes, max_dimensions: tuple[int, int] = (1400, 1400)) -> str:
        # Limite de megapixeles y cierre inmediato de buffers para proteger la RAM del VPS (3 GB compartidos).
        raw_stream = io.BytesIO(image_bytes)
        try:
            with Image.open(raw_stream) as source:
                if source.format not in {"JPEG", "PNG", "WEBP"} or source.width * source.height > 16_000_000:
                    raise ValueError('unsupported_image')
                source.verify()
            raw_stream.seek(0)
            with Image.open(raw_stream) as source:
                if source.format == "JPEG":
                    source.draft("RGB", (max_dimensions[0] * 2, max_dimensions[1] * 2))
                oriented = ImageOps.exif_transpose(source)
            raw_stream.close()
            try:
                oriented.thumbnail(max_dimensions, Image.Resampling.LANCZOS)
                converted = oriented.convert("RGBA" if "A" in oriented.getbands() or "transparency" in oriented.info else "RGB")
                converted.info.clear()
            finally:
                oriented.close()

            payload = b""
            try:
                for side, quality in [(1400, 80), (1120, 74), (880, 68), (720, 60)]:
                    converted.thumbnail((min(side, max_dimensions[0]), min(side, max_dimensions[1])), Image.Resampling.LANCZOS)
                    encoded = io.BytesIO()
                    converted.save(encoded, "WEBP", quality=quality, method=3)
                    payload = encoded.getvalue()
                    encoded.close()
                    if len(payload) <= 500 * 1024:
                        break
            finally:
                converted.close()

            if not payload or len(payload) > 500 * 1024:
                raise ValueError('image_too_complex')
        except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning):
            raise ApiProblem("invalid_image", "Formato de imagen no válido") from None
        finally:
            raw_stream.close()

        filename = f"{uuid.uuid4().hex}.webp"
        target_path = self.upload_dir / filename
        with _MEDIA_LOCK:
            self.check_quota(len(payload))
            try:
                with target_path.open('xb') as output:
                    output.write(payload)
            except OSError:
                target_path.unlink(missing_ok=True)
                raise ApiProblem('media_storage', 'No hay espacio disponible para guardar la imagen.', 507) from None
        return filename

    def delete_image(self, filename: str | None) -> None:
        if filename:
            path = self._safe_path(filename)
            if path:
                path.unlink(missing_ok=True)

    def get_image_path(self, filename: str | None) -> Path | None:
        if not filename:
            return None
        path = self._safe_path(filename)
        return path if path and path.is_file() else None

    def _safe_path(self, filename: str) -> Path | None:
        path = (self.upload_dir / filename).resolve()
        return path if path.parent == self.upload_dir and path.name == filename else None



