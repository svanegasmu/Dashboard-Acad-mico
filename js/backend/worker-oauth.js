/* =====================================================================
   Worker OAuth — Academic Hub (Fase 2: seguridad, usuarios, sesiones)

   Worker NUEVO, en paralelo al de producción (worker.js). No lo
   reemplaza. Implementa el flujo OAuth público de Notion:

     GET  /auth/login       -> redirige al consentimiento de Notion
     GET  /                  -> callback OAuth (si trae ?code&state) o health check
     GET  /auth/session     -> estado de la sesión actual
     POST /auth/logout      -> cierra la sesión (conserva token y datos)
     POST /auth/disconnect  -> revoca la conexión (conserva datos de Notion)

   Fase 2 endurece:
     - Persistencia en D1 (usuarios + conexiones).
     - access_token cifrado con AES-GCM (crypto.subtle) antes de guardar.
     - Sesión en KV bajo hash SHA-256 del sessionId (la cookie lleva el
       sessionId en claro; la CLAVE en KV es session:<hash>).

   Configuración (se lee de env / wrangler.toml):
     env.NOTION_CLIENT_ID      (var pública)
     env.NOTION_CLIENT_SECRET  (SECRET: wrangler secret put ...)
     env.ENCRYPTION_KEY        (SECRET: base64 de 32 bytes, AES-GCM)
     env.REDIRECT_URI          (var pública, raíz del worker)
     env.FRONTEND_ORIGIN       (var pública, origen exacto del frontend)
     env.OAUTH_KV              (binding KV)
     env.DB                    (binding D1)
===================================================================== */


const NOTION_API =
    "https://api.notion.com/v1";

const NOTION_VERSION =
    "2022-06-28";


/* ---------------------------------------------------------------------
   Duración absoluta de la sesión (segundos).

   Se usa SIEMPRE en dos sitios que deben permanecer sincronizados:
   el expirationTtl de la sesión en KV y el Max-Age de la cookie.
   La sesión es absoluta: no se renueva por actividad.
   NO confundir con el TTL del state OAuth (600 s), que es independiente.
--------------------------------------------------------------------- */

const SESION_TTL = 28800;


/* ---------------------------------------------------------------------
   CORS
   Allow-Origin es el origen EXACTO del frontend (no "*"), requerido
   porque usamos Allow-Credentials: true para la cookie de sesión.
--------------------------------------------------------------------- */

function corsHeaders(
    env
) {

    return {

        "Access-Control-Allow-Origin":
            env.FRONTEND_ORIGIN,

        "Access-Control-Allow-Credentials":
            "true",

        "Access-Control-Allow-Methods":
            "GET, POST, PATCH, OPTIONS",

        "Access-Control-Allow-Headers":
            "Content-Type",

        "Content-Type":
            "application/json"

    };

}


function jsonResponse(
    body,
    status = 200,
    env
) {

    return new Response(
        JSON.stringify(body),
        {
            status,

            headers:
                corsHeaders(env)
        }
    );

}


/* ---------------------------------------------------------------------
   Lee el valor de una cookie del header Cookie.
--------------------------------------------------------------------- */

function leerCookie(
    request,
    nombre
) {

    const header =
        request.headers.get(
            "Cookie"
        );


    if (
        !header
    ) {

        return null;

    }


    const partes =
        header.split(";");


    for (
        const parte of partes
    ) {

        const [clave, ...resto] =
            parte.trim().split("=");


        if (
            clave === nombre
        ) {

            return resto
                .join("=")
                .trim();

        }

    }


    return null;

}


/* ---------------------------------------------------------------------
   Helpers base64 <-> ArrayBuffer

   Trabajamos sobre bytes (no sobre strings UTF-16) para que el
   cifrado y el transporte del IV/ciphertext sean deterministas.
--------------------------------------------------------------------- */

function base64ABuffer(
    base64
) {

    const binario =
        atob(base64);


    const bytes =
        new Uint8Array(
            binario.length
        );


    for (
        let i = 0;
        i < binario.length;
        i++
    ) {

        bytes[i] =
            binario.charCodeAt(i);

    }


    return bytes.buffer;

}


function bufferABase64(
    buffer
) {

    const bytes =
        new Uint8Array(buffer);


    let binario = "";


    for (
        let i = 0;
        i < bytes.length;
        i++
    ) {

        binario +=
            String.fromCharCode(
                bytes[i]
            );

    }


    return btoa(binario);

}


/* ---------------------------------------------------------------------
   Cifrado AES-GCM (crypto.subtle)

   La clave maestra vive solo en env.ENCRYPTION_KEY (Secret), como
   base64 de 32 bytes. El token cifrado se serializa como:
       base64(iv) + "." + base64(ciphertext)
--------------------------------------------------------------------- */

async function importarClave(
    env
) {

    const material =
        base64ABuffer(
            env.ENCRYPTION_KEY
        );


    return crypto.subtle.importKey(
        "raw",
        material,
        {
            name: "AES-GCM"
        },
        false,
        [
            "encrypt",
            "decrypt"
        ]
    );

}


async function cifrarToken(
    env,
    textoPlano
) {

    const clave =
        await importarClave(env);


    const iv =
        crypto.getRandomValues(
            new Uint8Array(12)
        );


    const cifrado =
        await crypto.subtle.encrypt(
            {
                name: "AES-GCM",
                iv
            },
            clave,
            new TextEncoder().encode(
                textoPlano
            )
        );


    return (
        bufferABase64(iv.buffer) +
        "." +
        bufferABase64(cifrado)
    );

}


