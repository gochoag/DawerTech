# Arquitectura de DawerTech

El proyecto es un monolito modular para un local y hasta cinco cuentas activas. Se separan los límites que protegen inventario y seguridad sin crear servicios distribuidos.

| Capa | Ubicación | Responsabilidad |
| --- | --- | --- |
| Dominio | `backend/dawertech/modules/*/domain/`, `backend/dawertech/shared/domain/` | Entidades, interfaces de repositorio (`SparePartRepository`) y reglas de negocio puras (`calculate_movement_delta`, compatibilidad N:M y universal); sin dependencias de frameworks |
| Casos de uso y servicios | `backend/dawertech/modules/*/application/` | Orquestación de lógica: registro y edición de repuestos (`RegisterPartUseCase`, `UpdatePartUseCase`), búsqueda por compatibilidad (`SearchCompatibilityUseCase`), movimientos (`register_movement`), sugerencia de SKU, detección de nombres repetidos, importación CSV/XLSX (`import_service`) y catálogo de celulares |
| Persistencia e infraestructura | `backend/dawertech/modules/*/infrastructure/`, `backend/dawertech/shared/infrastructure/` | SQLAlchemy ORM sobre PostgreSQL (`dawer-bd`, D-004), repositorios (`SqlAlchemySparePartRepository`), seguridad JWT/sesiones y almacenamiento/compresión WebP de imágenes (`LocalStorageService`) |
| Presentación HTTP | `backend/dawertech/modules/*/presentation/`, `backend/dawertech/shared/presentation/` | Capa HTTP delgada con blueprints modulares (`auth_bp`, `devices_bp`, `inventory_bp`, `apk_bp`), validación de entrada y respuestas JSON |
| Frontend y Android | `frontend/src/app` (`core/`, `shared/`, `features/`), `frontend/android/` | Aplicación Ionic Angular + Tailwind + Capacitor organizada por dominio; el módulo `features/inventory/` separa páginas (`parts`, `part-detail`), componentes reutilizables (`catalog-combobox`, `catalog-option-modal`, `device-compatibility-picker`, `part-name-matches-list`, `part-stock-sidebar`) y modelos/utilidades puras (`part-detail.models`) |

La existencia se obtiene con `SUM(quantity_delta)`, nunca se edita como campo estático. Cada movimiento bloquea la fila del repuesto en PostgreSQL con `SELECT ... FOR UPDATE`: leer existencia, verificar la regla y registrar el movimiento ocurren en una sola transacción consistente.

Los repuestos soportan tres tipos de afinidad: exclusivos (1 a 1), multimodelo (relación N a M mediante `part_devices`) y universales (`is_universal = True` para insumos de taller o repuestos genéricos que aplican a cualquier teléfono).

El frontend restaura la sesión antes de habilitar las rutas protegidas. En Android, los tokens y los datos de sesión se guardan cifrados mediante Android Keystore y se asocian a la URL de la API. En web se conservan en localStorage y la renovación se extiende por 365 días. Android solicita una sesión recordada sin caducidad por fecha. La protección opcional del perfil bloquea el acceso local después de 7 días sin actividad y usa biometría o las credenciales del dispositivo; la renovación automática no cuenta como actividad. Salir de la app conserva la sesión y cerrar sesión elimina el acceso guardado. La API consulta el estado de la sesión en cada petición y el cierre explícito revoca el token sin margen de gracia; la rotación ordinaria conserva el margen de 5 minutos.
