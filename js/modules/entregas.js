/* =========================================================
   GESTIÓN DE ENTREGAS
========================================================= */
let _entregasCache = [];
let _filtroActivo = null;


/**
 * Carga todas las entregas desde Notion.
 */
async function cargarEntregas() {
    try {
        mostrarEstadoCarga();

        const entregas =
            await obtenerEntregas();

        const entregasProcesadas =
            procesarEntregas(
                entregas
            );

        const entregasOrdenadas =
            ordenarEntregas(
                entregasProcesadas
            );

        const metricas =
            calcularMetricas(
                entregasProcesadas
            );

        mostrarMetricas(
            metricas
        );

        mostrarEntregas(
            entregasOrdenadas.filter(
                entrega =>
                    !entrega.esVencida
            )
        );

        const vencidas =
            entregasOrdenadas.filter(
                entrega =>
                    entrega.esVencida
            );

        mostrarEntregasVencidas(
            vencidas
        );
        _entregasCache =
            entregasOrdenadas;

        return entregas;

    } catch (error) {

        console.error(
            "Error al cargar entregas:",
            error
        );

        mostrarEstadoError(
            error
        );

        return null;
    }
}

/**
 * Procesa las entregas y añade
 * información calculada.
 */
function procesarEntregas(resultados) {

    return resultados.map(
        entrega => {

            const fechaEntrega =
                entrega.fechaEntrega;


            const diasRestantes =
                calcularDiasRestantes(
                    fechaEntrega
                );


            const esVencida =
                estaVencida(
                    fechaEntrega
                );


            const urgente =
                !esVencida &&
                diasRestantes !== null &&
                diasRestantes <= 1;


            let pesoPrioridad = 0;


            if (
                entrega.importancia ===
                "Alta"
            ) {

                pesoPrioridad = 3;

            }

            else if (
                entrega.importancia ===
                "Media"
            ) {

                pesoPrioridad = 2;

            }

            else if (
                entrega.importancia ===
                "Baja"
            ) {

                pesoPrioridad = 1;

            }


            return {

                ...entrega,

                diasRestantes,

                esVencida,

                urgente,

                pesoPrioridad

            };

        }
    );
}


/**
 * Calcula las métricas generales.
 */
function calcularMetricas(entregas) {

    const metricas = {

        total: entregas.length,

        urgentes: 0,

        altas: 0,

        vencidas: 0

    };


    entregas.forEach(
        entrega => {

            if (
                entrega.importancia ===
                "Alta"
            ) {

                metricas.altas++;

            }


            if (entrega.urgente) {

                metricas.urgentes++;

            }


            if (entrega.esVencida) {

                metricas.vencidas++;

            }

        }
    );


    return metricas;
}


/**
 * Ordena las actividades:
 *
 * 1. Fechas válidas antes que sin fecha.
 * 2. Fecha más cercana primero.
 * 3. En caso de empate, mayor prioridad.
 */
function ordenarEntregas(entregas) {

    return [...entregas].sort(
        (a, b) => {

            if (
                a.diasRestantes === null &&
                b.diasRestantes !== null
            ) {

                return 1;
            }


            if (
                a.diasRestantes !== null &&
                b.diasRestantes === null
            ) {

                return -1;
            }


            if (
                a.diasRestantes === null &&
                b.diasRestantes === null
            ) {

                return (
                    b.pesoPrioridad -
                    a.pesoPrioridad
                );
            }


            if (
                a.diasRestantes !==
                b.diasRestantes
            ) {

                return (
                    a.diasRestantes -
                    b.diasRestantes
                );
            }


            return (
                b.pesoPrioridad -
                a.pesoPrioridad
            );
        }
    );
}


/**
 * Envía una nueva actividad a Notion.
 */
