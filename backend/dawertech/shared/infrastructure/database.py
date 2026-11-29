from collections.abc import Iterator
from contextlib import contextmanager

from flask import current_app
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    pass


def make_engine(url: str) -> Engine:
    if not url or not url.startswith("postgresql"):
        raise RuntimeError("DAWERTECH_DATABASE_URL debe apuntar a PostgreSQL (D-004); SQLite está retirado")
    # Sesiones en UTC: con una zona positiva, la sesión que vence en datetime.max no cabe en un datetime de Python.
    # Pool pequeño: en el VPS cada usuario de Postgres admite 20 conexiones = 2 workers x (3+2) x 2 versiones (azul/verde).
    return create_engine(
        url,
        pool_pre_ping=True,
        connect_args={"options": "-c timezone=UTC"},
        pool_size=3,
        max_overflow=2,
    )


def db_session() -> Session:
    return current_app.extensions["dawertech_session_factory"]()


@contextmanager
def write_session() -> Iterator[Session]:
    engine = current_app.extensions["dawertech_engine"]
    with engine.connect() as connection:
        with Session(bind=connection, expire_on_commit=False) as session:
            try:
                yield session
                session.flush()
                connection.commit()
            except Exception:
                connection.rollback()
                raise


def install_database(app) -> None:
    engine = make_engine(app.config["DATABASE_URL"])
    app.extensions["dawertech_engine"] = engine
    app.extensions["dawertech_session_factory"] = sessionmaker(bind=engine, expire_on_commit=False)
    seed_catalog_metadata(engine)


def seed_catalog_metadata(engine: Engine) -> None:
    try:
        from dawertech.modules.intakes.infrastructure.orm_models import WorkshopSettingsORM
        Base.metadata.create_all(engine)
        with Session(bind=engine) as session:
            from sqlalchemy import select
            from dawertech.modules.inventory.infrastructure.orm_models import CategoryORM, VariantORM, PartORM

            if not session.get(WorkshopSettingsORM, 1):
                session.add(WorkshopSettingsORM(id=1))

            # Seed categories
            existing_cats = set(session.scalars(select(CategoryORM.name)).all())
            default_cats = [
                "Pantallas",
                "Baterías",
                "Cámaras",
                "Pines de Carga",
                "Tapas y Chasis",
                "Flexores",
                "Audio y Altavoces",
                "Cristales y Glass",
                "Botones y Sensores",
                "Herramientas e Insumos",
                "Conectores y Placas",
                "Accesorios",
            ]
            part_cats = [c for c in session.scalars(select(PartORM.category).distinct()).all() if c and c.strip()]
            for cat_name in default_cats + part_cats:
                cat_name_clean = cat_name.strip()
                if cat_name_clean and cat_name_clean.lower() not in {c.lower() for c in existing_cats}:
                    session.add(CategoryORM(name=cat_name_clean))
                    existing_cats.add(cat_name_clean)

            # Seed variants
            existing_vars = set(session.scalars(select(VariantORM.name)).all())
            default_vars = [
                "Original Service Pack",
                "Calidad Original (OLED)",
                "In-Cell / FHD",
                "AAA / Premium",
                "Genérico / Copia",
                "Reacondicionado (Pull)",
                "Desarme / Usado",
                "Universal / Estándar",
            ]
            part_vars = [v for v in session.scalars(select(PartORM.variant).distinct()).all() if v and v.strip()]
            for var_name in default_vars + part_vars:
                var_name_clean = var_name.strip()
                if var_name_clean and var_name_clean.lower() not in {v.lower() for v in existing_vars}:
                    session.add(VariantORM(name=var_name_clean))
                    existing_vars.add(var_name_clean)

            session.commit()
    except Exception:
        pass


class DbProxy:
    @property
    def session(self) -> Session:
        return db_session()

    @property
    def engine(self) -> Engine:
        return current_app.extensions["dawertech_engine"]


db = DbProxy()