async function descifrarToken(
    env,
    textoCifrado
) {

    try {

        const [
            ivBase64,
            ctBase64
        ] =
            textoCifrado.split(".");


        if (
            !ivBase64 ||
            !ctBase64
        ) {

            return null;

        }


        const clave =
            await importarClave(env);


        const iv =
            new Uint8Array(
                base64ABuffer(ivBase64)
            );


        const descifrado =
            await crypto.subtle.decrypt(
                {
                    name: "AES-GCM",
                    iv
                },
                clave,
                base64ABuffer(ctBase64)
            );


        return new TextDecoder().decode(
            descifrado
        );

    }
    catch (error) {

        console.error(
            "Fallo al descifrar el token (clave o datos inválidos)."
        );

        return null;

    }

}

/* ---------------------------------------------------------------------
   Llamadas a la API de Notion EN NOMBRE DEL USUARIO (Fase 3).

   Recibe el access_token YA DESCIFRADO del usuario (nunca el cifrado)
   y ejecuta la petición contra NOTION_API. Reutiliza NOTION_VERSION.

   Maneja 429 (rate limit ~3 req/s de Notion) reintentando según el
   header Retry-After, con un número acotado de reintentos.

   Devuelve { status, body }. No lanza por códigos de error HTTP: el
   llamador decide según status. NO loguea el token.
--------------------------------------------------------------------- */

async function llamarNotionUsuario(
    token,
    endpoint,
    options = {}
) {

    const maxReintentos = 3;

    for (
        let intento = 0;
        intento <= maxReintentos;
        intento++
    ) {

        let respuesta;

        try {

            respuesta =
                await fetch(
                    `${NOTION_API}${endpoint}`,
                    {
                        ...options,

                        headers: {

                            "Authorization":
                                `Bearer ${token}`,

                            "Content-Type":
                                "application/json",

                            "Notion-Version":
                                NOTION_VERSION,

                            ...(options.headers || {})

                        }
                    }
                );

        }
        catch (error) {

            console.error(
                "Error de red al llamar a Notion (endpoint):",
                endpoint
            );

            return {
                status: 502,
                body: {
                    message:
                        "No fue posible comunicarse con Notion."
                }
            };

        }

        /*
         * Rate limit: reintentar respetando Retry-After (segundos).
         * Si se agotan los reintentos, se devuelve el 429 al llamador.
         */
        if (
            respuesta.status === 429 &&
            intento < maxReintentos
        ) {

            const retryAfter =
                Number(
                    respuesta.headers.get("Retry-After")
                ) || 1;

            await new Promise(
                resolve =>
                    setTimeout(
                        resolve,
                        retryAfter * 1000
                    )
            );

            continue;

        }

        const texto =
            await respuesta.text();

        let body;

        try {

            body =
                texto
                    ? JSON.parse(texto)
                    : {};

        }
        catch {

            body = {
                message:
                    "Notion devolvió una respuesta no JSON."
            };

        }

        return {
            status: respuesta.status,
            body
        };

    }

    /*
     * Solo se alcanza si se agotaron los reintentos por 429
     * sin un return previo (defensivo).
     */
    return {
        status: 429,
        body: {
            message:
                "Notion está limitando las solicitudes (rate limit)."
        }
    };

}

/* ---------------------------------------------------------------------
   Resolver dónde crear la página raíz "Academic Hub" (Fase 3, D-F3-2-bis a).

   Notion OAuth con owner=user NO entrega una ubicación: la integración
   solo puede escribir en las páginas que el usuario compartió con ella.
   Usamos POST /v1/search (filtrado a páginas) para encontrar la primera
   página accesible y crear la raíz como subpágina de ella.

   Devuelve:
     { ok: true, paginaId }        si hay una página accesible
     { ok: false, motivo: "..." }  si no hay ninguna o falla la búsqueda

   NO crea nada; solo localiza el padre. No loguea el token.
--------------------------------------------------------------------- */

async function resolverPaginaPadre(
    token
) {

    const resultado =
        await llamarNotionUsuario(
            token,
            "/search",
            {
                method: "POST",
                body: JSON.stringify({
                    filter: {
                        value: "page",
                        property: "object"
                    },
                    page_size: 20
                })
            }
        );

    if (
        resultado.status !== 200 ||
        !resultado.body ||
        !Array.isArray(resultado.body.results)
    ) {

        return {
            ok: false,
            motivo: "busqueda_fallida"
        };

    }

    /*
     * Buscar la primera página que NO sea ya una subpágina de otra
     * base de datos (parent de tipo page_id o workspace), para crear
     * "Academic Hub" en un lugar razonable. Cualquier página accesible
     * sirve como padre válido para una subpágina.
     */
    const paginas =
        resultado.body.results.filter(
            item =>
                item &&
                item.object === "page" &&
                item.id &&
                item.archived !== true
        );

    if (
        paginas.length === 0
    ) {

        return {
            ok: false,
            motivo: "sin_pagina_accesible"
        };

    }

    return {
        ok: true,
        paginaId: paginas[0].id
    };

}

/* ---------------------------------------------------------------------
   Asegurar la página raíz "Academic Hub" (Fase 3, idempotente).

   - Si en D1 ya hay pagina_raiz_id, verifica que siga viva en Notion.
     Si existe y no está archivada, la reutiliza (no duplica).
     Si fue borrada/archivada, la recrea.
   - Si no hay ID, resuelve el padre (resolverPaginaPadre) y crea la
     página, guardando el ID y avanzando init_estado a 'pagina_creada'.

   Devuelve:
     { ok: true, paginaRaizId }
     { ok: false, motivo: "..." }   (p. ej. sin_pagina_accesible)
--------------------------------------------------------------------- */

const TITULO_PAGINA_RAIZ = "Academic Hub";