async function enviarANotion(event) {

    event.preventDefault();


    /* =====================================================
       OBTENER DATOS DEL FORMULARIO
    ===================================================== */

    const actividad =
        document
            .getElementById("actividad")
            .value
            .trim();


    const materia =
        document
            .getElementById("materia")
            .value
            .trim();


    const tipo =
        document
            .getElementById("tipo")
            .value;


    const importancia =
        document
            .getElementById("importancia")
            .value;


    const fecha =
        document
            .getElementById("fecha")
            .value;


    const hora =
        document
            .getElementById("hora")
            .value;


    const esquemaRepaso =
        document
            .getElementById("esquema-repaso")
            .value;


    const fechaEntrega =
        combinarFechaHora(
            fecha,
            hora
        );


    /* =====================================================
       VALIDACIONES
    ===================================================== */

    if (!actividad) {

        mostrarMensaje(
            "Debes ingresar el nombre de la actividad."
        );

        return;
    }


    if (!materia) {

        mostrarMensaje(
            "Debes ingresar la materia."
        );

        return;
    }


    if (!fechaEntrega) {

        mostrarMensaje(
            "Debes ingresar una fecha de entrega."
        );

        return;
    }

    const fechaEntregaObjeto =
    convertirAFecha(
        fechaEntrega
    );


if (
    !fechaEntregaObjeto ||
    fechaEntregaObjeto <= new Date()
) {

    mostrarMensaje(
        "La fecha y hora de entrega deben ser futuras."
    );

    return;
}

    /* =====================================================
       DATOS DE LA ACTIVIDAD
    ===================================================== */

    const datosEntrega = {

        actividad,

        materia,

        tipo,

        importancia,

        fechaEntrega,

        esquemaRepaso

    };


    /* =====================================================
       GUARDAR EN NOTION
    ===================================================== */

    let actividadCreadaEnNotion =
        false;


    try {

       const paginaCreada =
    await crearEntregaEnNotion(
        datosEntrega
    );


    actividadCreadaEnNotion =
        true;


const entregaCreada = {

    id:
        paginaCreada.id,

    actividad,

    materia,

    tipo,

    importancia,

    fechaEntrega,

    esquemaRepaso

};


console.log(
    "✅ Actividad creada:",
    entregaCreada
);


/* =================================================
   LIMPIAR FORMULARIO
================================================= */

const formulario =
    document.getElementById(
        "form-actividad"
    );


if (formulario) {

    formulario.reset();

}


/* =================================================
   ACTUALIZAR ENTREGAS Y CRONOGRAMA
================================================= */

const entregasActualizadas =
    await cargarEntregas();


if (
    !Array.isArray(
        entregasActualizadas
    )
) {

    throw new Error(
        "No se pudieron actualizar las entregas locales."
    );

}


if (
    typeof regenerarRepasosSeguro ===
    "function"
) {

    await regenerarRepasosSeguro(
        entregasActualizadas
    );

    console.log(
        "🧠 Cronograma de repasos recalculado."
    );

}


/* =================================================
   IR A ENTREGAS
================================================= */

switchTab(
    "entregas"
);


mostrarMensaje(
    "Actividad creada y cronograma actualizado correctamente."
);


    }
    catch (error) {

        console.error(
            "Error al crear entrega:",
            error
        );


        if (
            actividadCreadaEnNotion
        ) {

            mostrarMensaje(
                "La actividad fue creada en Notion, pero no se pudo actualizar el cronograma local. " +
                "No es necesario volver a crearla."
            );

        }
        else {

            mostrarMensaje(
                "No se pudo registrar la actividad: " +
                error.message
            );

        }

    }

}


/**
 * Reprograma una actividad.
 *
 * Esta primera versión utiliza prompt.
 * Posteriormente construiremos un modal
 * propio para hacerlo más profesional.
 */
