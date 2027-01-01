/* =========================================================
   AUTENTICACIÓN / NOTION OAUTH
========================================================= */

// auth.js

/*
 * La sesión del worker OAuth se maneja mediante una
 * cookie HttpOnly cross-site, por lo que todas las
 * peticiones usan credentials: "include".
 */


/*
 * Última sesión conocida devuelta por /auth/session.
 *
 * comprobarSesion() la actualiza en cada llamada. Queda
 * disponible para futuras funciones de interfaz (p. ej.
 * un menú de cuenta) SIN realizar peticiones de red
 * adicionales. No altera el gate de autenticación.
 */
let sesionActual = null;


/**
 * Devuelve la última sesión conocida (o null si aún no
 * se ha comprobado). Solo lectura para la interfaz.
 */
function obtenerSesionActual() {

    return sesionActual;

}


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

            sesionActual = {

                autenticado: false

            };

            return sesionActual;

        }


        sesionActual =
            await respuesta.json();

        return sesionActual;

    } catch (error) {

        console.error(
            "❌ No se pudo verificar la sesión:",
            error
        );

        sesionActual = {

            autenticado: false

        };

        return sesionActual;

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

    /*
     * Distinguimos tres escenarios (hallazgos D1/D3):
     *  - Éxito confirmado: HTTP ok y { ok:true }.
     *  - Respuesta del servidor no satisfactoria (p. ej. 500):
     *    hubo respuesta, el backend ya intentó expirar la cookie,
     *    así que recargamos para sincronizar, avisando que no se
     *    pudo confirmar la eliminación en el servidor.
     *  - Fallo de red (sin respuesta): no se conoce el resultado;
     *    avisamos y NO recargamos.
     */
    let huboRespuesta = false;
    let exito = false;


    try {

        const respuesta =
            await fetch(
                CONFIG.auth.baseUrl +
                "/auth/logout",
                {

                    method: "POST",

                    credentials: "include"

                }
            );


        huboRespuesta = true;


        if (respuesta.ok) {

            const datos =
                await respuesta
                    .json()
                    .catch(
                        () => ({})
                    );

            exito =
                Boolean(
                    datos &&
                    datos.ok === true
                );

        }

    } catch (error) {

        // Fallo de red: no hubo respuesta del servidor.
        console.error(
            "❌ No se pudo cerrar la sesión:",
            error
        );

    }


    if (exito) {

        // Éxito confirmado: limpiar estado local y recargar.
        sesionActual = null;

        window.location.reload();

        return;

    }


    if (huboRespuesta) {

        /*
         * El servidor respondió sin confirmar la eliminación
         * (p. ej. 500). La cookie ya se intentó expirar en el
         * backend, así que recargamos para sincronizar el estado
         * local con el del navegador, pero avisamos.
         */
        mostrarMensaje(
            "No se pudo confirmar el cierre de sesión en el servidor. " +
            "Se recargará la aplicación para sincronizar el estado."
        );

        window.location.reload();

        return;

    }


    /*
     * Fallo de red sin respuesta: resultado desconocido.
     * No recargamos para no aparentar un cierre que no ocurrió.
     */
    mostrarMensaje(
        "No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo."
    );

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

/**
 * Llama al endpoint /init del worker OAuth para crear o
 * verificar la estructura de Notion del usuario (página
 * raíz + 3 bases de datos). Idempotente en el backend.
 *
 * Devuelve el objeto de estado del backend:
 *   { estado: "completo", db_* }         estructura lista
 *   { estado: "sin_pagina_accesible" }   falta compartir página
 *   { estado: "en_progreso" }            otro init corriendo
 *   { estado: "error", motivo }          fallo recuperable
 * Ante fallo de red devuelve { estado: "error", motivo: "red" }.
 */
async function inicializarEstructura() {

    try {

        const respuesta =
            await fetch(
                CONFIG.auth.baseUrl +
                "/init",
                {
                    method: "POST",
                    credentials: "include"
                }
            );

        const datos =
            await respuesta
                .json()
                .catch(
                    () => ({})
                );

        if (
            datos &&
            datos.estado
        ) {

            return datos;

        }

        return {
            estado: "error",
            motivo: "respuesta_invalida"
        };

    }
    catch (error) {

        console.error(
            "❌ No se pudo inicializar la estructura en Notion:",
            error
        );

        return {
            estado: "error",
            motivo: "red"
        };

    }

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

    window.obtenerSesionActual =
        obtenerSesionActual;

    window.iniciarSesionNotion =
        iniciarSesionNotion;

    window.inicializarEstructura =
        inicializarEstructura;

    window.cerrarSesion =
        cerrarSesion;

    window.desconectarNotion =
        desconectarNotion;

}
