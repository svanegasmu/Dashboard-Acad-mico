/* =========================================================
   API / NOTION
========================================================= */


// api.js

/* =========================================================
   API / NOTION
========================================================= */


/* =========================================================
   ESQUEMA DE REPASOS
========================================================= */

/**
 * Normaliza el valor de "Esquema de Repasos"
 * a una de las opciones existentes en Notion:
 * "0", "1", "2", "4" o "Auto".
 *
 * Un valor ausente o desconocido se normaliza a "Auto".
 */
function normalizarEsquemaRepaso(
    valor
) {

    const normalizado =
        String(
            valor ?? ""
        )
            .trim()
            .toLowerCase();


    if (
        normalizado === "0" ||
        normalizado === "1" ||
        normalizado === "2" ||
        normalizado === "4"
    ) {
        return normalizado;
    }


    return "Auto";

}


/**
 * Ejecuta una petición contra el Cloudflare Worker.
 *
 * El frontend solamente conoce las operaciones
 * permitidas por el Worker.
 */
async function request(
    endpoint,
    options = {}
) {

    const response =
        await fetch(
            CONFIG.notion.workerUrl +
            endpoint,
            {
                ...options,

                headers: {

                    "Content-Type":
                        "application/json",

                    ...(options.headers || {})

                }

            }
        );


    if (!response.ok) {

        let mensaje =
            `Error ${response.status}`;


        try {

            const errorData =
                await response.json();


            if (
                errorData &&
                errorData.message
            ) {

                mensaje =
                    errorData.message;

            }

        }
        catch (error) {

            console.warn(
                "No fue posible interpretar " +
                "la respuesta de error del Worker.",
                error
            );

        }


        throw new Error(
            mensaje
        );

    }


    return await response.json();

}


/**
 * Obtiene todas las actividades.
 *
 * La paginación existente se conserva:
 * - page_size
 * - start_cursor
 * - has_more
 * - next_cursor
 */
async function obtenerEntregas() {

    const endpoint =
        "/query";


    const entregas = [];

    const cursoresVistos =
        new Set();

    let siguienteCursor =
        undefined;


    do {

        const cuerpo = {

            page_size: 100

        };


        if (
            siguienteCursor
        ) {

            cuerpo.start_cursor =
                siguienteCursor;

        }


        const respuesta =
            await request(
                endpoint,
                {

                    method: "POST",

                    body:
                        JSON.stringify(
                            cuerpo
                        )

                }
            );


        /*
         * Una respuesta incompleta o malformada no debe
         * interpretarse como una lista vacía ni entregarse
         * como resultado completo.
         */
        if (
            !respuesta ||
            typeof respuesta !== "object" ||
            Array.isArray(respuesta) ||
            !Array.isArray(respuesta.results) ||
            typeof respuesta.has_more !== "boolean"
        ) {

            throw new Error(
                "Notion devolvió una respuesta inválida o incompleta al consultar las actividades."
            );

        }


        entregas.push(
            ...respuesta.results
        );


        if (
            !respuesta.has_more
        ) {

            siguienteCursor =
                undefined;

            continue;

        }


        if (
            typeof respuesta.next_cursor !== "string" ||
            respuesta.next_cursor.trim() === ""
        ) {

            throw new Error(
                "Notion indicó más resultados pero no entregó un cursor válido."
            );

        }


        if (
            cursoresVistos.has(
                respuesta.next_cursor
            )
        ) {

            throw new Error(
                "Notion repitió un cursor de paginación; la consulta no puede considerarse completa."
            );

        }


        cursoresVistos.add(
            respuesta.next_cursor
        );

        siguienteCursor =
            respuesta.next_cursor;


    } while (
        siguienteCursor
    );


    return entregas.map(
        mapearEntrega
    );

}


/**
 * Convierte una página de Notion
 * al modelo interno de la aplicación.
 */
function mapearEntrega(
    page
) {

    const props =
        page.properties || {};


    return {

        id:
            page.id,


        actividad:
            props["Actividad"]
                ?.title?.[0]
                ?.plain_text
            ?? "",


        materia:
            props["Materia"]
                ?.select?.name
            ?? "Sin materia",


        tipo:
            props["Tipo"]
                ?.select?.name
            ?? "Tarea",


        importancia:
            props["Importancia"]
                ?.select?.name
            ?? "Sin prioridad",


        fechaEntrega:
            props["Fecha de Entrega"]
                ?.date?.start
            ?? null,


        esquemaRepaso:
            normalizarEsquemaRepaso(
                props["Esquema de Repasos"]
                    ?.select?.name
            ),


        completada:
            false

    };

}


/**
 * Crea una nueva actividad en Notion.
 */
async function crearEntregaEnNotion(
    datos
) {

    const payload = {

        properties: {

            "Actividad": {

                title: [

                    {

                        text: {

                            content:
                                datos.actividad

                        }

                    }

                ]

            },


            "Materia": {

                select: {

                    name:
                        datos.materia

                }

            },


            "Tipo": {

                select: {

                    name:
                        datos.tipo

                }

            },


            "Importancia": {

                select: {

                    name:
                        datos.importancia

                }

            },


            "Esquema de Repasos": {

                select: {
                    name:
                        normalizarEsquemaRepaso(
                            datos.esquemaRepaso
                        )

                }

            },


            "Fecha de Entrega": {

                date: {

                    start:
                        datos.fechaEntrega

                }

            }

        }

    };


    return await request(
        "/pages",
        {

            method: "POST",

            body:
                JSON.stringify(
                    payload
                )

        }
    );

}


/**
 * Actualiza la fecha de entrega
 * de una actividad.
 */
async function actualizarFechaEntrega(
    pageId,
    nuevaFecha
) {

    if (
        !pageId ||
        !nuevaFecha
    ) {

        throw new Error(
            "Faltan datos para actualizar la fecha."
        );

    }


    const endpoint =
        `/pages/${formatearUuid(pageId)}/date`;


    const payload = {

        properties: {

            "Fecha de Entrega": {

                date: {

                    start:
                        nuevaFecha

                }

            }

        }

    };


    return await request(
        endpoint,
        {

            method: "PATCH",

            body:
                JSON.stringify(
                    payload
                )

        }
    );

}


/**
 * Archiva una página de Notion.
 *
 * Posteriormente será utilizada por
 * completarYEliminar().
 */
async function archivarEntrega(
    pageId
) {

    if (!pageId) {

        throw new Error(
            "No se recibió el ID de la actividad."
        );

    }


    const endpoint =
        `/pages/${formatearUuid(pageId)}/archive`;


    return await request(
        endpoint,
        {

            method: "PATCH",

            body:
                JSON.stringify({

                    archived: true

                })

        }
    );

}