async function reprogramarTarea(
    pageId,
    nombreActividad,
    tipo
) {

    const nuevaFecha =
        prompt(
            `Nueva fecha para "${nombreActividad}"\n\n` +
            `Formato: AAAA-MM-DD HH:MM`
        );


    if (!nuevaFecha) {
        return;
    }


    const partes =
        nuevaFecha.trim().split(" ");


    const fecha =
        partes[0];


    const hora =
        partes[1] || "00:00";


    if (
        !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ) {

        mostrarMensaje(
            "La fecha debe tener el formato AAAA-MM-DD."
        );

        return;
    }


    if (
        !/^\d{2}:\d{2}$/.test(hora)
    ) {

        mostrarMensaje(
            "La hora debe tener el formato HH:MM."
        );

        return;
    }


    const fechaFinal =
        combinarFechaHora(
            fecha,
            hora
        );


    const fechaFinalObjeto =
        convertirAFecha(
            fechaFinal
        );


    if (
        !fechaFinalObjeto ||
        fechaFinalObjeto <= new Date()
    ) {

        mostrarMensaje(
            "La fecha y hora de entrega deben ser futuras."
        );

        return;
    }


    let reprogramacionRemotaConfirmada =
        false;

    let falloPersistenciaInvalidacion =
        false;

    let actividadReprogramadaId =
        null;


    try {

        /*
         * Conservar un conjunto local válido antes de modificar
         * las sesiones. estadoRepasos.actividades contiene el
         * último conjunto utilizado correctamente por el motor.
         */
        let entregasLocales =
            null;


        if (
            Array.isArray(
                estadoRepasos.actividades
            ) &&
            estadoRepasos.ultimaGeneracion !== null
        ) {

            entregasLocales =
                estadoRepasos.actividades.map(
                    entrega => {

                        if (
                            String(
                                entrega.id
                            ) === String(pageId)
                        ) {

                            return {
                                ...entrega,
                                fechaEntrega:
                                    fechaFinal
                            };

                        }


                        return {
                            ...entrega
                        };

                    }
                );

        }


        await actualizarFechaEntrega(
            pageId,
            fechaFinal
        );


        reprogramacionRemotaConfirmada =
            true;

        actividadReprogramadaId =
            formatearUuid(
                String(pageId)
            );


        /*
         * Primero intentamos obtener el conjunto actualizado
         * desde Notion. Si la carga falla, reutilizamos el
         * conjunto local ya válido y solamente actualizamos
         * la fecha de la actividad reprogramada.
         *
         * Nunca convertimos null en [].
         */
        const entregasCargadas =
            await cargarEntregas();


        const entregasActualizadas =
            Array.isArray(
                entregasCargadas
            )
                ? entregasCargadas
                : entregasLocales;


        if (
            !Array.isArray(
                entregasActualizadas
            )
        ) {

            throw new Error(
                "No fue posible obtener un conjunto válido de entregas para regenerar los repasos."
            );

        }


        /*
         * Solo después de disponer de datos válidos se
         * invalidan los repasos pendientes calculados con
         * la fecha anterior. El historial completado se
         * conserva.
         */
        if (
            Array.isArray(
                estadoRepasos.sesiones
            )
        ) {

            /*
             * La operación remota ya fue confirmada. No se
             * restauran las sesiones antiguas si falla la
             * persistencia local porque dejarían de ser válidas
             * para la nueva fecha.
             */
            estadoRepasos.sesiones =
                estadoRepasos.sesiones.filter(
                    sesion =>
                        String(
                            sesion.actividadId
                        ) !== String(pageId) ||
                        sesion.estado ===
                        "completado"
                );


            const guardado =
                guardarSesionesRepaso();


            if (
                !guardado
            ) {

                falloPersistenciaInvalidacion =
                    true;


                registrarInvalidacionPendiente(
                    actividadReprogramadaId
                );


                console.error(
                    "❌ No se pudo persistir la invalidación local de repasos tras reprogramar."
                );

            }

        }


        await regenerarRepasosSeguro(
            entregasActualizadas
        );


        /*
         * La regeneración pudo persistir la invalidación
         * pendiente. Si ya no queda pendiente, la operación
         * local terminó correctamente.
         */
        falloPersistenciaInvalidacion =
            invalidacionEstaPendiente(
                actividadReprogramadaId
            );


        if (
            falloPersistenciaInvalidacion
        ) {

            mostrarMensaje(
                "La actividad fue reprogramada en Notion, pero no se pudo completar el guardado local de la invalidación de repasos. La invalidación queda pendiente y se aplicará en el próximo guardado exitoso. Si el almacenamiento local continúa fallando, las sesiones podrían reaparecer al recargar."
            );

        }
        else {

            mostrarMensaje(
                "Actividad reprogramada correctamente."
            );

        }

    } catch (error) {

        console.error(
            "Error al reprogramar la actividad:",
            error
        );


        if (
            reprogramacionRemotaConfirmada
        ) {

            if (
                invalidacionEstaPendiente(
                    actividadReprogramadaId
                )
            ) {

                mostrarMensaje(
                    "La actividad fue reprogramada en Notion, pero no se pudo completar el guardado local de la invalidación de repasos. La invalidación queda pendiente. No es necesario volver a reprogramarla."
                );

            }
            else {

                mostrarMensaje(
                    "La actividad fue reprogramada en Notion, pero no se pudo actualizar el cronograma local. " +
                    "No es necesario volver a reprogramarla."
                );

            }

        }
        else {

            mostrarMensaje(
                "Ocurrió un error al reprogramar la actividad."
            );

        }

    }
}


