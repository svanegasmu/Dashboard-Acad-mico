// config.js

/*
 * Selección de worker por hostname (decisión D4).
 *
 * En el hostname de desarrollo se activa el flujo
 * OAuth contra el worker nuevo. En cualquier otro
 * caso (producción en academic-hub.pages.dev) se
 * conserva el comportamiento actual apuntando al
 * worker de producción, sin OAuth.
 */

const HOSTNAME_DESARROLLO =
    "dashboard-academico.svanegasmu.workers.dev";


const WORKER_OAUTH_URL =
    "https://academic-hub-api-oauth.svanegasmu.workers.dev";


const WORKER_PRODUCCION_URL =
    "https://academic-hub-api.svanegasmu.workers.dev";


const ES_DESARROLLO =
    typeof window !== "undefined" &&
    window.location &&
    window.location.hostname ===
    HOSTNAME_DESARROLLO;


const CONFIG = {

    notion: {

        workerUrl:
            ES_DESARROLLO
                ? WORKER_OAUTH_URL
                : WORKER_PRODUCCION_URL

    },


    auth: {

        baseUrl:
            ES_DESARROLLO
                ? WORKER_OAUTH_URL
                : "",

        clientId:
            "441d872b-594c-8152-91e5-00370413f041"

    }

};