async function asegurarPaginaRaiz(
    env,
    usuarioId,
    token,
    estructura
) {

    /* --- 1. ¿Ya existe un ID guardado? Verificarlo. --- */

    if (
        estructura &&
        estructura.pagina_raiz_id
    ) {

        const verif =
            await llamarNotionUsuario(
                token,
                `/pages/${estructura.pagina_raiz_id}`,
                { method: "GET" }
            );

        /*
         * 200 y no archivada -> sigue viva, se reutiliza.
         * (Notion devuelve archived:true si se mandó a papelera.)
         */
                if (
            verif.status === 200 &&
            verif.body &&
            verif.body.archived !== true
        ) {

            // B: asegurar que la URL quede guardada (si falta o cambió).
            if (
                verif.body.url &&
                verif.body.url !== estructura.pagina_raiz_url
            ) {

                await guardarEstructura(
                    env,
                    usuarioId,
                    {
                        pagina_raiz_url:
                            verif.body.url
                    }
                );

            }

            return {
                ok: true,
                paginaRaizId:
                    estructura.pagina_raiz_id
            };

        }


        /*
         * Si fue borrada/archivada (404 o archived:true), se cae
         * al bloque de creación para recrearla.
         */
    }

    /* --- 2. Resolver dónde crearla (página padre accesible). --- */

    const padre =
        await resolverPaginaPadre(
            token
        );

    if (
        !padre.ok
    ) {

        return {
            ok: false,
            motivo: padre.motivo
        };

    }

    /* --- 3. Crear la página "Academic Hub" como subpágina. --- */

    const creacion =
        await llamarNotionUsuario(
            token,
            "/pages",
            {
                method: "POST",
                body: JSON.stringify({
                    parent: {
                        type: "page_id",
                        page_id: padre.paginaId
                    },
                    properties: {
                        title: [
                            {
                                text: {
                                    content:
                                        TITULO_PAGINA_RAIZ
                                }
                            }
                        ]
                    }
                })
            }
        );

    if (
        creacion.status !== 200 ||
        !creacion.body ||
        !creacion.body.id
    ) {

        return {
            ok: false,
            motivo: "error_crear_pagina"
        };

    }

    /* --- 4. Persistir el ID y avanzar la máquina de estados. --- */

    await guardarEstructura(
        env,
        usuarioId,
        {
            pagina_raiz_id:
                creacion.body.id,
            pagina_raiz_url:
                creacion.body.url ?? null,
            init_estado:
                "pagina_creada"
        }
    );


    return {
        ok: true,
        paginaRaizId:
            creacion.body.id
    };

}

/* ---------------------------------------------------------------------
   Esquemas de las 3 bases de datos (Fase 3).

   ACTIVIDADES: esquema REAL que usa el frontend (decisión 1a). Los
   nombres son literales y deben coincidir EXACTAMENTE con api.js
   (crearEntregaEnNotion / mapearEntrega). "Esquema de Repasos" es
   plural. No se incluyen "Completada" ni "Identificador" (no se usan).

   CONFIGURACION y SESIONES: mínimas (JSON embebido, decisión D-F3-1):
   una propiedad de texto "Datos" guarda el JSON de la colección.
--------------------------------------------------------------------- */

const ESQUEMA_ACTIVIDADES = {
    "Actividad": { title: {} },
    "Materia": { select: {} },
    "Tipo": { select: {} },
    "Importancia": {
        select: {
            options: [
                { name: "Alta" },
                { name: "Media" },
                { name: "Baja" }
            ]
        }
    },
    "Esquema de Repasos": {
        select: {
            options: [
                { name: "0" },
                { name: "1" },
                { name: "2" },
                { name: "4" },
                { name: "Auto" }
            ]
        }
    },
    "Fecha de Entrega": { date: {} }
};

const ESQUEMA_JSON_EMBEBIDO = {
    "Nombre": { title: {} },
    "Datos": { rich_text: {} },
    "Actualizado": { date: {} }
};

/* ---------------------------------------------------------------------
   Crea una base de datos bajo la página raíz con el esquema dado.
   Devuelve { ok, id } o { ok:false, motivo }.
--------------------------------------------------------------------- */

async function crearBaseDatos(
    token,
    paginaRaizId,
    titulo,
    propiedades
) {

    const resultado =
        await llamarNotionUsuario(
            token,
            "/databases",
            {
                method: "POST",
                body: JSON.stringify({
                    parent: {
                        type: "page_id",
                        page_id: paginaRaizId
                    },
                    title: [
                        {
                            text: {
                                content: titulo
                            }
                        }
                    ],
                    properties: propiedades
                })
            }
        );

    if (
        resultado.status !== 200 ||
        !resultado.body ||
        !resultado.body.id
    ) {

        return {
            ok: false,
            motivo: "error_crear_db"
        };

    }

    return {
        ok: true,
        id: resultado.body.id
    };

}

/* ---------------------------------------------------------------------
   Verifica que una BD existente siga viva y tenga las propiedades
   esperadas; repara con PATCH las que falten (sin recrear la BD).
   Devuelve { ok:true } si vive (reparada o ya correcta),
   { ok:false } si no existe (para que el llamador la recree).
--------------------------------------------------------------------- */

async function verificarORepararBaseDatos(
    token,
    dbId,
    propiedadesEsperadas
) {

    const verif =
        await llamarNotionUsuario(
            token,
            `/databases/${dbId}`,
            { method: "GET" }
        );

    if (
        verif.status !== 200 ||
        !verif.body ||
        verif.body.archived === true
    ) {

        // No existe o archivada: el llamador debe recrearla.
        return { ok: false };

    }

    const existentes =
        verif.body.properties || {};

    const faltantes = {};

    for (
        const nombre of Object.keys(propiedadesEsperadas)
    ) {

        if (
            !existentes[nombre]
        ) {

            faltantes[nombre] =
                propiedadesEsperadas[nombre];

        }

    }

    if (
        Object.keys(faltantes).length > 0
    ) {

        // Reparar: añadir solo las propiedades que faltan.
        await llamarNotionUsuario(
            token,
            `/databases/${dbId}`,
            {
                method: "PATCH",
                body: JSON.stringify({
                    properties: faltantes
                })
            }
        );

    }

    return { ok: true };

}

