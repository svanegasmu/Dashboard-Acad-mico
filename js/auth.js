/* =========================================================
   AUTENTICACIÓN / NOTION OAUTH
========================================================= */

// auth.js

/*
 * La sesión del worker OAuth se maneja mediante una
 * cookie HttpOnly cross-site, por lo que todas las
 * peticiones usan credentials: "include".
 */


/**
 * Comprueba si existe una sesión activa en el worker
 * OAuth.
 *
 * Devuelve el JSON { autenticado, workspace_id }. Si la
 * red falla o la respuesta es inválida, devuelve
 * { autenticado: false } para no romper la aplicación.
 */
async function comprobarSesion() {

    try {

        const respuesta =
            await fetch(
                CONFIG.auth.baseUrl +
                "/auth/session",
                {

                    credentials: "include"

                }
            );


        if (!respuesta.ok) {

            console.error(
                "❌ La verificación de sesión respondió con estado",
                respuesta.status
            );

            return {

                autenticado: false

            };

        }


        return await respuesta.json();

    } catch (error) {

        console.error(
            "❌ No se pudo verificar la sesión:",
            error
        );

        return {

            autenticado: false

        };

    }

}


/**
 * Inicia el flujo de autenticación con Notion.
 *
 * Es una navegación top-level (no fetch) para que la
 * cookie fijada en el callback quede asociada al
 * navegador.
 */
function iniciarSesionNotion() {

    window.location.href =
        CONFIG.auth.baseUrl +
        "/auth/login";

}


/**
 * Cierra la sesión activa en el worker OAuth y recarga
 * la aplicación para que el gate vuelva a mostrar la
 * pantalla de login.
 */
async function cerrarSesion() {

    try {

        await fetch(
            CONFIG.auth.baseUrl +
            "/auth/logout",
            {

                method: "POST",

                credentials: "include"

            }
        );

    } catch (error) {

        console.error(
            "❌ No se pudo cerrar la sesión:",
            error
        );

    }


    window.location.reload();

}


/**
 * Desconecta Notion llamando al endpoint que revoca el
 * token en D1 y recarga la aplicación para que el gate
 * vuelva a mostrar la pantalla de login.
 *
 * A diferencia de cerrarSesion (que solo cierra la
 * sesión conservando la conexión), aquí la conexión con
 * Notion queda revocada y el token inutilizado.
 */
async function desconectarNotion() {

    try {

        await fetch(
            CONFIG.auth.baseUrl +
            "/auth/disconnect",
            {

                method: "POST",

                credentials: "include"

            }
        );

    } catch (error) {

        console.error(
            "❌ No se pudo desconectar Notion:",
            error
        );

    }


    window.location.reload();

}


/* =========================================================
   EXPORTACIÓN GLOBAL
========================================================= */

/*
 * Exponer API pública.
 */

if (typeof window !== "undefined") {

    window.comprobarSesion =
        comprobarSesion;

    window.iniciarSesionNotion =
        iniciarSesionNotion;

    window.cerrarSesion =
        cerrarSesion;

    window.desconectarNotion =
        desconectarNotion;

}