/**
 * Archiva una actividad.
 */
async function completarYEliminar(
    pageId,
    nombreActividad
) {

    const confirmar =
        await mostrarConfirmacion(
            `¿Deseas archivar "${nombreActividad}"?`
    );

    if (!confirmar) {
        return;
    }


    let archivadoRemotoConfirmado =
        false;

    let falloPersistenciaInvalidacion =
        false;

    let actividadArchivadaId =
        null;


    try {

    await archivarEntrega(
        pageId
    );


    archivadoRemotoConfirmado =
        true;


    actividadArchivadaId =
        formatearUuid(
            String(pageId)
        );


    /*
     * La actividad ya fue archivada correctamente en Notion.
     * La invalidación de sus repasos pendientes debe ocurrir
     * aquí y no depender de una regeneración posterior.
     *
     * El historial completado se conserva; únicamente se
     * eliminan las sesiones pendientes de esta actividad.
     */
    if (
    Array.isArray(
        estadoRepasos.sesiones
    )
) {

    estadoRepasos.sesiones =
        estadoRepasos.sesiones.filter(
            sesion => {

                if (!sesion) {
                    return false;
                }


                /*
                 * El historial completado se conserva.
                 */
                if (
                    sesion.estado ===
                    "completado"
                ) {
                    return true;
                }


                /*
                 * Comparar ambos identificadores
                 * utilizando la misma normalización UUID.
                 */
                const sesionActividadId =
                    formatearUuid(
                        String(
                            sesion.actividadId
                        )
                    );


                /*
                 * Si pertenece a la actividad archivada,
                 * eliminar la sesión pendiente.
                 *
                 * Las sesiones de otras actividades
                 * permanecen intactas.
                 */
                return (
                    sesionActividadId !==
                    actividadArchivadaId
                );

            }
        );


    const guardado =
        guardarSesionesRepaso();


    if (
        !guardado
    ) {

        falloPersistenciaInvalidacion =
            true;


        registrarInvalidacionPendiente(
            actividadArchivadaId
        );


        console.error(
            "❌ No se pudo persistir la invalidación local de repasos tras archivar."
        );

    }

}


    const entregasActualizadas =
        await cargarEntregas();


    if (
        !Array.isArray(
            entregasActualizadas
        )
    ) {

        throw new Error(
            "No se pudieron actualizar las entregas locales tras archivar."
        );

    }


    /*
     * Excluir el ID archivado incluso si la consulta
     * posterior todavía devuelve la actividad por
     * consistencia eventual. Así no se recrean sus
     * sesiones durante esta regeneración.
     */
    const entregasSinActividadArchivada =
        entregasActualizadas.filter(
            entrega => {

                if (
                    !entrega ||
                    typeof entrega !==
                    "object"
                ) {
                    return true;
                }

                const entregaId =
                    entrega.id ??
                    entrega.idActividad ??
                    entrega.identificador;

                if (
                    entregaId === undefined ||
                    entregaId === null ||
                    String(entregaId).trim() === ""
                ) {
                    return true;
                }

                return (
                    formatearUuid(
                        String(entregaId)
                    ) !== actividadArchivadaId
                );

            }
        );


        await regenerarRepasosSeguro(
            entregasSinActividadArchivada
        );


    /*
     * La regeneración pudo persistir la invalidación
     * pendiente. Si ya no queda pendiente, la operación
     * local terminó correctamente.
     */
    falloPersistenciaInvalidacion =
        invalidacionEstaPendiente(
            actividadArchivadaId
        );


    if (
        falloPersistenciaInvalidacion
    ) {

        mostrarMensaje(
            "La actividad fue archivada en Notion, pero no se pudo completar el guardado local de la invalidación de repasos. La invalidación queda pendiente y se aplicará en el próximo guardado exitoso. Si el almacenamiento local continúa fallando, las sesiones podrían reaparecer al recargar."
        );

    }
    else {

        mostrarMensaje(
            "Actividad archivada correctamente."
        );

    }

}
catch (error) {

    console.error(
        "Error al archivar:",
        error
    );


    if (
        archivadoRemotoConfirmado
    ) {

        if (
            invalidacionEstaPendiente(
                actividadArchivadaId
            )
        ) {

            mostrarMensaje(
                "La actividad fue archivada en Notion, pero no se pudo completar el guardado local de la invalidación de repasos. La invalidación queda pendiente. No es necesario volver a archivarla."
            );

        }
        else {

            mostrarMensaje(
                "La actividad fue archivada en Notion, pero no se pudo actualizar el cronograma local. " +
                "No es necesario volver a archivarla."
            );

        }

    }
    else {

        mostrarMensaje(
            "No se pudo archivar la actividad:\n" +
            error.message
        );

    }

}
}