/* ---------------------------------------------------------------------
   Asegura las 3 bases de datos bajo la página raíz (idempotente).
   Crea las que falten, verifica/repara las existentes, y persiste
   los IDs en D1. Devuelve { ok, estructura } o { ok:false, motivo }.
--------------------------------------------------------------------- */

async function asegurarBasesDatos(
    env,
    usuarioId,
    token,
    paginaRaizId,
    estructura
) {

    const definiciones = [
        {
            campo: "db_actividades",
            titulo: "Actividades",
            propiedades: ESQUEMA_ACTIVIDADES
        },
        {
            campo: "db_configuracion",
            titulo: "Configuración",
            propiedades: ESQUEMA_JSON_EMBEBIDO
        },
        {
            campo: "db_sesiones",
            titulo: "Sesiones de repaso",
            propiedades: ESQUEMA_JSON_EMBEBIDO
        }
    ];

    const ids = {
        db_actividades:
            estructura?.db_actividades ?? null,
        db_configuracion:
            estructura?.db_configuracion ?? null,
        db_sesiones:
            estructura?.db_sesiones ?? null
    };

    for (
        const def of definiciones
    ) {

        const idActual =
            ids[def.campo];

        let necesitaCrear =
            !idActual;

        if (
            idActual
        ) {

            const verif =
                await verificarORepararBaseDatos(
                    token,
                    idActual,
                    def.propiedades
                );

            // Si no existe, hay que recrearla.
            necesitaCrear =
                !verif.ok;

        }

        if (
            necesitaCrear
        ) {

            const creada =
                await crearBaseDatos(
                    token,
                    paginaRaizId,
                    def.titulo,
                    def.propiedades
                );

            if (
                !creada.ok
            ) {

                // Guardar lo avanzado antes de abortar (idempotencia).
                await guardarEstructura(
                    env,
                    usuarioId,
                    {
                        ...ids,
                        init_estado: "bd_parciales"
                    }
                );

                return {
                    ok: false,
                    motivo: creada.motivo
                };

            }

            ids[def.campo] =
                creada.id;

            // Persistir incrementalmente cada ID creado.
            await guardarEstructura(
                env,
                usuarioId,
                {
                    ...ids,
                    init_estado: "bd_parciales"
                }
            );

        }

    }

    return {
        ok: true,
        ids
    };

}


/* ---------------------------------------------------------------------
   Hash de sesión

   SHA-256 del sessionId, devuelto como hex. La cookie lleva el
   sessionId en claro; la CLAVE en KV es session:<hash>. Así un
   volcado del KV no permite reconstruir cookies válidas.
--------------------------------------------------------------------- */

async function hashSesion(
    sessionId
) {

    const digest =
        await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(
                sessionId
            )
        );


    const bytes =
        new Uint8Array(digest);


    let hex = "";


    for (
        let i = 0;
        i < bytes.length;
        i++
    ) {

        hex +=
            bytes[i]
                .toString(16)
                .padStart(2, "0");

    }


    return hex;

}


/* ---------------------------------------------------------------------
   INSTRUMENTACION DIAGNOSTICA (temporal) — huella del state.

   Calcula SHA-256 del state y devuelve SOLO los primeros 12 caracteres
   hexadecimales (48 bits). Sirve para correlacionar login<->callback en
   los logs SIN registrar nunca el state original ni permitir
   reconstruirlo. No afecta el flujo OAuth.
--------------------------------------------------------------------- */

async function huellaState(
    state
) {

    const digest =
        await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(
                String(state)
            )
        );


    const bytes =
        new Uint8Array(digest);


    let hex = "";


    for (
        let i = 0;
        i < bytes.length;
        i++
    ) {

        hex +=
            bytes[i]
                .toString(16)
                .padStart(2, "0");

    }


    return hex.slice(0, 12);

}


/* ---------------------------------------------------------------------
   Acceso a D1 (usuarios y conexiones)
--------------------------------------------------------------------- */

async function upsertUsuario(
    env,
    {
        usuario_id,
        nombre,
        avatar_url
    }
) {

    const ahora =
        Date.now();


    await env.DB
        .prepare(
            `INSERT INTO usuarios
                (usuario_id, nombre, avatar_url, creado_en, ultimo_acceso)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(usuario_id) DO UPDATE SET
                nombre = excluded.nombre,
                avatar_url = excluded.avatar_url,
                ultimo_acceso = excluded.ultimo_acceso`
        )
        .bind(
            usuario_id,
            nombre ?? null,
            avatar_url ?? null,
            ahora,
            ahora
        )
        .run();

}


async function upsertConexion(
    env,
    {
        usuario_id,
        workspace_id,
        workspace_name,
        bot_id,
        token_cifrado
    }
) {

    const ahora =
        Date.now();


    await env.DB
        .prepare(
            `INSERT INTO conexiones
                (usuario_id, workspace_id, workspace_name, bot_id,
                 token_cifrado, estado, creado_en, actualizado_en)
             VALUES (?, ?, ?, ?, ?, 'activa', ?, ?)
             ON CONFLICT(usuario_id) DO UPDATE SET
                workspace_id = excluded.workspace_id,
                workspace_name = excluded.workspace_name,
                bot_id = excluded.bot_id,
                token_cifrado = excluded.token_cifrado,
                estado = 'activa',
                actualizado_en = excluded.actualizado_en`
        )
        .bind(
            usuario_id,
            workspace_id ?? null,
            workspace_name ?? null,
            bot_id ?? null,
            token_cifrado,
            ahora,
            ahora
        )
        .run();

}


