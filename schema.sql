-- =====================================================================
-- Schema D1 — Academic Hub (Fase 2)
--
-- Aplicar con:
--   wrangler d1 execute academic-hub-db --remote --file=schema.sql
-- =====================================================================

CREATE TABLE IF NOT EXISTS usuarios (
    usuario_id      TEXT PRIMARY KEY,
    nombre          TEXT,
    avatar_url      TEXT,
    creado_en       INTEGER NOT NULL,
    ultimo_acceso   INTEGER
);

CREATE TABLE IF NOT EXISTS conexiones (
    usuario_id      TEXT PRIMARY KEY REFERENCES usuarios(usuario_id),
    workspace_id    TEXT,
    workspace_name  TEXT,
    bot_id          TEXT,
    token_cifrado   TEXT NOT NULL,
    estado          TEXT NOT NULL,
    creado_en       INTEGER NOT NULL,
    actualizado_en  INTEGER
);