function aplicarFiltroEntregas() {

    if (
        !Array.isArray(
            _entregasCache
        )
    ) {
        return;
    }

    const pendientes =
        _entregasCache.filter(
            e => !e.esVencida
        );

    const vencidas =
        _entregasCache.filter(
            e => e.esVencida
        );

    if (
        _filtroActivo === null ||
        _filtroActivo === "total"
    ) {

        mostrarEntregas(
            pendientes
        );

        mostrarEntregasVencidas(
            vencidas
        );

        return;

    }

    if (
        _filtroActivo === "vencidas"
    ) {

        mostrarEntregas(
            []
        );

        mostrarEntregasVencidas(
            vencidas
        );

        const vencidosBox =
            document.getElementById(
                "vencidos-box"
            );

        if (
            vencidosBox
        ) {

            vencidosBox.scrollIntoView({
                behavior: "smooth"
            });

        }

        return;

    }

    const filtradas =
        pendientes.filter(
            e => {

                if (
                    _filtroActivo ===
                    "urgentes"
                ) {
                    return (
                        e.diasRestantes !== null &&
                        e.diasRestantes <= 1
                    );
                }

                if (
                    _filtroActivo ===
                    "altas"
                ) {
                    return (
                        e.importancia ===
                        "Alta"
                    );
                }

                return true;

            }
        );

    mostrarEntregas(
        filtradas
    );

    mostrarEntregasVencidas(
        []
    );

}