async function obtenerConexion(
    env,
    usuarioId
) {

    return env.DB
        .prepare(
            `SELECT * FROM conexiones
             WHERE usuario_id = ?`
        )
        .bind(usuarioId)
        .first();

}


async function revocarConexion(
    env,
    usuarioId
) {

    await env.DB
        .prepare(
            `UPDATE conexiones
             SET estado = 'revocada',
                 token_cifrado = '',
                 actualizado_en = ?
             WHERE usuario_id = ?`
        )
        .bind(
            Date.now(),
            usuarioId
        )
        .run();

}

/* ---------------------------------------------------------------------
   Estructura de Notion por usuario (Fase 3).

   obtenerEstructura: lee la fila de init del usuario (o null).
   guardarEstructura: upsert parcial — solo actualiza los campos
   presentes en "campos", conservando los demás. Permite avanzar la
   máquina de estados paso a paso de forma idempotente.
--------------------------------------------------------------------- */

async function obtenerEstructura(
    env,
    usuarioId
) {

    return env.DB
        .prepare(
            `SELECT * FROM estructura_usuario
             WHERE usuario_id = ?`
        )
        .bind(usuarioId)
        .first();

}

async function guardarEstructura(
    env,
    usuarioId,
    campos
) {

    const actual =
        await obtenerEstructura(
            env,
            usuarioId
        );

        const fusion = {
        pagina_raiz_id:
            campos.pagina_raiz_id ??
            actual?.pagina_raiz_id ??
            null,

        pagina_raiz_url:
            campos.pagina_raiz_url ??
            actual?.pagina_raiz_url ??
            null,

        db_actividades:
            campos.db_actividades ??
            actual?.db_actividades ??
            null,

        db_configuracion:
            campos.db_configuracion ??
            actual?.db_configuracion ??
            null,

        db_sesiones:
            campos.db_sesiones ??
            actual?.db_sesiones ??
            null,

        esquema_version:
            campos.esquema_version ??
            actual?.esquema_version ??
            0,

        init_estado:
            campos.init_estado ??
            actual?.init_estado ??
            "pendiente"
    };

    await env.DB
        .prepare(
            `INSERT INTO estructura_usuario
                (usuario_id, pagina_raiz_id, pagina_raiz_url,
                 db_actividades, db_configuracion, db_sesiones,
                 esquema_version, init_estado, actualizado_en)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(usuario_id) DO UPDATE SET
                pagina_raiz_id = excluded.pagina_raiz_id,
                pagina_raiz_url = excluded.pagina_raiz_url,
                db_actividades = excluded.db_actividades,
                db_configuracion = excluded.db_configuracion,
                db_sesiones = excluded.db_sesiones,
                esquema_version = excluded.esquema_version,
                init_estado = excluded.init_estado,
                actualizado_en = excluded.actualizado_en`
        )
        .bind(
            usuarioId,
            fusion.pagina_raiz_id,
            fusion.pagina_raiz_url,
            fusion.db_actividades,
            fusion.db_configuracion,
            fusion.db_sesiones,
            fusion.esquema_version,
            fusion.init_estado,
            Date.now()
        )
        .run();

    return fusion;

}


/* ---------------------------------------------------------------------
   resolverUsuario — resuelve la sesión actual a un usuario + conexión

   Lee la cookie "session", calcula el hash, busca la sesión en KV y
   carga la conexión en D1. Devuelve null si algo falta o la conexión
   no está activa. El token cifrado queda en conexion.token_cifrado
   para uso interno; NUNCA se expone al frontend.
--------------------------------------------------------------------- */

async function resolverUsuario(
    request,
    env
) {

    const sessionId =
        leerCookie(
            request,
            "session"
        );


    if (
        !sessionId
    ) {

        return null;

    }


    const hash =
        await hashSesion(sessionId);


    const sesionTexto =
        await env.OAUTH_KV.get(
            `session:${hash}`
        );


    if (
        sesionTexto === null
    ) {

        return null;

    }


    let sesion;


    try {

        sesion =
            JSON.parse(sesionTexto);

    }
    catch {

        return null;

    }


    const usuarioId =
        sesion.usuario_id;


    if (
        !usuarioId
    ) {

        return null;

    }


    const conexion =
        await obtenerConexion(
            env,
            usuarioId
        );


    if (
        !conexion ||
        conexion.estado !== "activa"
    ) {

        return null;

    }


    return {
        usuarioId,
        conexion
    };

}


