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

-- =====================================================================
-- Fase 3 — Estructura de Notion por usuario.
-- Guarda los IDs de la página raíz y las 3 bases de datos, más el
-- estado de la inicialización idempotente (máquina de estados).
-- =====================================================================

CREATE TABLE IF NOT EXISTS estructura_usuario (
    usuario_id       TEXT PRIMARY KEY REFERENCES usuarios(usuario_id),
    pagina_raiz_id   TEXT,
    pagina_raiz_url  TEXT, 
    db_actividades   TEXT,
    db_configuracion TEXT,
    db_sesiones      TEXT,
    esquema_version  INTEGER DEFAULT 0,
    init_estado      TEXT,   -- 'pendiente'|'pagina_creada'|'bd_parciales'|'completo'
    actualizado_en   INTEGER
);
