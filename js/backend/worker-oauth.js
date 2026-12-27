/* =====================================================================
   Worker OAuth — Academic Hub (Fase 1: OAuth base)

   Worker NUEVO, en paralelo al de producción (worker.js). No lo
   reemplaza. Implementa el flujo OAuth público de Notion:

     GET  /auth/login    -> redirige al consentimiento de Notion
     GET  /               -> callback OAuth (si trae ?code&state) o health check
     GET  /auth/session  -> estado de la sesión actual
     POST /auth/logout   -> cierra la sesión

   Configuración (se lee de env / wrangler.toml):
     env.NOTION_CLIENT_ID      (var pública)
     env.NOTION_CLIENT_SECRET  (SECRET: wrangler secret put ...)
     env.REDIRECT_URI          (var pública, raíz del worker)
     env.FRONTEND_ORIGIN       (var pública, origen exacto del frontend)
     env.OAUTH_KV              (binding KV)
===================================================================== */


const NOTION_API =
    "https://api.notion.com/v1";

const NOTION_VERSION =
    "2022-06-28";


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


            /* --- Validar state (anti-CSRF, un solo uso) --- */

            const stateGuardado =
                await env.OAUTH_KV.get(
                    `state:${state}`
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


            const workspaceId =
                tokenData.workspace_id;


            // NO persistimos el access_token (eso es Fase 2).
            // NO logueamos el token en claro; solo marcamos el éxito.
            console.log(
                "Intercambio OAuth exitoso. workspace_id:",
                workspaceId
            );


            /* --- Sesión TEMPORAL mínima (Fase 1) ---

               Solo para cerrar el loop visual del login. Guardamos un
               JSON mínimo (sin el token) asociado a un sessionId.

               NOTA: la sesión robusta (cookie HttpOnly con hash del id,
               y persistencia del token cifrado) se implementa en Fase 2.
            */

            const sessionId =
                crypto.randomUUID();


            await env.OAUTH_KV.put(
                `session:${sessionId}`,
                JSON.stringify({
                    workspace_id:
                        workspaceId,

                    auth: true,

                    creado:
                        Date.now()
                }),
                {
                    expirationTtl: 3600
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
                            `session=${sessionId}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=3600`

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

            const sessionId =
                leerCookie(
                    request,
                    "session"
                );


            if (
                sessionId
            ) {

                const sesionTexto =
                    await env.OAUTH_KV.get(
                        `session:${sessionId}`
                    );


                if (
                    sesionTexto !== null
                ) {

                    let sesion;


                    try {

                        sesion =
                            JSON.parse(
                                sesionTexto
                            );

                    }
                    catch {

                        sesion = {};

                    }


                    return jsonResponse(
                        {
                            autenticado: true,

                            workspace_id:
                                sesion.workspace_id
                        },
                        200,
                        env
                    );

                }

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


            if (
                sessionId
            ) {

                await env.OAUTH_KV.delete(
                    `session:${sessionId}`
                );

            }


            return new Response(
                JSON.stringify({
                    ok: true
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