export default {

    async fetch(
        request,
        env
    ) {

        if (
            request.method ===
            "OPTIONS"
        ) {

            return new Response(
                null,
                {
                    status: 204,
                    headers:
                        corsHeaders(env)
                }
            );

        }


        const url =
            new URL(
                request.url
            );


        /* =================================================
           GET /auth/login — inicia el flujo OAuth
        ================================================= */

        if (
            request.method === "GET" &&
            url.pathname === "/auth/login"
        ) {

            const state =
                crypto.randomUUID();


            // Guardamos el state para validarlo en el callback (anti-CSRF).
            await env.OAUTH_KV.put(
                `state:${state}`,
                "1",
                {
                    expirationTtl: 600
                }
            );


            // --- INSTRUMENTACION DIAGNOSTICA (temporal) ---
            console.log(
                JSON.stringify({
                    evento: "oauth_state_created",
                    state_fp: await huellaState(state),
                    colo: request.cf?.colo ?? null,
                    ts: new Date().toISOString(),
                    kv_put: "ok"
                })
            );


            const authorizeUrl =
                new URL(
                    `${NOTION_API}/oauth/authorize`
                );

            authorizeUrl.searchParams.set(
                "client_id",
                env.NOTION_CLIENT_ID
            );

            authorizeUrl.searchParams.set(
                "response_type",
                "code"
            );

            authorizeUrl.searchParams.set(
                "owner",
                "user"
            );

            authorizeUrl.searchParams.set(
                "redirect_uri",
                env.REDIRECT_URI
            );

            authorizeUrl.searchParams.set(
                "state",
                state
            );


            return new Response(
                null,
                {
                    status: 302,
                    headers: {
                        "Location":
                            authorizeUrl.toString()
                    }
                }
            );

        }


        /* =================================================
           GET / — callback OAuth o health check

           Si trae ?code & ?state -> es el callback de Notion.
           Si no -> responde "ok" (sirve como health check).
        ================================================= */

        if (
            request.method === "GET" &&
            url.pathname === "/"
        ) {

            const code =
                url.searchParams.get(
                    "code"
                );

            const state =
                url.searchParams.get(
                    "state"
                );


            if (
                !code ||
                !state
            ) {

                return new Response(
                    "ok",
                    {
                        status: 200,
                        headers: {
                            "Content-Type":
                                "text/plain"
                        }
                    }
                );

            }


            // --- INSTRUMENTACION DIAGNOSTICA (temporal) ---
            const stateFp =
                await huellaState(state);

            console.log(
                JSON.stringify({
                    evento: "oauth_callback_received",
                    state_fp: stateFp,
                    colo: request.cf?.colo ?? null,
                    cf_ray:
                        request.headers.get("cf-ray") ?? null,
                    ts: new Date().toISOString()
                })
            );


            /* --- Validar state (anti-CSRF, un solo uso) --- */

            const stateGuardado =
                await env.OAUTH_KV.get(
                    `state:${state}`
                );


            // --- INSTRUMENTACION DIAGNOSTICA (temporal) ---
            console.log(
                JSON.stringify({
                    evento: "oauth_state_lookup",
                    state_fp: stateFp,
                    colo: request.cf?.colo ?? null,
                    resultado:
                        stateGuardado === null
                            ? "miss"
                            : "hit",
                    ts: new Date().toISOString()
                })
            );


            if (
                stateGuardado === null
            ) {

                return jsonResponse(
                    {
                        message:
                            "State inválido o expirado (posible CSRF)."
                    },
                    403,
                    env
                );

            }


            // State válido: lo consumimos para que no se reutilice.
            await env.OAUTH_KV.delete(
                `state:${state}`
            );


            // --- INSTRUMENTACION DIAGNOSTICA (temporal) ---
            console.log(
                JSON.stringify({
                    evento: "oauth_state_consumed",
                    state_fp: stateFp,
                    kv_delete: "ok",
                    ts: new Date().toISOString()
                })
            );


            /* --- Intercambio de code por access_token --- */

            const credenciales =
                btoa(
                    `${env.NOTION_CLIENT_ID}:${env.NOTION_CLIENT_SECRET}`
                );


            let tokenRespuesta;


            try {

                tokenRespuesta =
                    await fetch(
                        `${NOTION_API}/oauth/token`,
                        {
                            method: "POST",

                            headers: {

                                "Authorization":
                                    `Basic ${credenciales}`,

                                "Content-Type":
                                    "application/json",

                                "Notion-Version":
                                    NOTION_VERSION

                            },

                            body:
                                JSON.stringify({
                                    grant_type:
                                        "authorization_code",

                                    code,

                                    redirect_uri:
                                        env.REDIRECT_URI
                                })
                        }
                    );

            }
            catch (error) {

                console.error(
                    "Error al contactar el endpoint de token de Notion:",
                    error
                );

                return jsonResponse(
                    {
                        message:
                            "No fue posible comunicarse con Notion."
                    },
                    502,
                    env
                );

            }


            const tokenTexto =
                await tokenRespuesta.text();


            let tokenData;


            try {

                tokenData =
                    tokenTexto
                        ? JSON.parse(tokenTexto)
                        : {};

            }
            catch {

                tokenData = {};

            }


            if (
                !tokenRespuesta.ok ||
                !tokenData.access_token
            ) {

                // No logueamos el cuerpo porque puede contener datos sensibles.
                console.error(
                    "Intercambio de token fallido. HTTP:",
                    tokenRespuesta.status
                );

                return jsonResponse(
                    {
                        message:
                            "El intercambio de token con Notion falló."
                    },
                    502,
                    env
                );

            }


            /* --- Identidad del usuario (D5) ---

               La identidad es owner.user.id de la respuesta del token.
               Sin ese id no podemos asociar la conexión a un usuario.
            */

            const usuarioId =
                tokenData.owner?.user?.id;

            const nombre =
                tokenData.owner?.user?.name;

            const avatarUrl =
                tokenData.owner?.user?.avatar_url;


            const workspaceId =
                tokenData.workspace_id;

            const workspaceName =
                tokenData.workspace_name;

            const botId =
                tokenData.bot_id;


            if (
                !usuarioId
            ) {

                console.error(
                    "La respuesta de token no trae owner.user.id; no podemos identificar al usuario."
                );

                return jsonResponse(
                    {
                        message:
                            "No fue posible identificar al usuario a partir de la respuesta de Notion."
                    },
                    502,
                    env
                );

            }


            // NO logueamos el token en claro; solo marcamos el éxito.
            console.log(
                "Intercambio OAuth exitoso. workspace_id:",
                workspaceId
            );


            /* --- Persistencia (Fase 2) ---

               Ciframos el access_token con AES-GCM antes de guardarlo
               en D1. El texto plano del token nunca se persiste ni se
               loguea.
            */

            const tokenCifrado =
                await cifrarToken(
                    env,
                    tokenData.access_token
                );


            await upsertUsuario(
                env,
                {
                    usuario_id: usuarioId,
                    nombre,
                    avatar_url: avatarUrl
                }
            );


            await upsertConexion(
                env,
                {
                    usuario_id: usuarioId,
                    workspace_id: workspaceId,
                    workspace_name: workspaceName,
                    bot_id: botId,
                    token_cifrado: tokenCifrado
                }
            );


            /* --- Sesión endurecida (D7) ---

               La cookie lleva el sessionId en claro, pero la CLAVE en
               KV es session:<hash SHA-256 del sessionId>. El valor no
               incluye el token; solo el usuario_id y la marca de tiempo.
            */

            const sessionId =
                crypto.randomUUID();


            const hashSessionId =
                await hashSesion(sessionId);


            await env.OAUTH_KV.put(
                `session:${hashSessionId}`,
                JSON.stringify({
                    usuario_id:
                        usuarioId,

                    creado:
                        Date.now()
                }),
                {
                    expirationTtl: SESION_TTL
                }
            );


            /* --- Redirección de vuelta al frontend + cookie ---

               Cookie cross-site (SameSite=None; Secure) porque el worker
               y el frontend están en orígenes distintos. Esto adelanta la
               cookie cross-site del riesgo #8, dentro del Camino A decidido.
            */

            return new Response(
                null,
                {
                    status: 302,
                    headers: {

                        "Location":
                            `${env.FRONTEND_ORIGIN}/?auth=ok`,

                        "Set-Cookie":
                            `session=${sessionId}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${SESION_TTL}`

                    }
                }
            );

        }


        /* =================================================
           GET /auth/session — estado de la sesión
        ================================================= */

        if (
            request.method === "GET" &&
            url.pathname === "/auth/session"
        ) {

            const resuelto =
                await resolverUsuario(
                    request,
                    env
                );


            if (
                resuelto
            ) {

                // Datos de perfil desde la tabla usuarios (nunca el token).
                const usuario =
                    await env.DB
                        .prepare(
                            `SELECT nombre, avatar_url FROM usuarios
                             WHERE usuario_id = ?`
                        )
                        .bind(
                            resuelto.usuarioId
                        )
                        .first();


                return jsonResponse(
                    {
                        autenticado: true,

                        usuario_id:
                            resuelto.usuarioId,

                        workspace_id:
                            resuelto.conexion
                                .workspace_id,

                        workspace_name:
                            resuelto.conexion
                                .workspace_name ?? null,

                        nombre:
                            usuario
                                ? usuario.nombre
                                : null,

                        avatar_url:
                            usuario
                                ? usuario.avatar_url
                                : null
                    },
                    200,
                    env
                );

            }


            return jsonResponse(
                {
                    autenticado: false
                },
                200,
                env
            );

        }


        /* =================================================
           POST /auth/logout — cierra la sesión
        ================================================= */

        if (
            request.method === "POST" &&
            url.pathname === "/auth/logout"
        ) {

            const sessionId =
                leerCookie(
                    request,
                    "session"
                );


            /*
             * Resultado de la eliminación en KV. Si no hay cookie,
             * no hay sesión que borrar y se considera correcto.
             */
            let kvOk = true;


            if (
                sessionId
            ) {

                // La clave en KV es el hash del sessionId (D7).
                const hash =
                    await hashSesion(
                        sessionId
                    );


                /*
                 * Un fallo de KV NO debe impedir la expiración de la
                 * cookie. Capturamos el error, marcamos kvOk=false y
                 * continuamos para expirar la cookie igualmente.
                 * No registramos el sessionId ni el hash.
                 */
                try {

                    await env.OAUTH_KV.delete(
                        `session:${hash}`
                    );

                }
                catch (error) {

                    kvOk = false;

                    console.error(
                        "No se pudo eliminar la sesión en KV durante el logout."
                    );

                }

            }


            /*
             * La cookie SIEMPRE se expira (best-effort), haya o no
             * fallado KV. Si KV no confirmó la eliminación, se responde
             * 500 { ok:false } para no afirmar un cierre completo.
             * logout NO toca D1: conserva token y datos (D8).
             */
            return new Response(
                JSON.stringify({
                    ok: kvOk
                }),
                {
                    status:
                        kvOk
                            ? 200
                            : 500,

                    headers: {

                        ...corsHeaders(env),

                        // Expira la cookie en el navegador.
                        "Set-Cookie":
                            `session=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0`

                    }
                }
            );

        }


        /* =================================================
           POST /auth/disconnect — revoca la conexión

           A diferencia de logout, marca la conexión como 'revocada' y
           borra el token cifrado en D1. NO elimina datos ni la base de
           datos de Notion (§6.5). Decisión D8.
        ================================================= */

        if (
            request.method === "POST" &&
            url.pathname === "/auth/disconnect"
        ) {

            const resuelto =
                await resolverUsuario(
                    request,
                    env
                );


            if (
                !resuelto
            ) {

                return jsonResponse(
                    {
                        message:
                            "No autenticado."
                    },
                    401,
                    env
                );

            }


            await revocarConexion(
                env,
                resuelto.usuarioId
            );


            // Invalida la sesión en KV (clave = hash del sessionId).
            const sessionId =
                leerCookie(
                    request,
                    "session"
                );


            if (
                sessionId
            ) {

                const hash =
                    await hashSesion(
                        sessionId
                    );


                await env.OAUTH_KV.delete(
                    `session:${hash}`
                );

            }


            return new Response(
                JSON.stringify({
                    ok: true,

                    desconectado: true
                }),
                {
                    status: 200,

                    headers: {

                        ...corsHeaders(env),

                        // Expira la cookie en el navegador.
                        "Set-Cookie":
                            `session=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0`

                    }
                }
            );

        }

        /* =================================================
           POST /init — inicialización idempotente de la
           estructura de Notion del usuario (Fase 3).

           Valida sesión, toma un lock por usuario, y asegura
           página raíz + 3 bases de datos. Reanuda según
           init_estado y nunca duplica. Marca 'completo' solo
           tras verificar los 3 IDs de BD.
        ================================================= */

        if (
            request.method === "POST" &&
            url.pathname === "/init"
        ) {

            const resuelto =
                await resolverUsuario(
                    request,
                    env
                );

            if (
                !resuelto
            ) {

                return jsonResponse(
                    {
                        message:
                            "No autenticado."
                    },
                    401,
                    env
                );

            }

            const usuarioId =
                resuelto.usuarioId;

            /* --- Si ya está completo, responder sin rehacer. --- */

            const estructuraPrevia =
                await obtenerEstructura(
                    env,
                    usuarioId
                );

                        if (
                estructuraPrevia &&
                estructuraPrevia.init_estado === "completo"
            ) {

                let urlEspacio =
                    estructuraPrevia.pagina_raiz_url;

                /*
                 * Autorreparación: si la url falta (fila creada antes
                 * de la columna), obtenerla de Notion una sola vez.
                 */
                if (
                    !urlEspacio &&
                    estructuraPrevia.pagina_raiz_id
                ) {

                    const token =
                        await descifrarToken(
                            env,
                            resuelto.conexion.token_cifrado
                        );

                    if (token) {

                        const verif =
                            await llamarNotionUsuario(
                                token,
                                `/pages/${estructuraPrevia.pagina_raiz_id}`,
                                { method: "GET" }
                            );

                        if (
                            verif.status === 200 &&
                            verif.body &&
                            verif.body.url
                        ) {

                            urlEspacio =
                                verif.body.url;

                            await guardarEstructura(
                                env,
                                usuarioId,
                                {
                                    pagina_raiz_url:
                                        urlEspacio
                                }
                            );

                        }

                    }

                }

                return jsonResponse(
                    {
                        estado: "completo",
                        pagina_raiz_url:
                            urlEspacio ?? null,
                        db_actividades:
                            estructuraPrevia.db_actividades,
                        db_configuracion:
                            estructuraPrevia.db_configuracion,
                        db_sesiones:
                            estructuraPrevia.db_sesiones
                    },
                    200,
                    env
                );

            }

            /* --- Lock por usuario (evita init concurrentes). --- */

            const claveLock =
                `init_lock:${usuarioId}`;

            const lockExistente =
                await env.OAUTH_KV.get(
                    claveLock
                );

            if (
                lockExistente
            ) {

                return jsonResponse(
                    {
                        estado: "en_progreso"
                    },
                    202,
                    env
                );

            }

            // TTL corto: si el worker muere, el lock expira solo.
            await env.OAUTH_KV.put(
                claveLock,
                "1",
                { expirationTtl: 60 }
            );

            try {

                /* --- Token descifrado (solo en memoria). --- */

                const token =
                    await descifrarToken(
                        env,
                        resuelto.conexion.token_cifrado
                    );

                if (
                    !token
                ) {

                    return jsonResponse(
                        {
                            message:
                                "No fue posible preparar la conexión con Notion."
                        },
                        500,
                        env
                    );

                }

                /* --- Paso 1: página raíz. --- */

                const raiz =
                    await asegurarPaginaRaiz(
                        env,
                        usuarioId,
                        token,
                        estructuraPrevia
                    );

                if (
                    !raiz.ok
                ) {

                    return jsonResponse(
                        {
                            estado:
                                raiz.motivo === "sin_pagina_accesible"
                                    ? "sin_pagina_accesible"
                                    : "error",
                            motivo: raiz.motivo
                        },
                        200,
                        env
                    );

                }

                /* --- Paso 2: las 3 bases de datos. --- */

                const estructuraActual =
                    await obtenerEstructura(
                        env,
                        usuarioId
                    );

                const bases =
                    await asegurarBasesDatos(
                        env,
                        usuarioId,
                        token,
                        raiz.paginaRaizId,
                        estructuraActual
                    );

                if (
                    !bases.ok
                ) {

                    return jsonResponse(
                        {
                            estado: "error",
                            motivo: bases.motivo
                        },
                        200,
                        env
                    );

                }

                /* --- Verificación final: los 3 IDs presentes. --- */

                if (
                    !bases.ids.db_actividades ||
                    !bases.ids.db_configuracion ||
                    !bases.ids.db_sesiones
                ) {

                    return jsonResponse(
                        {
                            estado: "error",
                            motivo: "verificacion_incompleta"
                        },
                        200,
                        env
                    );

                }

                /* --- Marcar completo + versión de esquema. --- */

                await guardarEstructura(
                    env,
                    usuarioId,
                    {
                        pagina_raiz_id:
                            raiz.paginaRaizId,
                        db_actividades:
                            bases.ids.db_actividades,
                        db_configuracion:
                            bases.ids.db_configuracion,
                        db_sesiones:
                            bases.ids.db_sesiones,
                        esquema_version: 1,
                        init_estado: "completo"
                    }
                );

                const estructuraFinal =
                    await obtenerEstructura(
                        env,
                        usuarioId
                    );

                return jsonResponse(
                    {
                        estado: "completo",
                        pagina_raiz_url:
                            estructuraFinal?.pagina_raiz_url ?? null,
                        db_actividades:
                            bases.ids.db_actividades,
                        db_configuracion:
                            bases.ids.db_configuracion,
                        db_sesiones:
                            bases.ids.db_sesiones
                    },
                    200,
                    env
                );
            }
            finally {

                // Liberar el lock pase lo que pase.
                await env.OAUTH_KV.delete(
                    claveLock
                );

            }

        }

        /* =================================================
           OPERACIÓN NO RECONOCIDA
        ================================================= */

        return jsonResponse(
            {
                message:
                    "Operación no permitida."
            },
            404,
            env
        );

    }

};
