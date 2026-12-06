"""
Idempotent startup database migration utility.
Adds missing columns to existing tables on startup.
Works on both PostgreSQL (quoted identifiers) and SQLite.
"""
from loguru import logger
from sqlalchemy import inspect, text

EXPECTED_COLUMNS = {
    "users": {
        "isSuspended": {"type": "BOOLEAN", "default": "FALSE", "nullable": False},
        "suspendedReason": {"type": "TEXT", "nullable": True},
        "suspendedAt": {"type": "TIMESTAMP WITH TIME ZONE", "nullable": True},
    },
    "requests": {
        "escalatedAt": {"type": "TIMESTAMP WITH TIME ZONE", "nullable": True},
        "ownerEtaStatus": {"type": "TEXT", "nullable": True},
        "etaUpdatedAt": {"type": "TIMESTAMP WITH TIME ZONE", "nullable": True},
    },
    "reports": {
        "escalatedAt": {"type": "TIMESTAMP WITH TIME ZONE", "nullable": True},
        "etaUpdatedAt": {"type": "TIMESTAMP WITH TIME ZONE", "nullable": True},
    },
}


def get_existing_columns(engine, table_name: str) -> set:
    """Get set of existing column names for a table."""
    inspector = inspect(engine)
    try:
        columns = inspector.get_columns(table_name)
        return {col["name"] for col in columns}
    except Exception as e:
        logger.warning(f"Could not inspect columns for {table_name}: {e}")
        return set()


def _column_definition(col_name: str, col_spec: dict) -> str:
    """Generate column definition SQL fragment."""
    parts = [f'"{col_name}"', col_spec["type"]]
    if not col_spec.get("nullable", True):
        parts.append("NOT NULL")
    if "default" in col_spec:
        parts.append(f"DEFAULT {col_spec['default']}")
    return " ".join(parts)


def run_startup_migrations(engine):
    """
    Run idempotent startup migrations to add missing columns.
    Called after Base.metadata.create_all() in lifespan.
    """
    if not engine:
        logger.warning("No engine provided, skipping migrations")
        return

    dialect_name = engine.dialect.name

    for table_name, expected_columns in EXPECTED_COLUMNS.items():
        existing_columns = get_existing_columns(engine, table_name)

        for col_name, col_spec in expected_columns.items():
            if col_name in existing_columns:
                continue

            col_def = _column_definition(col_name, col_spec)
            table_name_quoted = f'"{table_name}"' if dialect_name == "postgresql" else table_name
            sql = f"ALTER TABLE {table_name_quoted} ADD COLUMN {col_def}"

            try:
                with engine.begin() as conn:
                    conn.execute(text(sql))
                logger.info(f"Migration applied: added column '{col_name}' to table '{table_name}'")
            except Exception as e:
                logger.error(f"Migration failed for '{table_name}.{col_name}': {e}")