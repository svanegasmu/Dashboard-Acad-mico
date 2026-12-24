
/* =========================================================
   ACADEMIC HUB - MOTOR DE REPASOS
   ---------------------------------------------------------
   Funciones principales:

   1. Analizar actividades pendientes.
   2. Obtener disponibilidad futura.
   3. Aplicar curva del olvido como referencia.
   4. No utilizar bloques pasados.
   5. No programar después de la entrega.
   6. Priorizar por urgencia + importancia.
   7. Dar prioridad a la primera sesión.
   8. Evitar que una actividad monopolice los bloques.
   9. Respetar disponibilidad recurrente y temporal.
   10. Evitar duplicados y solapamientos.
   11. Mantener el historial de sesiones completadas.
   ========================================================= */


/* =========================================================
   CONFIGURACIÓN
========================================================= */

const CONFIG_REPASOS = {

    intervalos: [1, 3, 7, 14],

    maximoRepasos: 4,

    diasUrgencia: 3,

    diasGeneracionHorarios: 60,

    toleranciaSolapamientoMs: 0,

    limiteNodosPlanificacionGlobal: 250000,

    limiteTiempoPlanificacionGlobalMs: 2500,

    pesoImportancia: {
        Alta: 3,
        Media: 2,
        Baja: 1
    },

    reposPorTipoAuto: {
        parcial: 4,
        exposición: 4,
        exposicion: 4,
        taller: 2,
        lectura: 2
    },

    reposPorTipoAutoPorDefecto: 2,

    claveStorage:
        "academic_hub_repasos",

    diasRetencionArchivados: 15,

};



/* =========================================================
   OBTENER MÁXIMO DE REPASOS POR ESQUEMA
========================================================= */

/**
 * Determina el número máximo de repasos permitidos
 * según el esquema configurado en la actividad.
 *
 * Reconoce "0", "1", "2", "4" y "Auto" sin
 * distinguir mayúsculas/minúsculas.
 *
 * Un valor ausente o desconocido se comporta
 * como "Auto" (máximo predeterminado).
 *
 * @param {string} esquema - Valor de esquemaRepaso: "0", "1", "2", "4", "Auto" o ausente
 * @returns {number} - Máximo de repasos (0, 1, 2, 4)
 */

/* =========================================================
   MODAL DE MENSAJES PERSONALIZADO
========================================================== */

function mostrarMensaje(texto) {

    const modal =
        document.getElementById(
            "modal-mensaje"
        );

    const textoElemento =
        document.getElementById(
            "modal-texto"
        );

    const botonAceptar =
        document.getElementById(
            "modal-boton-aceptar"
        );

    if (
        !modal ||
        !textoElemento ||
        !botonAceptar
    ) {

        console.error(
            "❌ No se encontró el contenedor del modal de mensajes"
        );

        alert(texto);
        return;

    }

    textoElemento.textContent =
        texto;

    modal.classList.add(
        "activo"
    );

    modal.setAttribute(
        "aria-hidden",
        "false"
    );

    const cerrarModal =
        () => {

            modal.classList.remove(
                "activo"
            );

            modal.setAttribute(
                "aria-hidden",
                "true"
            );

            botonAceptar.removeEventListener(
                "click",
                cerrarModal
            );

        };

    botonAceptar.addEventListener(
        "click",
        cerrarModal
    );

}

/* =========================================================
   MODAL DE CONFIRMACIÓN PERSONALIZADO
========================================================== */

function mostrarConfirmacion(texto) {

    return new Promise(
        resolve => {

            const modal =
                document.getElementById(
                    "modal-confirmacion"
                );

            const textoElemento =
                document.getElementById(
                    "modal-confirmacion-texto"
                );

            const botonAceptar =
                document.getElementById(
                    "modal-confirmacion-aceptar"
                );

            const botonCancelar =
                document.getElementById(
                    "modal-confirmacion-cancelar"
                );

            if (
                !modal ||
                !textoElemento ||
                !botonAceptar ||
                !botonCancelar
            ) {

                console.error(
                    "❌ No se encontró el contenedor del modal de confirmación"
                );

                resolve(
                    confirm(texto)
                );
                return;

            }

            textoElemento.textContent =
                texto;

            modal.classList.add(
                "activo"
            );

            modal.setAttribute(
                "aria-hidden",
                "false"
            );

            const cerrar =
                resultado => {

                    modal.classList.remove(
                        "activo"
                    );

                    modal.setAttribute(
                        "aria-hidden",
                        "true"
                    );

                    botonAceptar.removeEventListener(
                        "click",
                        alAceptar
                    );

                    botonCancelar.removeEventListener(
                        "click",
                        alCancelar
                    );

                    resolve(resultado);

                };

            const alAceptar =
                () =>
                    cerrar(true);

            const alCancelar =
                () =>
                    cerrar(false);

            botonAceptar.addEventListener(
                "click",
                alAceptar
            );

            botonCancelar.addEventListener(
                "click",
                alCancelar
            );

        }
    );

}

function obtenerMaxRepasos(esquema, tipo) {

    const normalizado =
        String(
            esquema ?? ""
        )
            .trim()
            .toLowerCase();

    const valor =
        Number(normalizado);

    if (
        normalizado !== "" &&
        normalizado !== "auto" &&
        (valor === 0 || valor === 1 || valor === 2 || valor === 4)
    ) {
        return valor;
    }

    const tipoNormalizado =
        String(
            tipo ?? ""
        )
            .trim()
            .toLowerCase();

    const porTipo =
        CONFIG_REPASOS
            .reposPorTipoAuto[
                tipoNormalizado
            ];

    if (
        porTipo === 0 ||
        porTipo === 1 ||
        porTipo === 2 ||
        porTipo === 4
    ) {
        return porTipo;
    }

    return CONFIG_REPASOS.reposPorTipoAutoPorDefecto;

}


/* =========================================================
   ESTADO DEL PLANIFICADOR
========================================================= */

let estadoRepasos = {

    actividades: [],

    bloquesDisponibles: [],

    sesiones: [],

    ultimaGeneracion: null,

    ultimaPlanificacion: null,

    errorUltimaPlanificacion: null,

    recuperacionFallida: false,

    invalidacionesPendientes: []

};


/* =========================================================
   INICIALIZACIÓN
   ========================================================= */

function inicializarRepasos() {

    console.log(
        "🧠 Inicializando motor de repasos..."
    );

    inicializarVaciarHistorial();


    const cargadas =
        cargarSesionesRepaso();


    if (!cargadas) {

        return false;

    }

    purgarArchivadasVencidas();

    renderizarCronogramaRepasos();
    renderizarHistorialArchivado();

    return true;

}


/* =========================================================
   ALMACENAMIENTO
   ========================================================= */

function obtenerClaveRepasos() {

    return CONFIG_REPASOS.claveStorage;

}


function cargarSesionesRepaso() {

    const sesionesAnteriores =
        estadoRepasos.sesiones;


    try {

        const datos =
            localStorage.getItem(
                obtenerClaveRepasos()
            );


        /*
         * Solo la ausencia real de la clave representa
         * un estado vacío legítimo. Una cadena vacía es
         * un dato inválido y debe pasar por JSON.parse().
         */
        if (
            datos === null ||
            datos === undefined
        ) {

            estadoRepasos.sesiones = [];

            estadoRepasos.recuperacionFallida =
                false;

            return true;

        }


        const sesiones =
            JSON.parse(datos);


        if (
            !Array.isArray(sesiones)
        ) {

            estadoRepasos.sesiones =
                sesionesAnteriores;

            estadoRepasos.recuperacionFallida =
                true;

            console.error(
                "❌ El almacenamiento de repasos no contiene un array válido."
            );


            mostrarMensaje(
                "No se pudo recuperar el historial de repasos porque los datos guardados tienen una estructura inválida. " +
                "No se modificará el contenido almacenado; el cronograma de repasos no se actualizará hasta corregirlo."
            );

            return false;

        }


                const estadosValidos =
            new Set([
                "pendiente",
                "completado"
            ]);

        const sesionesDescartadas =
            sesiones.filter(
                sesion =>
                    sesion &&
                    typeof sesion === "object" &&
                    sesion.actividadId !== undefined &&
                    !estadosValidos.has(
                        sesion.estado
                    )
            );

        if (
            sesionesDescartadas.length > 0
        ) {

            console.warn(
                "⚠️ Se descartaron sesiones con estado desconocido al cargar:",
                sesionesDescartadas.length,
                sesionesDescartadas.map(
                    s => s.estado
                )
            );

        }

        estadoRepasos.sesiones =
            sesiones.filter(
                sesion =>
                    sesion &&
                    typeof sesion === "object" &&
                    sesion.actividadId !== undefined &&
                    estadosValidos.has(
                        sesion.estado
                    )
            );



        estadoRepasos.recuperacionFallida =
            false;

        return true;

    }
    catch (error) {

        console.error(
            "❌ Error al cargar sesiones de repaso:",
            error
        );

        estadoRepasos.sesiones =
            sesionesAnteriores;

        estadoRepasos.recuperacionFallida =
            true;


        mostrarMensaje(
            "No se pudo recuperar el historial de repasos porque los datos guardados están dañados o no se pueden leer. " +
            "No se modificará el contenido almacenado; el cronograma de repasos no se actualizará hasta corregirlo."
        );

        return false;

    }

}

function normalizarIdActividadInvalidada(
    actividadId
) {

    return formatearUuid(
        String(
            actividadId ?? ""
        )
    );

}


function registrarInvalidacionPendiente(
    actividadId
) {

    const idNormalizado =
        normalizarIdActividadInvalidada(
            actividadId
        );


    if (!idNormalizado) {
        return;
    }


    if (
        !Array.isArray(
            estadoRepasos.invalidacionesPendientes
        )
    ) {

        estadoRepasos.invalidacionesPendientes =
            [];

    }


    if (
        !estadoRepasos.invalidacionesPendientes.includes(
            idNormalizado
        )
    ) {

        estadoRepasos.invalidacionesPendientes.push(
            idNormalizado
        );

    }

}


function invalidacionEstaPendiente(
    actividadId
) {

    const idNormalizado =
        normalizarIdActividadInvalidada(
            actividadId
        );


    return (
        Boolean(idNormalizado) &&
        Array.isArray(
            estadoRepasos.invalidacionesPendientes
        ) &&
        estadoRepasos.invalidacionesPendientes.includes(
            idNormalizado
        )
    );

}


function aplicarInvalidacionesPendientes() {

    if (
        !Array.isArray(
            estadoRepasos.invalidacionesPendientes
        ) ||
        estadoRepasos.invalidacionesPendientes.length === 0 ||
        !Array.isArray(
            estadoRepasos.sesiones
        )
    ) {

        return;

    }


    const idsInvalidados =
        new Set(
            estadoRepasos.invalidacionesPendientes
        );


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


                const sesionActividadId =
                    normalizarIdActividadInvalidada(
                        sesion.actividadId
                    );


                return !idsInvalidados.has(
                    sesionActividadId
                );

            }
        );

}


function guardarSesionesRepaso() {

    aplicarInvalidacionesPendientes();


    /*
     * Si el historial no pudo recuperarse, el contenido
     * almacenado debe conservarse intacto. Cualquier
     * escritura sobrescribiría datos que todavía podrían
     * recuperarse manualmente.
     */
    if (
        estadoRepasos.recuperacionFallida
    ) {

        console.error(
            "❌ Guardado bloqueado: el historial de repasos no se recuperó correctamente."
        );

        return false;

    }


    try {

        localStorage.setItem(
            obtenerClaveRepasos(),
            JSON.stringify(
                estadoRepasos.sesiones
            )
        );


        estadoRepasos.invalidacionesPendientes =
            [];


        return true;

    }
    catch (error) {

        console.error(
            "❌ Error al guardar sesiones de repaso:",
            error
        );

        return false;

    }

}

function purgarArchivadasVencidas() {

    if (
        !Array.isArray(
            estadoRepasos.sesiones
        )
    ) {
        return;
    }

    const hoy =
        new Date();

    const sesionesVigentes =
        estadoRepasos.sesiones.filter(
            sesion => {

                if (!sesion) {
                    return false;
                }

                if (
                    sesion.estado !== "completado" ||
                    sesion.archivada !== true
                ) {
                    return true;
                }

                const dias =
                    diferenciaDiasCalendario(
                        sesion.completadoEn,
                        hoy
                    );

                if (
                    dias === null
                ) {
                    return true;
                }

                return dias <
                    CONFIG_REPASOS.diasRetencionArchivados;

            }
        );

    if (
        sesionesVigentes.length ===
        estadoRepasos.sesiones.length
    ) {
        return;
    }

    estadoRepasos.sesiones =
        sesionesVigentes;

    guardarSesionesRepaso();

}

function sesionPendienteTieneBloqueVigente(
    sesion,
    bloques
) {

    if (
        !sesion ||
        !Array.isArray(bloques)
    ) {
        return false;
    }


    const inicioSesion =
        convertirAFecha(
            sesion.fechaProgramada
        );

    const finSesion =
        convertirAFecha(
            sesion.fechaFin
        );


    if (
        !inicioSesion ||
        !finSesion
    ) {
        return false;
    }


    return bloques.some(
        bloque => {

            if (!bloque) {
                return false;
            }


            const inicioBloque =
                convertirAFecha(
                    bloque.fechaInicio ??
                    bloque.inicio
                );

            const finBloque =
                convertirAFecha(
                    bloque.fechaFin ??
                    bloque.fin
                );


            if (
                !inicioBloque ||
                !finBloque
            ) {
                return false;
            }


            return (
                inicioBloque <= inicioSesion &&
                finBloque >= finSesion
            );

        }
    );

}


function sesionPendienteEsAsignable(
    sesion,
    actividad,
    bloques
) {

    if (
        !sesion ||
        !actividad ||
        sesion.estado !== "pendiente"
    ) {
        return false;
    }


    const inicioSesion =
        convertirAFecha(
            sesion.fechaProgramada
        );

    const finSesion =
        convertirAFecha(
            sesion.fechaFin
        );

    const entrega =
        convertirAFecha(
            actividad.limiteEntregaObjeto ??
            actividad.fechaEntregaObjeto ??
            obtenerFechaEntrega(
                actividad
            )
        );


    if (
        !inicioSesion ||
        !finSesion ||
        !entrega
    ) {
        return false;
    }


    if (
        inicioSesion <= new Date() ||
        finSesion >= entrega
    ) {
        return false;
    }


    return sesionPendienteTieneBloqueVigente(
        sesion,
        bloques
    );

}


function sesionPendienteCubreActividad(
    sesion,
    actividad,
    bloques,
    sesiones
) {

    if (
        !Array.isArray(sesiones) ||
        !sesionPendienteEsAsignable(
            sesion,
            actividad,
            bloques
        )
    ) {

        return false;

    }


    return !bloqueEstaOcupado(
        {

            fechaInicio:
                sesion.fechaProgramada,

            fechaFin:
                sesion.fechaFin

        },
        sesiones.filter(
            otra =>
                String(
                    otra.id
                ) !==
                String(
                    sesion.id
                )
        )
    );

}


function obtenerDetalleNoAsignacion(
    motivo
) {

    const detalles = {

        sin_disponibilidad:
            "No hay bloques de disponibilidad válidos.",

        sin_bloque_antes_de_entrega:
            "No existe un bloque válido que termine antes de la entrega.",

        conflicto_capacidad:
            "Los bloques válidos no pudieron asignarse a esta necesidad.",

        predecesor_pendiente:
            "Existe un repaso anterior pendiente.",

        fuera_de_horizonte:
            "La necesidad queda fuera del horizonte de planificación."

    };


    return detalles[motivo] ||
        "No fue posible asignar esta necesidad.";

}


function obtenerMotivoNoAsignacion(
    actividad,
    bloques
) {

    if (
        !Array.isArray(bloques) ||
        bloques.length === 0
    ) {
        return "sin_disponibilidad";
    }


    const candidatos =
        bloques.filter(
            bloque =>
                esBloqueValidoParaActividad(
                    bloque,
                    actividad
                )
        );


    if (candidatos.length === 0) {
        return "sin_bloque_antes_de_entrega";
    }


    return "conflicto_capacidad";

}


function crearNecesidadNoAsignada(
    actividad,
    numeroRepaso,
    motivo,
    sesion = null
) {

    const fechaEntrega =
        convertirAFecha(
            actividad.fechaEntregaObjeto ??
            obtenerFechaEntrega(
                actividad
            )
        );


    return {

        actividadId:
            String(
                actividad.id
            ),

        actividad:
            actividad.actividad ??
            actividad.nombre ??
            "Actividad",

        materia:
            actividad.materia ??
            "",

        numeroRepaso:
            Number(
                numeroRepaso
            ),

        motivo,

        detalle:
            obtenerDetalleNoAsignacion(
                motivo
            ),

        fechaEntrega:
            fechaEntrega
                ? fechaEntrega.toISOString()
                : null,

        sesionId:
            sesion?.id ??
            null,

        conservada:
            Boolean(
                sesion
            )

    };

}


function construirUltimaPlanificacion(
    actividades,
    bloques
) {

    const sesiones =
        Array.isArray(
            estadoRepasos.sesiones
        )
            ? estadoRepasos.sesiones
            : [];


    const mapaActividades =
        new Map(
            actividades.map(
                actividad => [
                    String(
                        actividad.id
                    ),
                    actividad
                ]
            )
        );


    const sesionesAsignadas = [];

    const necesidadesNoAsignadas = [];

    const clavesNoAsignadas =
        new Set();


    let sesionesCompletadas = 0;

    let sesionesPendientes = 0;

    let sesionesPendientesSinActividad = 0;


    const registrarNoAsignada =
        (
            actividad,
            numeroRepaso,
            motivo,
            sesion = null
        ) => {

            const clave = [
                String(
                    actividad.id
                ),
                Number(
                    numeroRepaso
                )
            ].join("|");


            if (
                clavesNoAsignadas.has(
                    clave
                )
            ) {
                return;
            }


            clavesNoAsignadas.add(
                clave
            );

            necesidadesNoAsignadas.push(
                crearNecesidadNoAsignada(
                    actividad,
                    numeroRepaso,
                    motivo,
                    sesion
                )
            );

        };


    sesiones.forEach(
        sesion => {

            if (!sesion) {
                return;
            }


            if (
                sesion.estado ===
                "completado"
            ) {

                sesionesCompletadas++;

                return;

            }


            sesionesPendientes++;


            const actividad =
                mapaActividades.get(
                    String(
                        sesion.actividadId
                    )
                );


            if (!actividad) {

                sesionesPendientesSinActividad++;

                return;

            }


            if (
                sesion.estado !==
                "pendiente"
            ) {
                return;
            }


            if (
                sesionPendienteCubreActividad(
                    sesion,
                    actividad,
                    bloques,
                    sesiones
                )
            ) {

                sesionesAsignadas.push({

                    sesionId:
                        sesion.id,

                    actividadId:
                        String(
                            sesion.actividadId
                        ),

                    numeroRepaso:
                        Number(
                            sesion.numeroRepaso
                        ),

                    fechaProgramada:
                        sesion.fechaProgramada,

                    fechaFin:
                        sesion.fechaFin,

                    bloqueId:
                        sesion.bloqueId

                });

                return;

            }


            registrarNoAsignada(
                actividad,
                Number(
                    sesion.numeroRepaso
                ),
                obtenerMotivoNoAsignacion(
                    actividad,
                    bloques
                ),
                sesion
            );

        }
    );


    actividades.forEach(
        actividad => {

            const maxRepasos =
                obtenerMaxRepasos(
                    actividad.esquemaRepaso,
                    actividad.tipo
                );



            if (
                maxRepasos <= 0
            ) {
                return;
            }


            const sesionesActividad =
                sesiones.filter(
                    sesion =>
                        sesion &&
                        String(
                            sesion.actividadId
                        ) ===
                        String(
                            actividad.id
                        )
                );


            const porNumero =
                new Map(
                    sesionesActividad.map(
                        sesion => [
                            Number(
                                sesion.numeroRepaso
                            ),
                            sesion
                        ]
                    )
                );


            let existePredecesorPendiente =
                false;


            for (
                let numeroRepaso = 1;
                numeroRepaso <= maxRepasos;
                numeroRepaso++
            ) {

                const sesion =
                    porNumero.get(
                        numeroRepaso
                    );


                if (
                    sesion
                ) {

                    if (
                        sesion.estado ===
                        "pendiente"
                    ) {

                        existePredecesorPendiente =
                            true;

                    }

                    continue;

                }


                if (
                    existePredecesorPendiente
                ) {
                    break;
                }


                registrarNoAsignada(
                    actividad,
                    numeroRepaso,
                    obtenerMotivoNoAsignacion(
                        actividad,
                        bloques
                    )
                );

                break;

            }

        }
    );


    const conflictos =
        necesidadesNoAsignadas.map(
            necesidad => ({

                tipo:
                    necesidad.motivo,

                actividadId:
                    necesidad.actividadId,

                numeroRepaso:
                    necesidad.numeroRepaso,

                mensaje:
                    necesidad.detalle

            })
        );


    return {

        generadoEn:
            new Date()
                .toISOString(),

        sesionesAsignadas,

        necesidadesNoAsignadas,

        conflictos,

        resumen: {

            actividades:
                actividades.length,

            bloquesDisponibles:
                bloques.length,

            sesionesPersistidas:
                sesiones.length,

            sesionesCompletadas,

            sesionesPendientes,

            sesionesPendientesSinActividad,

            sesionesAsignadas:
                sesionesAsignadas.length,

            necesidadesNoAsignadas:
                necesidadesNoAsignadas.length,

            conflictos:
                conflictos.length,

            disponibilidad:
                bloques.length === 0
                    ? "vacia"
                    : "disponible"

        }

    };

}


/* =========================================================
   GENERACIÓN PRINCIPAL
   ========================================================= */

async function generarCronogramaRepasos(
    entregasDisponibles = undefined
) {

    console.log(
        "🧠 Generando cronograma de repasos..."
    );


    /*
     * Si la carga del historial falló, no iniciar una
     * regeneración que pueda sobrescribir los datos
     * almacenados que todavía no pudieron recuperarse.
     */
    if (
        estadoRepasos.recuperacionFallida
    ) {

        console.error(
            "❌ Regeneración abortada: el historial de repasos no se recuperó correctamente."
        );


        registrarErrorPlanificacion(
            "historial",
            "No se pudo regenerar el cronograma porque el historial de repasos no se recuperó correctamente.",
            ""
        );


        renderizarCronogramaTrasErrorPlanificacion();

        return null;

    }


    let sesionesAnteriores =
        null;

    let ultimaGeneracionAnterior =
        null;

    let ultimaPlanificacionAnterior =
        null;

    let actividadesAnteriores =
        null;

    let bloquesDisponiblesAnteriores =
        null;

    let snapshotTomado =
        false;

    let persistido =
        false;


    try {

        const entregas =
            await obtenerEntregasSeguras(
                entregasDisponibles
            );


        /*
         * null significa que no fue posible cargar
         * las entregas.
         *
         * No interpretar el fallo como una lista
         * vacía y no modificar el estado del motor.
         */
        if (
            entregas === null
        ) {

            registrarErrorPlanificacion(
                "actividades",
                "No se pudo regenerar el cronograma porque no fue posible cargar las actividades.",
                ""
            );


            renderizarCronogramaTrasErrorPlanificacion();

            return null;
        }


        const actividades =
            prepararActividades(
                entregas
            );


        const bloques =
            obtenerBloquesDisponiblesFuturos();


        /*
         * null representa un fallo de disponibilidad.
         * Abortar antes de limpiar, guardar, renderizar
         * o actualizar metadatos de éxito.
         */
        if (
            bloques === null
        ) {

            console.error(
                "❌ Regeneración abortada: no se pudo obtener la disponibilidad."
            );


            registrarErrorPlanificacion(
                "disponibilidad",
                "No se pudo regenerar el cronograma porque no fue posible obtener la disponibilidad.",
                ""
            );


            renderizarCronogramaTrasErrorPlanificacion();

            return null;

        }


        sesionesAnteriores =
            Array.isArray(
                estadoRepasos.sesiones
            )
                ? estadoRepasos.sesiones.map(
                    sesion => (
                        sesion &&
                        typeof sesion === "object"
                    )
                        ? {
                            ...sesion
                        }
                        : sesion
                )
                : [];

        ultimaGeneracionAnterior =
            estadoRepasos.ultimaGeneracion;

        ultimaPlanificacionAnterior =
            estadoRepasos.ultimaPlanificacion;

        actividadesAnteriores =
            estadoRepasos.actividades;

        bloquesDisponiblesAnteriores =
            estadoRepasos.bloquesDisponibles;

        snapshotTomado =
            true;


        estadoRepasos.actividades =
            actividades;

        estadoRepasos.bloquesDisponibles =
            bloques;


        /*
         * Clasificar las sesiones pendientes contra la
         * consulta actual. Las sesiones futuras de
         * actividades no confirmadas se apartan
         * temporalmente para que no ocupen disponibilidad.
         */
        const sesionesNoConfirmadas =
            sincronizarSesionesPendientes(
                entregas,
                actividades
            );


        /*
         * Primero eliminar sesiones pendientes
         * que dejaron de ser válidas.
         *
         * El historial completado permanece.
         */
        limpiarSesionesInvalidas(
            actividades,
            bloques
        );


        if (
            actividades.length === 0 ||
            bloques.length === 0
        ) {

            /*
             * Restaurar la cuarentena antes de construir
             * el resultado y persistir. Ninguna salida
             * temprana debe dejar sesiones extraídas.
             */
            estadoRepasos.sesiones =
                estadoRepasos.sesiones.concat(
                    sesionesNoConfirmadas
                );


            const planificacion =
                construirUltimaPlanificacion(
                    actividades,
                    bloques
                );


            const guardado =
                guardarSesionesRepaso();


            if (
                !guardado
            ) {

                estadoRepasos.sesiones =
                    sesionesAnteriores;

                estadoRepasos.ultimaGeneracion =
                    ultimaGeneracionAnterior;

                estadoRepasos.ultimaPlanificacion =
                    ultimaPlanificacionAnterior;

                estadoRepasos.actividades =
                    actividadesAnteriores;

                estadoRepasos.bloquesDisponibles =
                    bloquesDisponiblesAnteriores;


                aplicarInvalidacionesPendientes();


                registrarErrorPlanificacion(
                    "persistencia",
                    "No se pudieron guardar las sesiones de repaso. Se conserva el cronograma anterior.",
                    ""
                );


                renderizarCronogramaTrasErrorPlanificacion();

                return null;

            }


            persistido =
                true;

            estadoRepasos.ultimaGeneracion =
                new Date().toISOString();

            estadoRepasos.ultimaPlanificacion =
                planificacion;


            limpiarErrorPlanificacion();


            renderizarCronogramaRepasos();
            renderizarHistorialArchivado();

            return;
        }


        const nuevasSesiones =
            planificarSesiones(
                actividades,
                bloques
            );


        /*
         * Restaurar las sesiones no confirmadas antes de
         * fusionar y construir el resultado definitivo.
         * No participaron en la planificación ni en la
         * ocupación de disponibilidad.
         */
        estadoRepasos.sesiones =
            estadoRepasos.sesiones.concat(
                sesionesNoConfirmadas
            );


        estadoRepasos.sesiones =
            fusionarSesiones(
                estadoRepasos.sesiones,
                nuevasSesiones
            );


        estadoRepasos.sesiones =
            eliminarSesionesDuplicadas(
                estadoRepasos.sesiones
            );


        const planificacion =
            construirUltimaPlanificacion(
                actividades,
                bloques
            );


        const guardado =
            guardarSesionesRepaso();


        if (
            !guardado
        ) {

            estadoRepasos.sesiones =
                sesionesAnteriores;

            estadoRepasos.ultimaGeneracion =
                ultimaGeneracionAnterior;

            estadoRepasos.ultimaPlanificacion =
                ultimaPlanificacionAnterior;

            estadoRepasos.actividades =
                actividadesAnteriores;

            estadoRepasos.bloquesDisponibles =
                bloquesDisponiblesAnteriores;


            aplicarInvalidacionesPendientes();


            registrarErrorPlanificacion(
                "persistencia",
                "No se pudieron guardar las sesiones de repaso. Se conserva el cronograma anterior.",
                ""
            );


            renderizarCronogramaTrasErrorPlanificacion();

            return null;

        }


        persistido =
            true;

        estadoRepasos.ultimaGeneracion =
            new Date().toISOString();

        estadoRepasos.ultimaPlanificacion =
            planificacion;


        limpiarErrorPlanificacion();

        renderizarCronogramaRepasos();
        renderizarHistorialArchivado();

        console.log(
            "✅ Cronograma generado:",
            nuevasSesiones
        );

    } catch (error) {

        console.error(
            "❌ Error generando cronograma:",
            error
        );


        if (
            snapshotTomado &&
            !persistido
        ) {

            estadoRepasos.sesiones =
                sesionesAnteriores;

            estadoRepasos.ultimaGeneracion =
                ultimaGeneracionAnterior;

            estadoRepasos.ultimaPlanificacion =
                ultimaPlanificacionAnterior;

            estadoRepasos.actividades =
                actividadesAnteriores;

            estadoRepasos.bloquesDisponibles =
                bloquesDisponiblesAnteriores;


            aplicarInvalidacionesPendientes();

        }


        const esLimite =
            error &&
            error.name ===
                "LimitePlanificacionRepasosError";


        const esErrorInterfaz =
            persistido;


        registrarErrorPlanificacion(
            esErrorInterfaz
                ? "interfaz"
                : esLimite
                    ? "limite"
                    : "general",
            esErrorInterfaz
                ? "El cronograma se guardó, pero no se pudo actualizar la interfaz."
                : esLimite
                    ? "La planificación se interrumpió al superar el límite de búsqueda. Se conserva el cronograma anterior."
                    : "La última regeneración no pudo completarse. Se conserva el cronograma anterior.",
            error && error.message
                ? error.message
                : ""
        );


        renderizarCronogramaTrasErrorPlanificacion();

        return null;

    }
}


/* =========================================================
   OBTENER ENTREGAS DE FORMA SEGURA
   ========================================================= */

async function obtenerEntregasSeguras(
    entregasDisponibles = undefined
) {

    if (
        Array.isArray(
            entregasDisponibles
        )
    ) {
        return entregasDisponibles;
    }


    /*
     * null representa explícitamente un fallo
     * de una carga anterior.
     *
     * No realizar una segunda consulta.
     */
    if (
        entregasDisponibles === null
    ) {
        return null;
    }


    if (
        typeof obtenerEntregas !==
        "function"
    ) {

        console.error(
            "❌ No se encontró la función obtenerEntregas()."
        );

        return null;
    }


    try {

        const resultado =
            await obtenerEntregas();


        return Array.isArray(
            resultado
        )
            ? resultado
            : null;

    } catch (error) {

        console.error(
            "❌ Error obteniendo entregas:",
            error
        );

        return null;
    }
}


/* =========================================================
   PREPARAR ACTIVIDADES
   ========================================================= */

function prepararActividades(
    entregas
) {

    if (
        !Array.isArray(entregas)
    ) {

        return [];

    }


    return entregas

        .filter(
            entrega =>
                entrega &&
                typeof entrega === "object"
        )

        .filter(
            entrega => {

                const valorFechaEntrega =
                    obtenerFechaEntrega(
                        entrega
                    );


                const fecha =
                    interpretarFechaEntrega(
                        valorFechaEntrega
                    );


                if (!fecha) {

                    return false;

                }


                /*
                 * Una actividad vencida no recibe
                 * nuevas sesiones. Las fechas sin
                 * hora siguen vigentes durante todo
                 * su día calendario local.
                 */

                return !estaVencida(
                    valorFechaEntrega
                );

            }
        )

        .map(
            entrega => {

                const valorFechaEntrega =
                    obtenerFechaEntrega(
                        entrega
                    );


                const fechaEntrega =
                    interpretarFechaEntrega(
                        valorFechaEntrega
                    );


                const diasRestantes =
                    calcularDiasRestantes(
                        valorFechaEntrega
                    );


                const importancia =
                    normalizarImportancia(
                        entrega.importancia
                    );


                const pesoImportancia =
                    CONFIG_REPASOS
                        .pesoImportancia[
                            importancia
                        ] || 1;


                const actividadId =
                    obtenerIdActividad(
                        entrega
                    );


                const sesionesExistentes =
                    contarSesionesActividad(
                        actividadId
                    );


                const repasosRealizados =
                    contarRepasosRealizados(
                        actividadId
                    );


                return {

                    ...entrega,

                    id:
                        actividadId,

                    fechaEntregaObjeto:
                        fechaEntrega,

                    /*
                     * Límite efectivo para comparaciones
                     * de validez:
                     * - fecha sin hora => fin del día local.
                     * - fecha con hora => instante exacto.
                     */
                    limiteEntregaObjeto:
                        esFechaSoloDia(
                            valorFechaEntrega
                        )
                            ? obtenerFinDiaLocal(
                                fechaEntrega
                            )
                            : fechaEntrega,

                    diasRestantes,

                    pesoImportancia,

                    sesionesExistentes,

                    repasosRealizados,

                    necesitaPrimeraSesion:
                        sesionesExistentes === 0,

                    prioridadPlanificacion:
                        calcularPrioridadActividad(
                            entrega,
                            diasRestantes,
                            sesionesExistentes
                        )

                };

            }
        );

}


/* =========================================================
   OBTENER FECHA DE ENTREGA
   ========================================================= */

function obtenerFechaEntrega(
    actividad
) {

    if (!actividad) {

        return null;

    }


    return (
        actividad.fechaEntrega ??
        actividad.fecha_entrega ??
        actividad.fechaLimite ??
        actividad.fechaLimiteEntrega ??
        actividad.entrega
    );

}


/* =========================================================
   OBTENER ID DE ACTIVIDAD
   ========================================================= */

function obtenerIdActividad(
    actividad
) {

    if (
        actividad &&
        actividad.id !== undefined &&
        actividad.id !== null &&
        String(actividad.id).trim() !== ""
    ) {

        return String(
            actividad.id
        );

    }


    /*
     * Compatibilidad con posibles nombres
     * utilizados por otros módulos.
     */

    if (
        actividad &&
        actividad.idActividad !== undefined
    ) {

        return String(
            actividad.idActividad
        );

    }


    if (
        actividad &&
        actividad.identificador !== undefined
    ) {

        return String(
            actividad.identificador
        );

    }


    /*
     * Si no existe ID, generamos uno estable
     * a partir de algunos datos básicos.
     */

    const texto =
        [
            actividad?.actividad,
            actividad?.materia,
            obtenerFechaEntrega(actividad)
        ]
            .filter(
                valor =>
                    valor !== undefined &&
                    valor !== null
            )
            .join("|");


    return (
        "actividad-" +
        hashSimple(
            texto
        )
    );

}


/* =========================================================
   NORMALIZAR IMPORTANCIA
   ========================================================= */

function normalizarImportancia(
    importancia
) {

    const valor =
        String(
            importancia || "Media"
        )
            .trim()
            .toLowerCase();


    if (
        valor === "alta"
    ) {

        return "Alta";

    }


    if (
        valor === "baja"
    ) {

        return "Baja";

    }


    return "Media";

}


/* =========================================================
   PRIORIDAD DE ACTIVIDADES
   ========================================================= */

function calcularPrioridadActividad(
    actividad,
    diasRestantes,
    sesionesExistentes
) {

    let puntuacion = 0;


    const importancia =
        normalizarImportancia(
            actividad?.importancia
        );


    /*
     * IMPORTANCIA
     */

    puntuacion +=
        (
            CONFIG_REPASOS
                .pesoImportancia[
                    importancia
                ] || 1
        ) * 10;


    /*
     * URGENCIA
     */

    if (
        Number.isFinite(
            diasRestantes
        )
    ) {

        if (
            diasRestantes <= 1
        ) {

            puntuacion += 50;

        }
        else if (
            diasRestantes <=
            CONFIG_REPASOS.diasUrgencia
        ) {

            puntuacion += 35;

        }
        else if (
            diasRestantes <= 7
        ) {

            puntuacion += 20;

        }
        else if (
            diasRestantes <= 14
        ) {

            puntuacion += 10;

        }

    }


    /*
     * PRIMERA SESIÓN
     */

    if (
        sesionesExistentes === 0
    ) {

        puntuacion += 25;

    }


    /*
     * EQUILIBRIO.
     */

    puntuacion -=
        sesionesExistentes * 8;


    return puntuacion;

}


/* =========================================================
   BLOQUES DE DISPONIBILIDAD
   ========================================================= */

function obtenerBloquesDisponiblesFuturos() {

    try {

        /*
         * La disponibilidad.js es ahora la ÚNICA fuente
         * de disponibilidad.
         *
         * null representa un fallo de disponibilidad.
         * No convertirlo en [] porque [] significa
         * agenda válida sin bloques.
         */

        if (
            typeof obtenerDisponibilidadFutura !==
            "function"
        ) {

            console.error(
                "❌ No existe obtenerDisponibilidadFutura()."
            );

            return null;

        }


        const bloques =
            obtenerDisponibilidadFutura(
                CONFIG_REPASOS
                    .diasGeneracionHorarios
            );


        if (
            !Array.isArray(bloques)
        ) {

            console.error(
                "❌ La disponibilidad futura no devolvió una lista válida."
            );

            return null;

        }


        return bloques

            .map(
                normalizarBloque
            )

            .filter(
                bloque =>
                    bloque !== null
            )

            .filter(
                bloque =>
                    bloque.fechaFin >
                    new Date()
            )

            .sort(
                (a, b) =>
                    a.fechaInicio -
                    b.fechaInicio
            );

    }
    catch (error) {

        console.error(
            "❌ Error obteniendo disponibilidad futura:",
            error
        );

        return null;

    }

}


/* =========================================================
   NORMALIZACIÓN DE BLOQUES
   ========================================================= */

function normalizarBloque(
    bloque
) {

    if (
        !bloque ||
        typeof bloque !== "object"
    ) {
        return null;
    }


    const valorInicio =
        bloque.fechaInicio ??
        bloque.inicio ??
        bloque.start ??
        bloque.startTime;


    const valorFin =
        bloque.fechaFin ??
        bloque.fin ??
        bloque.end ??
        bloque.endTime;


    if (
        !valorInicio ||
        !valorFin
    ) {
        return null;
    }


    const inicio =
        convertirAFecha(
            valorInicio
        );


    const fin =
        convertirAFecha(
            valorFin
        );


    if (
        !inicio ||
        !fin ||
        fin <= inicio
    ) {
        return null;
    }


    return {

        id:
            bloque.id ??
            generarId(),

        fechaInicio:
            inicio,

        fechaFin:
            fin,

        inicio:
            inicio,

        fin:
            fin,

        tipo:
            bloque.tipo ??
            "recurrente",

        origen:
            bloque.origen ??
            "disponibilidad",

        horarioId:
            bloque.horarioId ??
            null

    };

}

/* =========================================================
   NORMALIZAR NOMBRE DE DÍA
   ========================================================= */

function normalizarNombreDia(
    dia
) {

    return String(
        dia || ""
    )
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(
            /[\u0300-\u036f]/g,
            ""
        );

}


/* =========================================================
   CONSTRUIR FECHA + HORA
   ========================================================= */

function construirFechaConHora(
    fecha,
    hora
) {

    if (
        !fecha ||
        hora === null ||
        hora === undefined
    ) {

        return null;

    }


    const texto =
        String(hora)
            .trim();


    /*
     * Aceptar HH:MM y HH:MM:SS.
     */

    const coincidencia =
        texto.match(
            /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/
        );


    if (
        !coincidencia
    ) {

        return null;

    }


    const horas =
        Number(
            coincidencia[1]
        );


    const minutos =
        Number(
            coincidencia[2]
        );


    const segundos =
        Number(
            coincidencia[3] || 0
        );


    if (
        horas < 0 ||
        horas > 23 ||
        minutos < 0 ||
        minutos > 59 ||
        segundos < 0 ||
        segundos > 59
    ) {

        return null;

    }


    const resultado =
        new Date(
            fecha
        );


    resultado.setHours(
        horas,
        minutos,
        segundos,
        0
    );


    return resultado;

}


function compararIdentificadoresCoberturaInicial(
    a,
    b
) {

    const valorA =
        String(
            a ?? ""
        );

    const valorB =
        String(
            b ?? ""
        );


    if (
        valorA < valorB
    ) {

        return -1;

    }


    if (
        valorA > valorB
    ) {

        return 1;

    }


    return 0;

}


function planificarCoberturaInicial(
    actividades,
    bloques,
    sesionesTrabajo,
    nuevasSesiones,
    reasignaciones
) {

    if (
        !Array.isArray(actividades) ||
        !Array.isArray(bloques) ||
        !Array.isArray(sesionesTrabajo) ||
        !Array.isArray(nuevasSesiones) ||
        !Array.isArray(reasignaciones)
    ) {

        return;

    }


    const ahora =
        new Date();

    const sesionesDisponibles =
        [
            ...sesionesTrabajo,
            ...nuevasSesiones
        ];

    const necesidades = [];


    actividades.forEach(
        actividad => {

            const maxRepasos =
                obtenerMaxRepasos(
                    actividad.esquemaRepaso,
                    actividad.tipo
                );



            if (
                maxRepasos < 1
            ) {

                return;

            }


            const fechaEntrega =
                convertirAFecha(
                    actividad.fechaEntregaObjeto ??
                    obtenerFechaEntrega(
                        actividad
                    )
                );


            if (
                !fechaEntrega ||
                fechaEntrega <= ahora
            ) {

                return;

            }


            const sesionesActividad =
                sesionesDisponibles.filter(
                    sesion =>
                        sesion &&
                        String(
                            sesion.actividadId
                        ) ===
                        String(
                            actividad.id
                        )
                );


            const primerosRepasos =
                sesionesActividad.filter(
                    sesion =>
                        Number(
                            sesion.numeroRepaso
                        ) === 1
                );


            const tienePrimerRepasoCompletado =
                primerosRepasos.some(
                    sesion =>
                        sesion.estado ===
                        "completado"
                );


            if (
                tienePrimerRepasoCompletado
            ) {

                return;

            }


            const tienePrimerRepasoAsignado =
                primerosRepasos.some(
                    sesion =>
                        sesionPendienteCubreActividad(
                            sesion,
                            actividad,
                            bloques,
                            sesionesDisponibles
                        )
                );


            if (
                tienePrimerRepasoAsignado
            ) {

                return;

            }


            const reserva =
                primerosRepasos
                    .filter(
                        sesion =>
                            sesion.estado ===
                            "pendiente"
                    )
                    .sort(
                        (a, b) =>
                            compararIdentificadoresCoberturaInicial(
                                a.id,
                                b.id
                            )
                    )[0] ??
                null;


            necesidades.push({

                actividad,

                reserva,

                fechaEntrega,

                prioridad:
                    Number.isFinite(
                        Number(
                            actividad.prioridadPlanificacion
                        )
                    )
                        ? Number(
                            actividad.prioridadPlanificacion
                        )
                        : 0

            });

        }
    );


    if (
        necesidades.length === 0
    ) {

        return;

    }


    necesidades.sort(
        (a, b) => {

            if (
                b.prioridad !==
                a.prioridad
            ) {

                return (
                    b.prioridad -
                    a.prioridad
                );

            }


            if (
                a.fechaEntrega.getTime() !==
                b.fechaEntrega.getTime()
            ) {

                return (
                    a.fechaEntrega.getTime() -
                    b.fechaEntrega.getTime()
                );

            }


            return compararIdentificadoresCoberturaInicial(
                a.actividad.id,
                b.actividad.id
            );

        }
    );


    const reservasParticipantes =
        new Set(
            necesidades
                .filter(
                    necesidad =>
                        necesidad.reserva
                )
                .map(
                    necesidad =>
                        String(
                            necesidad.reserva.id
                        )
                )
        );


    const sesionesFijas =
        sesionesDisponibles.filter(
            sesion =>
                sesion &&
                !reservasParticipantes.has(
                    String(
                        sesion.id
                    )
                )
        );


    const candidatosPorNecesidad =
        necesidades.map(
            necesidad => {

                const fechaIdeal =
                    calcularFechaIdealRepaso(
                        necesidad.actividad,
                        1
                    );


                return bloques
                    .map(
                        (bloque, indice) => {

                            if (
                                !bloque ||
                                !esBloqueValidoParaActividad(
                                    bloque,
                                    necesidad.actividad
                                ) ||
                                bloqueEstaOcupado(
                                    bloque,
                                    sesionesFijas
                                )
                            ) {

                                return null;

                            }


                            const inicio =
                                convertirAFecha(
                                    bloque.fechaInicio ??
                                    bloque.inicio
                                );


                            const distancia =
                                fechaIdeal &&
                                inicio
                                    ? Math.abs(
                                        inicio.getTime() -
                                        fechaIdeal.getTime()
                                    )
                                    : Number.MAX_SAFE_INTEGER;


                            return {

                                indice,

                                bloque,

                                inicio,

                                distancia

                            };

                        }
                    )
                    .filter(
                        candidato =>
                            candidato !== null
                    )
                    .sort(
                        (a, b) => {

                            if (
                                a.distancia !==
                                b.distancia
                            ) {

                                return (
                                    a.distancia -
                                    b.distancia
                                );

                            }


                            const inicioA =
                                a.inicio
                                    ? a.inicio.getTime()
                                    : 0;

                            const inicioB =
                                b.inicio
                                    ? b.inicio.getTime()
                                    : 0;


                            if (
                                inicioA !==
                                inicioB
                            ) {

                                return (
                                    inicioA -
                                    inicioB
                                );

                            }


                            return compararIdentificadoresCoberturaInicial(
                                a.bloque.id,
                                b.bloque.id
                            );

                        }
                    )
                    .map(
                        candidato =>
                            candidato.indice
                    );

            }
        );


    const asignacionPorBloque =
        new Map();


    const intentarAsignar =
        (
            indiceNecesidad,
            bloquesVisitados
        ) => {

            const candidatos =
                candidatosPorNecesidad[
                    indiceNecesidad
                ];


            for (
                const indiceBloque
                of candidatos
            ) {

                if (
                    bloquesVisitados.has(
                        indiceBloque
                    )
                ) {

                    continue;

                }


                bloquesVisitados.add(
                    indiceBloque
                );


                const indiceActual =
                    asignacionPorBloque.get(
                        indiceBloque
                    );


                if (
                    indiceActual === undefined ||
                    intentarAsignar(
                        indiceActual,
                        bloquesVisitados
                    )
                ) {

                    asignacionPorBloque.set(
                        indiceBloque,
                        indiceNecesidad
                    );

                    return true;

                }

            }


            return false;

        };


    necesidades.forEach(
        (necesidad, indiceNecesidad) => {

            intentarAsignar(
                indiceNecesidad,
                new Set()
            );

        }
    );


    const asignaciones =
        [];


    asignacionPorBloque.forEach(
        (indiceNecesidad, indiceBloque) => {

            asignaciones.push({

                indiceNecesidad,

                indiceBloque,

                necesidad:
                    necesidades[
                        indiceNecesidad
                    ]

            });

        }
    );


    asignaciones.sort(
        (a, b) =>
            a.indiceNecesidad -
            b.indiceNecesidad
    );


    const sesionesResultado =
        [
            ...sesionesFijas
        ];

    const bloquesUtilizados =
        new Set();

    const movimientos =
        [];


    asignaciones.forEach(
        asignacion => {

            const {
                necesidad,
                indiceNecesidad
            } = asignacion;


            const opciones = [
                asignacion.indiceBloque
            ];


            candidatosPorNecesidad[
                indiceNecesidad
            ].forEach(
                indiceBloque => {

                    if (
                        !opciones.includes(
                            indiceBloque
                        )
                    ) {

                        opciones.push(
                            indiceBloque
                        );

                    }

                }
            );


            let bloqueElegido =
                null;


            for (
                const indiceBloque
                of opciones
            ) {

                if (
                    bloquesUtilizados.has(
                        indiceBloque
                    )
                ) {

                    continue;

                }


                const bloque =
                    bloques[
                        indiceBloque
                    ];


                if (
                    !bloque ||
                    bloqueEstaOcupado(
                        bloque,
                        sesionesResultado
                    )
                ) {

                    continue;

                }


                bloqueElegido =
                    bloque;

                bloquesUtilizados.add(
                    indiceBloque
                );

                break;

            }


            if (
                !bloqueElegido
            ) {

                return;

            }


            if (
                necesidad.reserva
            ) {

                movimientos.push({

                    sesion:
                        necesidad.reserva,

                    nuevoBloque:
                        bloqueElegido

                });


                sesionesResultado.push({

                    fechaProgramada:
                        bloqueElegido
                            .fechaInicio
                            .toISOString(),

                    fechaFin:
                        bloqueElegido
                            .fechaFin
                            .toISOString()

                });

                return;

            }


            const sesion =
                crearSesionRepaso(
                    necesidad.actividad,
                    1,
                    bloqueElegido
                );


            nuevasSesiones.push(
                sesion
            );

            sesionesResultado.push(
                sesion
            );


            necesidad.actividad
                .sesionesExistentes =
                (
                    necesidad.actividad
                        .sesionesExistentes ||
                    0
                ) + 1;


            necesidad.actividad
                .necesitaPrimeraSesion =
                false;

        }
    );


    if (
        movimientos.length > 0
    ) {

        aplicarReasignacionesTemporales(
            sesionesTrabajo,
            movimientos
        );


        reasignaciones.push(
            ...movimientos
        );

    }

}


/* =========================================================
   PLANIFICACIÓN GLOBAL
========================================================= */

const DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL =
    Number.MAX_SAFE_INTEGER;


function planificarSesiones(
    actividades,
    bloques
) {

    if (
        !Array.isArray(actividades) ||
        !Array.isArray(bloques)
    ) {

        return [];

    }


    const contexto =
        construirContextoPlanificacionGlobal(
            actividades,
            bloques
        );


    if (!contexto) {
        return [];
    }


    if (
        contexto.variables.length === 0
    ) {

        const resultado =
            construirResultadoPlanificacionGlobal(
                contexto,
                {
                    opciones: [],
                    preservados: []
                }
            );


        estadoRepasos.sesiones =
            resultado.sesiones;

        return [];

    }


    const mejor =
        resolverPlanificacionGlobal(
            contexto
        );


    const resultado =
        construirResultadoPlanificacionGlobal(
            contexto,
            mejor
        );


    estadoRepasos.sesiones =
        resultado.sesiones;


    return resultado.nuevasSesiones;

}


function obtenerIntervaloSesionGlobal(
    sesion
) {

    const inicio =
        convertirAFecha(
            sesion?.fechaProgramada
        );

    const fin =
        convertirAFecha(
            sesion?.fechaFin
        );


    if (
        !inicio ||
        !fin ||
        fin <= inicio
    ) {

        return null;

    }


    return {

        inicio:
            inicio.getTime(),

        fin:
            fin.getTime()

    };

}


function intervaloSolapaOcupacionGlobal(
    inicio,
    fin,
    ocupacion
) {

    if (
        !Number.isFinite(inicio) ||
        !Number.isFinite(fin) ||
        !Array.isArray(ocupacion)
    ) {

        return false;

    }


    const tolerancia =
        Number(
            CONFIG_REPASOS
                .toleranciaSolapamientoMs
        ) || 0;


    return ocupacion.some(
        intervalo =>
            inicio <
            (
                intervalo.fin +
                tolerancia
            ) &&
            fin >
            (
                intervalo.inicio -
                tolerancia
            )
    );

}


function compararIdentificadoresGlobales(
    a,
    b
) {

    return compararIdentificadoresCoberturaInicial(
        a,
        b
    );

}


function compararOpcionesPlanificacionGlobal(
    a,
    b
) {

    if (
        a.cuenta !==
        b.cuenta
    ) {

        return a.cuenta
            ? -1
            : 1;

    }


    if (
        a.tipo !==
        b.tipo
    ) {

        if (
            a.tipo ===
            "actual"
        ) {

            return -1;

        }

        if (
            b.tipo ===
            "actual"
        ) {

            return 1;

        }

        if (
            a.tipo ===
            "ninguno"
        ) {

            return 1;

        }

        if (
            b.tipo ===
            "ninguno"
        ) {

            return -1;

        }

    }


    if (
        a.distancia !==
        b.distancia
    ) {

        return (
            a.distancia -
            b.distancia
        );

    }


    if (
        a.inicioMs !==
        b.inicioMs
    ) {

        return (
            a.inicioMs -
            b.inicioMs
        );

    }


    return compararIdentificadoresGlobales(
        a.bloqueId,
        b.bloqueId
    );

}


function compararVariablesPlanificacionGlobal(
    a,
    b
) {

    if (
        a.opciones.length !==
        b.opciones.length
    ) {

        return (
            a.opciones.length -
            b.opciones.length
        );

    }


    const comparacionFamilia =
        compararIdentificadoresGlobales(
            a.familiaDistancia,
            b.familiaDistancia
        );


    if (
        comparacionFamilia !==
        0
    ) {

        return comparacionFamilia;

    }


    if (
        a.calidadFamilia !==
        b.calidadFamilia
    ) {

        return (
            b.calidadFamilia -
            a.calidadFamilia
        );

    }


    const comparacionGrupo =
        compararIdentificadoresGlobales(
            a.grupoSimetria,
            b.grupoSimetria
        );


    if (
        comparacionGrupo !==
        0
    ) {

        return comparacionGrupo;

    }


    if (
        a.esNecesidad !==
        b.esNecesidad
    ) {

        return a.esNecesidad
            ? -1
            : 1;

    }


    const prioridadA =
        Number(
            a.actividad
                .prioridadPlanificacion
        ) || 0;

    const prioridadB =
        Number(
            b.actividad
                .prioridadPlanificacion
        ) || 0;


    if (
        prioridadA !==
        prioridadB
    ) {

        return (
            prioridadB -
            prioridadA
        );

    }


    const entregaA =
        a.actividad
            .fechaEntregaObjeto
            ? a.actividad
                .fechaEntregaObjeto
                .getTime()
            : DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;

    const entregaB =
        b.actividad
            .fechaEntregaObjeto
            ? b.actividad
                .fechaEntregaObjeto
                .getTime()
            : DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;


    if (
        entregaA !==
        entregaB
    ) {

        return (
            entregaA -
            entregaB
        );

    }


    const comparacionId =
        compararIdentificadoresGlobales(
            a.actividad.id,
            b.actividad.id
        );


    if (
        comparacionId !==
        0
    ) {

        return comparacionId;

    }


    return (
        a.numeroRepaso -
        b.numeroRepaso
    );

}


function crearFamiliaDistanciaPlanificacionGlobal(
    variable
) {

    return [

        variable.numeroRepaso,

        variable.esNecesidad,

        variable.opciones
            .map(
                opcion =>
                    [
                        opcion.tipo,
                        opcion.inicioMs,
                        opcion.finMs,
                        opcion.bloqueId,
                        opcion.cuenta,
                        opcion.movimiento,
                        opcion.distancia
                    ].join(":")
            )
            .join(";")

    ].join("|");

}


function construirOpcionesPlanificacionGlobal(
    variable,
    bloques,
    ocupacionFija,
    ahoraMs
) {

    const actividad =
        variable.actividad;

    const reserva =
        variable.reserva;

    const entrega =
        convertirAFecha(
            actividad.limiteEntregaObjeto ??
            actividad.fechaEntregaObjeto ??
            obtenerFechaEntrega(
                actividad
            )
        );

    const entregaMs =
        entrega
            ? entrega.getTime()
            : DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;

    const fechaIdeal =
        calcularFechaIdealRepaso(
            actividad,
            variable.numeroRepaso,
            ahoraMs
        );

    const fechaIdealMs =
        fechaIdeal
            ? fechaIdeal.getTime()
            : null;


    const inicioReserva =
        convertirAFecha(
            reserva?.fechaProgramada
        );

    const finReserva =
        convertirAFecha(
            reserva?.fechaFin
        );


    let opcionActual =
        null;


    if (
        reserva
    ) {

        const inicioMs =
            inicioReserva
                ? inicioReserva.getTime()
                : null;

        const finMs =
            finReserva
                ? finReserva.getTime()
                : null;

        const ocupa =
            finMs !== null &&
            finMs > ahoraMs;

        const conflictoFijo =
            ocupa &&
            intervaloSolapaOcupacionGlobal(
                inicioMs,
                finMs,
                ocupacionFija
            );


        if (
            !conflictoFijo
        ) {

            const vigente =
                inicioMs !== null &&
                finMs !== null &&
                inicioMs > ahoraMs &&
                finMs < entregaMs &&
                sesionPendienteTieneBloqueVigente(
                    reserva,
                    bloques
                );

            const cuenta =
                Boolean(
                    variable.esNecesidad &&
                    vigente
                );


            opcionActual = {

                tipo:
                    "actual",

                bloque:
                    null,

                bloqueId:
                    reserva.bloqueId ??
                    null,

                inicioMs:
                    inicioMs ??
                    DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL,

                finMs:
                    finMs ??
                    DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL,

                ocupa:
                    Boolean(ocupa),

                cuenta,

                distancia:
                    cuenta &&
                    fechaIdealMs !== null &&
                    inicioMs !== null
                        ? Math.abs(
                            inicioMs -
                            fechaIdealMs
                        )
                        : 0,

                movimiento:
                    0

            };

        }

    }


    const candidatosPorIntervalo =
        new Map();


    bloques.forEach(
        bloque => {

            if (
                !bloque ||
                !esBloqueValidoParaActividad(
                    bloque,
                    actividad
                )
            ) {

                return;

            }


            const inicio =
                convertirAFecha(
                    bloque.fechaInicio ??
                    bloque.inicio
                );

            const fin =
                convertirAFecha(
                    bloque.fechaFin ??
                    bloque.fin
                );


            if (
                !inicio ||
                !fin ||
                fin <= inicio
            ) {

                return;

            }


            const inicioMs =
                inicio.getTime();

            const finMs =
                fin.getTime();


            if (
                intervaloSolapaOcupacionGlobal(
                    inicioMs,
                    finMs,
                    ocupacionFija
                )
            ) {

                return;

            }


            if (
                inicioReserva &&
                finReserva &&
                inicioMs ===
                inicioReserva.getTime() &&
                finMs ===
                finReserva.getTime()
            ) {

                return;

            }


            const clave =
                `${inicioMs}|${finMs}`;

            const candidato = {

                tipo:
                    "bloque",

                bloque,

                bloqueId:
                    bloque.id ??
                    null,

                inicioMs,

                finMs,

                ocupa:
                    true,

                cuenta:
                    Boolean(
                        variable.esNecesidad
                    ),

                distancia:
                    fechaIdealMs !== null
                        ? Math.abs(
                            inicioMs -
                            fechaIdealMs
                        )
                        : DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL,

                movimiento:
                    reserva
                        ? 1
                        : 0

            };

            const existente =
                candidatosPorIntervalo.get(
                    clave
                );


            if (
                !existente ||
                compararIdentificadoresGlobales(
                    candidato.bloqueId,
                    existente.bloqueId
                ) < 0
            ) {

                candidatosPorIntervalo.set(
                    clave,
                    candidato
                );

            }

        }
    );


    const candidatos =
        Array.from(
            candidatosPorIntervalo.values()
        );


    const opciones =
        opcionActual
            ? [
                opcionActual,
                ...candidatos
            ]
            : candidatos;


    if (
        reserva
    ) {

        opciones.push({

            tipo:
                "ninguno",

            bloque:
                null,

            bloqueId:
                null,

            inicioMs:
                DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL,

            finMs:
                DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL,

            ocupa:
                false,

            cuenta:
                false,

            distancia:
                DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL,

            movimiento:
                2

        });

    }


    opciones.sort(
        compararOpcionesPlanificacionGlobal
    );


    opciones.forEach(
        (
            opcion,
            indice
        ) => {

            opcion.indice =
                indice;

        }
    );


    const distanciasMinimasDesde =
        new Array(
            opciones.length +
            1
        ).fill(
            DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL
        );


    for (
        let indice = opciones.length - 1;
        indice >= 0;
        indice--
    ) {

        distanciasMinimasDesde[indice] =
            opciones[indice].cuenta
                ? Math.min(
                    opciones[indice]
                        .distancia,
                    distanciasMinimasDesde[
                        indice +
                        1
                    ]
                )
                : distanciasMinimasDesde[
                    indice +
                    1
                ];

    }


    variable.opciones =
        opciones;

    variable.distanciasMinimasDesde =
        distanciasMinimasDesde;

    variable.familiaDistancia =
        crearFamiliaDistanciaPlanificacionGlobal(
            variable
        );

    variable.grupoSimetria =
        variable.familiaDistancia;

    variable.calidadFamilia =
        0;

    variable.tieneOpcionContable =
        false;

    variable.maxCalidadNecesidad =
        0;

    variable.minDistanciaNecesidad =
        DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;


    if (
        variable.esNecesidad
    ) {

        const contables =
            opciones.filter(
                opcion =>
                    opcion.cuenta
            );


        if (
            contables.length > 0
        ) {

            variable.tieneOpcionContable =
                true;

            variable.maxCalidadNecesidad =
                calcularPrioridadActividad(
                    actividad,
                    actividad.diasRestantes,
                    variable
                        .completadasCantidad +
                    1
                );

            variable.calidadFamilia =
                variable
                    .maxCalidadNecesidad;

            variable.minDistanciaNecesidad =
                contables.reduce(
                    (
                        minimo,
                        opcion
                    ) =>
                        Math.min(
                            minimo,
                            opcion.distancia
                        ),
                    DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL
                );

        }

    }

}


function construirContextoPlanificacionGlobal(
    actividades,
    bloques
) {

    if (
        !Array.isArray(actividades) ||
        !Array.isArray(bloques)
    ) {

        return null;

    }


    const ahora =
        new Date();

    const ahoraMs =
        ahora.getTime();

    const mapaActividades =
        new Map(
            actividades.map(
                actividad => [
                    String(
                        actividad.id
                    ),
                    actividad
                ]
            )
        );

    const sesionesOriginales =
        Array.isArray(
            estadoRepasos.sesiones
        )
            ? estadoRepasos.sesiones
                .filter(
                    sesion =>
                        sesion &&
                        typeof sesion ===
                        "object"
                )
                .map(
                    sesion => ({
                        ...sesion
                    })
                )
            : [];


    const completadas =
        sesionesOriginales.filter(
            sesion =>
                sesion.estado ===
                "completado"
        );

    const pendientes =
        sesionesOriginales.filter(
            sesion =>
                sesion.estado ===
                "pendiente"
        );

    const otras =
        sesionesOriginales.filter(
            sesion =>
                sesion.estado !==
                "completado" &&
                sesion.estado !==
                "pendiente"
        );


    const completadasPorActividad =
        new Map();

    const numerosCompletadosPorActividad =
        new Map();

    const actividadesConPrimerCompletado =
        new Set();


    completadas.forEach(
        sesion => {

            const actividadId =
                String(
                    sesion.actividadId
                );

            const numero =
                Number(
                    sesion.numeroRepaso
                );


            completadasPorActividad.set(
                actividadId,
                (
                    completadasPorActividad.get(
                        actividadId
                    ) ||
                    0
                ) + 1
            );


            if (
                !numerosCompletadosPorActividad.has(
                    actividadId
                )
            ) {

                numerosCompletadosPorActividad.set(
                    actividadId,
                    new Set()
                );

            }


            numerosCompletadosPorActividad
                .get(
                    actividadId
                )
                .add(
                    numero
                );


            if (
                numero === 1
            ) {

                actividadesConPrimerCompletado
                    .add(
                        actividadId
                    );

            }

        }
    );


    const necesidadPorActividad =
        new Map();


    actividades.forEach(
        actividad => {

            const maxRepasos =
                obtenerMaxRepasos(
                    actividad.esquemaRepaso,
                    actividad.tipo
                );



            if (
                maxRepasos < 1
            ) {

                return;

            }


            const completados =
                numerosCompletadosPorActividad.get(
                    String(
                        actividad.id
                    )
                ) ||
                new Set();


            for (
                let numero = 1;
                numero <= maxRepasos;
                numero++
            ) {

                if (
                    !completados.has(
                        numero
                    )
                ) {

                    necesidadPorActividad.set(
                        String(
                            actividad.id
                        ),
                        numero
                    );

                    break;

                }

            }

        }
    );


    const fijas =
        [
            ...completadas,
            ...otras
        ];

    const idsDescartados =
        new Set();

    const gruposPendientes =
        new Map();


    pendientes.forEach(
        sesion => {

            const actividad =
                mapaActividades.get(
                    String(
                        sesion.actividadId
                    )
                );


            if (
                !actividad
            ) {

                fijas.push(
                    sesion
                );

                return;

            }


            const numero =
                Number(
                    sesion.numeroRepaso
                );

            const maxRepasos =
                obtenerMaxRepasos(
                    actividad.esquemaRepaso,
                    actividad.tipo
                );


            const completados =
                numerosCompletadosPorActividad.get(
                    String(
                        actividad.id
                    )
                ) ||
                new Set();


            if (
                !Number.isFinite(
                    numero
                ) ||
                numero < 1 ||
                numero > maxRepasos ||
                completados.has(
                    numero
                )
            ) {

                idsDescartados.add(
                    String(
                        sesion.id
                    )
                );

                return;

            }


            const clave =
                [
                    String(
                        actividad.id
                    ),
                    numero
                ].join("|");


            if (
                !gruposPendientes.has(
                    clave
                )
            ) {

                gruposPendientes.set(
                    clave,
                    []
                );

            }


            gruposPendientes
                .get(
                    clave
                )
                .push(
                    sesion
                );

        }
    );


    const variables =
        [];

    const variablesPorClave =
        new Map();

    const variablePorSesionId =
        new Map();


    gruposPendientes.forEach(
        grupo => {

            grupo.sort(
                (a, b) =>
                    compararIdentificadoresGlobales(
                        a.id,
                        b.id
                    )
            );


            const reserva =
                grupo[0];


            grupo
                .slice(1)
                .forEach(
                    sesion =>
                        idsDescartados.add(
                            String(
                                sesion.id
                            )
                        )
                );


            const actividad =
                mapaActividades.get(
                    String(
                        reserva.actividadId
                    )
                );

            const numero =
                Number(
                    reserva.numeroRepaso
                );

            const clave =
                [
                    String(
                        actividad.id
                    ),
                    numero
                ].join("|");

            const cantidadCompletadas =
                completadasPorActividad.get(
                    String(
                        actividad.id
                    )
                ) ||
                0;

            const variable = {

                actividad,

                numeroRepaso:
                    numero,

                reserva,

                esNecesidad:
                    necesidadPorActividad.get(
                        String(
                            actividad.id
                        )
                    ) ===
                    numero,

                completadasCantidad:
                    cantidadCompletadas,

                opciones: [],

                indice:
                    -1

            };


            variables.push(
                variable
            );

            variablesPorClave.set(
                clave,
                variable
            );

            variablePorSesionId.set(
                String(
                    reserva.id
                ),
                variable
            );

        }
    );


    actividades.forEach(
        actividad => {

            const numero =
                necesidadPorActividad.get(
                    String(
                        actividad.id
                    )
                );


            if (
                numero === undefined
            ) {

                return;

            }


            const clave =
                [
                    String(
                        actividad.id
                    ),
                    numero
                ].join("|");


            if (
                variablesPorClave.has(
                    clave
                )
            ) {

                return;

            }


            const cantidadCompletadas =
                completadasPorActividad.get(
                    String(
                        actividad.id
                    )
                ) ||
                0;

            const variable = {

                actividad,

                numeroRepaso:
                    numero,

                reserva:
                    null,

                esNecesidad:
                    true,

                completadasCantidad:
                    cantidadCompletadas,

                opciones: [],

                indice:
                    -1

            };


            variables.push(
                variable
            );

            variablesPorClave.set(
                clave,
                variable
            );

        }
    );


    const ocupacionFija =
        [];

    const conteoFijo =
        new Map();


    fijas.forEach(
        sesion => {

            const intervalo =
                obtenerIntervaloSesionGlobal(
                    sesion
                );


            const esArchivadaCompletada =
                sesion.estado ===
                "completado" &&
                sesion.archivada === true;

            if (
                intervalo &&
                intervalo.fin >
                ahoraMs &&
                !esArchivadaCompletada
            ) {

                ocupacionFija.push(
                    intervalo
                );

            }



            const actividadId =
                String(
                    sesion.actividadId
                );


            conteoFijo.set(
                actividadId,
                (
                    conteoFijo.get(
                        actividadId
                    ) ||
                    0
                ) + 1
            );

        }
    );


    variables.forEach(
        variable => {

            construirOpcionesPlanificacionGlobal(
                variable,
                bloques,
                ocupacionFija,
                ahoraMs
            );

        }
    );


    variables.sort(
        compararVariablesPlanificacionGlobal
    );


    variables.forEach(
        (
            variable,
            indice
        ) => {

            variable.indice =
                indice;

        }
    );


    const coberturaR1Fija =
        Array.from(
            actividadesConPrimerCompletado
        )
            .filter(
                actividadId => {

                    const actividad =
                        mapaActividades.get(
                            actividadId
                        );


                    return Boolean(
                        actividad &&
                    obtenerMaxRepasos(
                        actividad.esquemaRepaso,
                        actividad.tipo
                        ) >= 1
                    );

                }
            )
            .length;


    return {

        ahoraMs,

        actividades,

        bloques,

        sesionesOriginales,

        variables,

        variablePorSesionId,

        idsDescartados,

        ocupacionFija,

        conteoFijo,

        coberturaR1Fija

    };

}


function evaluarMetricaPlanificacionGlobal(
    contexto,
    opciones
) {

    const variables =
        contexto.variables;

    const ocupacion =
        contexto.ocupacionFija.map(
            intervalo => ({
                inicio:
                    intervalo.inicio,

                fin:
                    intervalo.fin
            })
        );

    const conteo =
        new Map(
            contexto.conteoFijo
        );


    variables.forEach(
        (
            variable,
            indice
        ) => {

            const opcion =
                opciones[indice];


            if (
                !opcion ||
                opcion.tipo ===
                "ninguno"
            ) {

                return;

            }


            const actividadId =
                String(
                    variable.actividad.id
                );


            conteo.set(
                actividadId,
                (
                    conteo.get(
                        actividadId
                    ) ||
                    0
                ) + 1
            );


            if (
                opcion.ocupa
            ) {

                ocupacion.push({
                    inicio:
                        opcion.inicioMs,

                    fin:
                        opcion.finMs
                });

            }

        }
    );


    const preservados =
        [];

    const preservadosSet =
        new Set();

    let movimientos =
        0;


    variables.forEach(
        (
            variable,
            indice
        ) => {

            const opcion =
                opciones[indice];


            if (
                opcion
            ) {

                movimientos +=
                    Number(
                        opcion.movimiento
                    ) ||
                    0;

                return;

            }


            if (
                !variable.reserva
            ) {

                return;

            }


            const intervalo =
                obtenerIntervaloSesionGlobal(
                    variable.reserva
                );

            const ocupa =
                Boolean(
                    intervalo &&
                    intervalo.fin >
                    contexto.ahoraMs
                );


            if (
                ocupa &&
                intervaloSolapaOcupacionGlobal(
                    intervalo.inicio,
                    intervalo.fin,
                    ocupacion
                )
            ) {

                movimientos +=
                    2;

                return;

            }


            preservados.push(
                indice
            );

            preservadosSet.add(
                indice
            );


            const actividadId =
                String(
                    variable.actividad.id
                );


            conteo.set(
                actividadId,
                (
                    conteo.get(
                        actividadId
                    ) ||
                    0
                ) + 1
            );


            if (
                ocupa
            ) {

                ocupacion.push({
                    inicio:
                        intervalo.inicio,

                    fin:
                        intervalo.fin
                });

            }

        }
    );


    let cobertura =
        contexto.coberturaR1Fija;

    let asignadas =
        0;

    let calidad =
        0;

    let distancia =
        0;


    variables.forEach(
        (
            variable,
            indice
        ) => {

            const opcion =
                opciones[indice];


            if (
                !opcion ||
                !opcion.cuenta ||
                !variable.esNecesidad
            ) {

                return;

            }


            asignadas++;


            if (
                variable.numeroRepaso ===
                1
            ) {

                cobertura++;

            }


            const actividadId =
                String(
                    variable.actividad.id
                );

            const totalSesiones =
                conteo.get(
                    actividadId
                ) ||
                0;


            calidad +=
                calcularPrioridadActividad(
                    variable.actividad,
                    variable.actividad
                        .diasRestantes,
                    totalSesiones
                );


            distancia +=
                Number(
                    opcion.distancia
                ) ||
                0;

        }
    );


    const descriptores =
        variables.map(
            (
                variable,
                indice
            ) => {

                const opcion =
                    opciones[indice];

                let inicio =
                    DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;

                let bloqueId =
                    "~";

                let tipo =
                    "ninguno";


                if (
                    opcion
                ) {

                    inicio =
                        Number.isFinite(
                            opcion.inicioMs
                        )
                            ? opcion.inicioMs
                            : DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;

                    bloqueId =
                        String(
                            opcion.bloqueId ??
                            "~"
                        );

                    tipo =
                        opcion.tipo;

                }
                else if (
                    preservadosSet.has(
                        indice
                    )
                ) {

                    const intervalo =
                        obtenerIntervaloSesionGlobal(
                            variable.reserva
                        );


                    inicio =
                        intervalo
                            ? intervalo.inicio
                            : DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;

                    bloqueId =
                        String(
                            variable.reserva
                                .bloqueId ??
                            "~"
                        );

                    tipo =
                        "actual";

                }


                return {

                    prioridad:
                        Number(
                            variable.actividad
                                .prioridadPlanificacion
                        ) ||
                        0,

                    entrega:
                        variable.actividad
                            .fechaEntregaObjeto
                            ? variable.actividad
                                .fechaEntregaObjeto
                                .getTime()
                            : DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL,

                    actividadId:
                        String(
                            variable.actividad.id
                        ),

                    numeroRepaso:
                        variable.numeroRepaso,

                    inicio,

                    bloqueId,

                    tipo

                };

            }
        );


    descriptores.sort(
        (a, b) => {

            if (
                a.prioridad !==
                b.prioridad
            ) {

                return (
                    b.prioridad -
                    a.prioridad
                );

            }


            if (
                a.entrega !==
                b.entrega
            ) {

                return (
                    a.entrega -
                    b.entrega
                );

            }


            const comparacionId =
                compararIdentificadoresGlobales(
                    a.actividadId,
                    b.actividadId
                );


            if (
                comparacionId !==
                0
            ) {

                return comparacionId;

            }


            return (
                a.numeroRepaso -
                b.numeroRepaso
            );

        }
    );


    const firma =
        descriptores
            .map(
                descriptor =>
                    [
                        descriptor.actividadId,
                        descriptor.numeroRepaso,
                        descriptor.tipo,
                        String(
                            descriptor.inicio
                        ).padStart(
                            16,
                            "0"
                        ),
                        descriptor.bloqueId
                    ].join("|")
            )
            .join("~");


    return {

        cobertura,

        asignadas,

        calidad,

        distancia,

        movimientos,

        firma,

        opciones:
            opciones.slice(),

        preservados

    };

}


function esMetricaMejorPlanificacionGlobal(
    candidata,
    actual
) {

    if (
        !actual
    ) {

        return true;

    }


    if (
        candidata.cobertura !==
        actual.cobertura
    ) {

        return (
            candidata.cobertura >
            actual.cobertura
        );

    }


    if (
        candidata.asignadas !==
        actual.asignadas
    ) {

        return (
            candidata.asignadas >
            actual.asignadas
        );

    }


    if (
        candidata.calidad !==
        actual.calidad
    ) {

        return (
            candidata.calidad >
            actual.calidad
        );

    }


    if (
        candidata.distancia !==
        actual.distancia
    ) {

        return (
            candidata.distancia <
            actual.distancia
        );

    }


    if (
        candidata.movimientos !==
        actual.movimientos
    ) {

        return (
            candidata.movimientos <
            actual.movimientos
        );

    }


    return (
        candidata.firma <
        actual.firma
    );

}


function limitePuedeMejorarPlanificacionGlobal(
    limite,
    mejor
) {

    if (
        !mejor
    ) {

        return true;

    }


    if (
        limite.cobertura !==
        mejor.cobertura
    ) {

        return (
            limite.cobertura >
            mejor.cobertura
        );

    }


    if (
        limite.asignadas !==
        mejor.asignadas
    ) {

        return (
            limite.asignadas >
            mejor.asignadas
        );

    }


    if (
        limite.calidad !==
        mejor.calidad
    ) {

        return (
            limite.calidad >
            mejor.calidad
        );

    }


    if (
        limite.distancia !==
        mejor.distancia
    ) {

        return (
            limite.distancia <
            mejor.distancia
        );

    }


    if (
        limite.movimientos !==
        mejor.movimientos
    ) {

        return (
            limite.movimientos <
            mejor.movimientos
        );

    }


    return true;

}


function resolverPlanificacionGlobal(
    contexto
) {

    const variables =
        contexto.variables;

    const totalVariables =
        variables.length;

    const opcionesElegidas =
        new Array(
            totalVariables
        ).fill(
            null
        );

    const finGrupo =
        new Array(
            totalVariables
        ).fill(
            -1
        );


    for (
        let indice = totalVariables - 1;
        indice >= 0;
        indice--
    ) {

        if (
            indice ===
            totalVariables -
            1 ||
            variables[indice]
                .grupoSimetria !==
            variables[
                indice +
                1
            ].grupoSimetria
        ) {

            finGrupo[indice] =
                indice;

        }
        else {

            finGrupo[indice] =
                finGrupo[
                    indice +
                    1
                ];

        }

    }

    const finFamilia =
        new Array(
            totalVariables
        ).fill(
            -1
        );


    for (
        let indice = totalVariables - 1;
        indice >= 0;
        indice--
    ) {

        if (
            indice ===
            totalVariables -
            1 ||
            variables[indice]
                .familiaDistancia !==
            variables[
                indice +
                1
            ].familiaDistancia
        ) {

            finFamilia[indice] =
                indice;

        }
        else {

            finFamilia[indice] =
                finFamilia[
                    indice +
                    1
                ];

        }

    }


    const sufijos =
        new Array(
            totalVariables +
            1
        );


    sufijos[totalVariables] = {

        cobertura:
            0,

        asignadas:
            0,

        calidad:
            0,

        distancia:
            0

    };


    for (
        let indice = totalVariables - 1;
        indice >= 0;
        indice--
    ) {

        const variable =
            variables[indice];

        const siguiente =
            sufijos[
                indice +
                1
            ];

        const contable =
            Boolean(
                variable.esNecesidad &&
                variable.tieneOpcionContable
            );


        sufijos[indice] = {

            cobertura:
                siguiente.cobertura +
                (
                    contable &&
                    variable.numeroRepaso ===
                    1
                        ? 1
                        : 0
                ),

            asignadas:
                siguiente.asignadas +
                (
                    contable
                        ? 1
                        : 0
                ),

            calidad:
                siguiente.calidad +
                (
                    contable
                        ? variable
                            .maxCalidadNecesidad
                        : 0
                ),

            distancia:
                siguiente.distancia +
                (
                    contable
                        ? variable
                            .minDistanciaNecesidad
                        : 0
                )

        };

    }


    const limiteNodos =
        Math.max(
            1,
            Number(
                CONFIG_REPASOS
                    .limiteNodosPlanificacionGlobal
            ) ||
            250000
        );

    const limiteTiempoMs =
        Math.max(
            1,
            Number(
                CONFIG_REPASOS
                    .limiteTiempoPlanificacionGlobalMs
            ) ||
            2500
        );

    const inicioBusqueda =
        Date.now();

    const ocupacion =
        contexto.ocupacionFija.map(
            intervalo => ({
                inicio:
                    intervalo.inicio,

                fin:
                    intervalo.fin
            })
        );

    const metricasActuales = {

        cobertura:
            contexto.coberturaR1Fija,

        asignadas:
            0,

        calidad:
            0,

        distancia:
            0,

        movimientos:
            0

    };


    let nodos =
        0;

    let mejor =
        null;

    const ultimoOpcionGrupo =
        new Map();

    const gruposCerrados =
        new Set();

    const lanzarLimite =
        () => {

            const error =
                new Error(
                    "La planificación global de repasos superó el límite de búsqueda sin demostrar el óptimo."
                );


            error.name =
                "LimitePlanificacionRepasosError";


            throw error;

        };


    const buscar =
        indice => {

            nodos++;


            if (
                nodos >
                limiteNodos ||
                (
                    nodos % 512 ===
                    0 &&
                    Date.now() -
                    inicioBusqueda >
                    limiteTiempoMs
                )
            ) {

                lanzarLimite();

            }


            if (
                indice >=
                totalVariables
            ) {

                const metrica =
                    evaluarMetricaPlanificacionGlobal(
                        contexto,
                        opcionesElegidas
                    );


                if (
                    esMetricaMejorPlanificacionGlobal(
                        metrica,
                        mejor
                    )
                ) {

                    mejor =
                        metrica;

                }


                return;

            }


            const variable =
                variables[indice];


            if (
                mejor
            ) {

                const sufijo =
                    sufijos[indice];

                const distanciaSufijoBase =
                    sufijo.distancia;

                let distanciaAjustadaGrupo =
                    distanciaSufijoBase;

                let distanciaAjustadaFamilia =
                    distanciaSufijoBase;


                if (
                    variable.grupoSimetria &&
                    variable.esNecesidad &&
                    variable.tieneOpcionContable
                ) {

                    const fin =
                        finGrupo[indice];

                    const miembros =
                        fin -
                        indice +
                        1;

                    const distanciaGenerica =
                        variable
                            .minDistanciaNecesidad *
                        miembros;

                    let distanciaAcotada =
                        0;


                    if (
                        !gruposCerrados.has(
                            variable
                                .grupoSimetria
                        )
                    ) {

                        const ultimo =
                            ultimoOpcionGrupo.has(
                                variable
                                    .grupoSimetria
                            )
                                ? ultimoOpcionGrupo.get(
                                    variable
                                        .grupoSimetria
                                )
                                : -1;


                        for (
                            let posicion = 1;
                            posicion <=
                            miembros;
                            posicion++
                        ) {

                            const minima =
                                variable
                                    .distanciasMinimasDesde[
                                    ultimo +
                                    posicion
                                ];


                            if (
                                Number.isFinite(
                                    minima
                                ) &&
                                minima <
                                DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL
                            ) {

                                distanciaAcotada +=
                                    minima;

                            }

                        }

                    }


                    distanciaAjustadaGrupo =
                        distanciaSufijoBase -
                        distanciaGenerica +
                        distanciaAcotada;

                }


                if (
                    variable.familiaDistancia &&
                    variable.esNecesidad &&
                    variable.tieneOpcionContable
                ) {

                    const fin =
                        finFamilia[indice];

                    const miembros =
                        fin -
                        indice +
                        1;

                    const distanciaGenerica =
                        variable
                            .minDistanciaNecesidad *
                        miembros;

                    let miembrosAsignables =
                        0;


                    for (
                        let posicion = indice;
                        posicion <= fin;
                        posicion++
                    ) {

                        const miembro =
                            variables[posicion];


                        if (
                            gruposCerrados.has(
                                miembro
                                    .grupoSimetria
                            )
                        ) {

                            continue;

                        }


                        miembrosAsignables++;

                    }


                    let distanciaAcotada =
                        0;


                    if (
                        miembrosAsignables ===
                        1
                    ) {

                        let minima =
                            DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;


                        for (
                            const opcion
                            of variable.opciones
                        ) {

                            if (
                                !opcion.cuenta ||
                                (
                                    opcion.ocupa &&
                                    intervaloSolapaOcupacionGlobal(
                                        opcion.inicioMs,
                                        opcion.finMs,
                                        ocupacion
                                    )
                                )
                            ) {

                                continue;

                            }


                            minima =
                                Math.min(
                                    minima,
                                    opcion.distancia
                                );

                        }


                        if (
                            Number.isFinite(
                                minima
                            ) &&
                            minima <
                            DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL
                        ) {

                            distanciaAcotada =
                                minima;

                        }

                    }
                    else {

                        const distanciasDisponibles =
                            variable.opciones
                                .filter(
                                    opcion => {

                                        if (
                                            !opcion.cuenta
                                        ) {

                                            return false;

                                        }


                                        return (
                                            !opcion.ocupa ||
                                            !intervaloSolapaOcupacionGlobal(
                                                opcion.inicioMs,
                                                opcion.finMs,
                                                ocupacion
                                            )
                                        );

                                    }
                                )
                                .map(
                                    opcion =>
                                        opcion.distancia
                                )
                                .sort(
                                    (a, b) =>
                                        a - b
                                );


                        for (
                            let posicion = 0;
                            posicion <
                            miembrosAsignables &&
                            posicion <
                            distanciasDisponibles.length;
                            posicion++
                        ) {

                            distanciaAcotada +=
                                distanciasDisponibles[
                                    posicion
                                ];

                        }

                    }


                    distanciaAjustadaFamilia =
                        distanciaSufijoBase -
                        distanciaGenerica +
                        distanciaAcotada;

                }


                const coberturaLimite =
                    metricasActuales
                        .cobertura +
                    sufijo.cobertura;

                const asignadasLimite =
                    metricasActuales
                        .asignadas +
                    sufijo.asignadas;

                const calidadLimite =
                    metricasActuales
                        .calidad +
                    sufijo.calidad;

                const distanciaSufijo =
                    Math.max(
                        distanciaAjustadaGrupo,
                        distanciaAjustadaFamilia
                    );


                const limite = {

                    cobertura:
                        coberturaLimite,

                    asignadas:
                        asignadasLimite,

                    calidad:
                        calidadLimite,

                    distancia:
                        metricasActuales
                            .distancia +
                        distanciaSufijo,

                    movimientos:
                        metricasActuales
                            .movimientos

                };


                if (
                    !limitePuedeMejorarPlanificacionGlobal(
                        limite,
                        mejor
                    )
                ) {

                    return;

                }

            }


            const grupo =
                variable.grupoSimetria;

            const grupoCerrado =
                Boolean(
                    grupo &&
                    gruposCerrados.has(
                        grupo
                    )
                );

            const ultimoOpcion =
                grupo &&
                ultimoOpcionGrupo.has(
                    grupo
                )
                    ? ultimoOpcionGrupo.get(
                        grupo
                    )
                    : -1;

            const disponibles =
                variable.opciones.filter(
                    opcion => {

                        const disponible =
                            !opcion.ocupa ||
                            !intervaloSolapaOcupacionGlobal(
                                opcion.inicioMs,
                                opcion.finMs,
                                ocupacion
                            );


                        if (
                            !disponible
                        ) {

                            return false;

                        }


                        if (
                            !grupo
                        ) {

                            return true;

                        }


                        if (
                            grupoCerrado
                        ) {

                            return opcion.tipo ===
                                "ninguno";

                        }


                        if (
                            opcion.tipo ===
                            "ninguno"
                        ) {

                            return true;

                        }


                        return (
                            opcion.indice >
                            ultimoOpcion
                        );

                    }
                );


            if (
                disponibles.length ===
                0
            ) {

                opcionesElegidas[indice] =
                    null;

                const grupoEstabaCerrado =
                    grupo &&
                    gruposCerrados.has(
                        grupo
                    );


                if (
                    grupo
                ) {

                    gruposCerrados.add(
                        grupo
                    );

                }


                buscar(
                    indice +
                    1
                );


                if (
                    grupo &&
                    !grupoEstabaCerrado
                ) {

                    gruposCerrados.delete(
                        grupo
                    );

                }


                opcionesElegidas[indice] =
                    null;

                return;

            }


            for (
                const opcion
                of disponibles
            ) {

                opcionesElegidas[indice] =
                    opcion;

                const grupoEstabaCerrado =
                    grupo &&
                    gruposCerrados.has(
                        grupo
                    );

                const indiceAnteriorGrupo =
                    grupo
                        ? ultimoOpcionGrupo.get(
                            grupo
                        )
                        : undefined;


                if (
                    grupo
                ) {

                    if (
                        opcion.tipo ===
                        "ninguno"
                    ) {

                        gruposCerrados.add(
                            grupo
                        );

                    }
                    else {

                        ultimoOpcionGrupo.set(
                            grupo,
                            opcion.indice
                        );

                    }

                }


                if (
                    opcion.ocupa
                ) {

                    ocupacion.push({
                        inicio:
                            opcion.inicioMs,

                        fin:
                            opcion.finMs
                    });

                }


                if (
                    opcion.cuenta &&
                    variable.esNecesidad
                ) {

                    metricasActuales
                        .asignadas++;


                    if (
                        variable.numeroRepaso ===
                        1
                    ) {

                        metricasActuales
                            .cobertura++;

                    }


                    metricasActuales
                        .calidad +=
                        variable
                            .maxCalidadNecesidad;


                    metricasActuales
                        .distancia +=
                        Number(
                            opcion.distancia
                        ) ||
                        0;

                }


                metricasActuales
                    .movimientos +=
                    Number(
                        opcion.movimiento
                    ) ||
                    0;


                buscar(
                    indice +
                    1
                );


                metricasActuales
                    .movimientos -=
                    Number(
                        opcion.movimiento
                    ) ||
                    0;


                if (
                    opcion.cuenta &&
                    variable.esNecesidad
                ) {

                    metricasActuales
                        .distancia -=
                        Number(
                            opcion.distancia
                        ) ||
                        0;

                    metricasActuales
                        .calidad -=
                        variable
                            .maxCalidadNecesidad;


                    if (
                        variable.numeroRepaso ===
                        1
                    ) {

                        metricasActuales
                            .cobertura--;

                    }


                    metricasActuales
                        .asignadas--;

                }


                if (
                    opcion.ocupa
                ) {

                    ocupacion.pop();

                }


                if (
                    grupo
                ) {

                    if (
                        opcion.tipo ===
                        "ninguno"
                    ) {

                        if (
                            !grupoEstabaCerrado
                        ) {

                            gruposCerrados.delete(
                                grupo
                            );

                        }

                    }
                    else if (
                        indiceAnteriorGrupo ===
                        undefined
                    ) {

                        ultimoOpcionGrupo.delete(
                            grupo
                        );

                    }
                    else {

                        ultimoOpcionGrupo.set(
                            grupo,
                            indiceAnteriorGrupo
                        );

                    }

                }

            }


            opcionesElegidas[indice] =
                null;

        };


    buscar(
        0
    );


    return mejor;

}


function actualizarSesionConBloquePlanificacionGlobal(
    sesion,
    bloque
) {

    return {

        ...sesion,

        fechaProgramada:
            bloque.fechaInicio
                .toISOString(),

        fechaFin:
            bloque.fechaFin
                .toISOString(),

        bloqueId:
            bloque.id,

        bloqueTipo:
            bloque.tipo,

        bloqueOrigen:
            bloque.origen

    };

}


function compararVariablesResultadoGlobal(
    a,
    b
) {

    const prioridadA =
        Number(
            a.actividad
                .prioridadPlanificacion
        ) || 0;

    const prioridadB =
        Number(
            b.actividad
                .prioridadPlanificacion
        ) || 0;


    if (
        prioridadA !==
        prioridadB
    ) {

        return (
            prioridadB -
            prioridadA
        );

    }


    const entregaA =
        a.actividad
            .fechaEntregaObjeto
            ? a.actividad
                .fechaEntregaObjeto
                .getTime()
            : DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;

    const entregaB =
        b.actividad
            .fechaEntregaObjeto
            ? b.actividad
                .fechaEntregaObjeto
                .getTime()
            : DISTANCIA_INVALIDA_PLANIFICACION_GLOBAL;


    if (
        entregaA !==
        entregaB
    ) {

        return (
            entregaA -
            entregaB
        );

    }


    const comparacionId =
        compararIdentificadoresGlobales(
            a.actividad.id,
            b.actividad.id
        );


    if (
        comparacionId !==
        0
    ) {

        return comparacionId;

    }


    return (
        a.numeroRepaso -
        b.numeroRepaso
    );

}


function construirResultadoPlanificacionGlobal(
    contexto,
    mejor
) {

    const opciones =
        Array.isArray(
            mejor?.opciones
        )
            ? mejor.opciones
            : [];

    const preservados =
        new Set(
            Array.isArray(
                mejor?.preservados
            )
                ? mejor.preservados
                : []
        );

    const sesiones =
        [];

    const nuevasSesiones =
        [];


    contexto.sesionesOriginales.forEach(
        sesion => {

            if (
                sesion.estado !==
                "pendiente"
            ) {

                sesiones.push({
                    ...sesion
                });

                return;

            }


            const variable =
                contexto.variablePorSesionId.get(
                    String(
                        sesion.id
                    )
                );


            if (
                !variable
            ) {

                if (
                    !contexto.idsDescartados.has(
                        String(
                            sesion.id
                        )
                    )
                ) {

                    sesiones.push({
                        ...sesion
                    });

                }

                return;

            }


            const opcion =
                opciones[
                    variable.indice
                ] ||
                null;


            if (
                opcion &&
                opcion.tipo ===
                "bloque"
            ) {

                sesiones.push(
                    actualizarSesionConBloquePlanificacionGlobal(
                        sesion,
                        opcion.bloque
                    )
                );

                return;

            }


            if (
                opcion &&
                opcion.tipo ===
                "actual"
            ) {

                sesiones.push({
                    ...sesion
                });

                return;

            }


            if (
                preservados.has(
                    variable.indice
                )
            ) {

                sesiones.push({
                    ...sesion
                });

            }

        }
    );


    const variablesNuevas =
        contexto.variables
            .filter(
                variable => {

                    const opcion =
                        opciones[
                            variable.indice
                        ];


                    return (
                        !variable.reserva &&
                        opcion &&
                        opcion.tipo ===
                        "bloque"
                    );

                }
            )
            .sort(
                compararVariablesResultadoGlobal
            );


    variablesNuevas.forEach(
        variable => {

            const opcion =
                opciones[
                    variable.indice
                ];

            const sesion =
                crearSesionRepaso(
                    variable.actividad,
                    variable.numeroRepaso,
                    opcion.bloque
                );


            nuevasSesiones.push(
                sesion
            );

            sesiones.push(
                sesion
            );

        }
    );


    return {

        sesiones,

        nuevasSesiones

    };

}


/* =========================================================
   PLANIFICACIÓN VORAZ HISTÓRICA
========================================================= */

function planificarSesionesVorazHistorica(
    actividades,
    bloques
) {

    const nuevasSesiones = [];

    const reasignacionesAceptadas = [];


    if (
        !Array.isArray(actividades) ||
        !Array.isArray(bloques)
    ) {

        return nuevasSesiones;

    }


    const bloquesTodos =
        [...bloques];


    const sesionesTrabajo =
        Array.isArray(
            estadoRepasos.sesiones
        )
            ? estadoRepasos.sesiones.map(
                sesion => ({
                    ...sesion
                })
            )
            : [];


    planificarCoberturaInicial(
        actividades,
        bloquesTodos,
        sesionesTrabajo,
        nuevasSesiones,
        reasignacionesAceptadas
    );


    /*
     * =====================================================
     * FASES ESTRICTAS
     * =====================================================
     *
     * Fase 1 -> repaso 1
     * Fase 2 -> repaso 2
     * Fase 3 -> repaso 3
     * Fase 4 -> repaso 4
     *
     * Una actividad solamente entra en una fase
     * si puede solicitar ese número de repaso.
     */

    for (
        let numeroRepaso = 1;
        numeroRepaso <=
        CONFIG_REPASOS.maximoRepasos;
        numeroRepaso++
    ) {

        /*
         * Determinar las actividades que pueden
         * solicitar ESTE número de repaso.
         *
         * Una actividad queda bloqueada si existe
         * un repaso pendiente anterior.
         */

        const actividadesElegibles =
            actividades
                .filter(
                    actividad => {

                        const maxRepasosActividad =
                        obtenerMaxRepasos(
                            actividad.esquemaRepaso,
                            actividad.tipo
                        );


                        if (
                            numeroRepaso >
                            maxRepasosActividad
                        ) {
                            return false;
                        }


                        const sesionesActividad =
                            [
                                ...sesionesTrabajo,
                                ...nuevasSesiones
                            ]
                                .filter(
                                    sesion =>
                                        String(
                                            sesion.actividadId
                                        ) ===
                                        String(
                                            actividad.id
                                        )
                                );


                        /*
                         * No crear un repaso que ya existe.
                         */

                        const yaExiste =
                            sesionesActividad.some(
                                sesion =>
                                    Number(
                                        sesion.numeroRepaso
                                    ) ===
                                    numeroRepaso
                            );


                        if (
                            yaExiste
                        ) {

                            return false;

                        }


                        /*
                         * Si existe cualquier repaso
                         * anterior pendiente, no se puede
                         * saltar al siguiente.
                         *
                         * Ejemplo:
                         *
                         * 1 completado
                         * 2 pendiente
                         *
                         * -> no puede solicitar 3.
                         */

                        const tieneRepasoAnteriorPendiente =
                            sesionesActividad.some(
                                sesion =>

                                    sesion.estado ===
                                    "pendiente" &&

                                    Number(
                                        sesion.numeroRepaso
                                    ) <
                                    numeroRepaso
                            );


                        if (
                            tieneRepasoAnteriorPendiente
                        ) {

                            return false;

                        }


                        /*
                         * Para solicitar el repaso N,
                         * todos los repasos anteriores
                         * deben existir.
                         *
                         * Esto evita saltos producidos
                         * por historial limpiado o datos
                         * incompletos.
                         */

                        for (
                            let anterior = 1;
                            anterior < numeroRepaso;
                            anterior++
                        ) {

                            const existeAnterior =
                                sesionesActividad.some(
                                    sesion =>
                                        Number(
                                            sesion.numeroRepaso
                                        ) ===
                                        anterior
                                );


                            if (
                                !existeAnterior
                            ) {

                                return false;

                            }

                        }


                        return true;

                    }
                )
                .sort(
                    (a, b) => {

                        if (
                            b.prioridadPlanificacion !==
                            a.prioridadPlanificacion
                        ) {

                            return (
                                b.prioridadPlanificacion -
                                a.prioridadPlanificacion
                            );

                        }


                        return (
                            a.fechaEntregaObjeto -
                            b.fechaEntregaObjeto
                        );

                    }
                );


        for (
            const actividad
            of actividadesElegibles
        ) {

            /*
             * Protección adicional contra superar
             * el máximo configurado.
             */

            if (
                numeroRepaso >
                CONFIG_REPASOS.maximoRepasos
            ) {

                continue;

            }


            const sesionesConsideradas =
                [
                    ...sesionesTrabajo,
                    ...nuevasSesiones
                ];


            /*
             * Primero utilizar bloques libres.
             */

            const bloquesLibres =
                filtrarBloquesNoOcupados(
                    bloquesTodos,
                    sesionesConsideradas
                );


            let bloque =
                buscarMejorBloque(
                    actividad,
                    numeroRepaso,
                    bloquesLibres,
                    sesionesConsideradas
                );


            /*
             * Si no existe ningún bloque válido,
             * esta actividad no bloquea a las demás.
             */

            if (
                !bloque
            ) {

                continue;

            }


            const sesion =
                crearSesionRepaso(
                    actividad,
                    numeroRepaso,
                    bloque
                );


            nuevasSesiones.push(
                sesion
            );


            /*
             * Actualizar inmediatamente la copia
             * de trabajo para que una segunda
             * iteración no pueda crear el mismo
             * repaso.
             *
             * No se modifica todavía el estado real.
             */

            actividad.sesionesExistentes =
                (
                    actividad.sesionesExistentes ||
                    0
                ) + 1;


            actividad.necesitaPrimeraSesion =
                false;

        }

    }


    /*
     * Aplicar las reasignaciones aceptadas al
     * estado real solamente una vez.
     */

    if (
        reasignacionesAceptadas.length > 0
    ) {

        aplicarReasignacionesTemporales(
            estadoRepasos.sesiones,
            reasignacionesAceptadas
        );

    }


    return nuevasSesiones;

}


function buscarReasignacionSeguraParaPrimerRepaso(
    actividadNueva,
    bloques,
    sesionesConsideradas,
    actividades
) {

    if (
        !actividadNueva ||
        !Array.isArray(bloques) ||
        !Array.isArray(sesionesConsideradas) ||
        !Array.isArray(actividades)
    ) {

        return null;

    }


    /*
     * Solamente sesiones pendientes posteriores
     * al primer repaso pueden ser desplazadas.
     *
     * Nunca:
     *
     * - repaso 1;
     * - sesiones completadas.
     */

    const sesionesDesplazables =
        sesionesConsideradas
            .filter(
                sesion =>

                    sesion &&
                    sesion.estado ===
                    "pendiente" &&

                    Number(
                        sesion.numeroRepaso
                    ) > 1
            );


    if (
        sesionesDesplazables.length === 0
    ) {

        return null;

    }


    /*
     * Primero comprobar todos los bloques
     * ocupados por esas sesiones.
     *
     * Se priorizan los bloques más cercanos
     * a la fecha ideal del nuevo repaso 1.
     */

    const candidatos = [];


    sesionesDesplazables.forEach(
        sesion => {

            /*
             * Resolver el bloque actual que
             * representa el hueco de la sesión.
             *
             * 1. Coincidencia exacta por ID.
             *    Los bloques temporales conservan
             *    identidad estable entre generaciones.
             *
             * 2. Cobertura íntegra del intervalo.
             *    Los IDs recurrentes se regeneran en
             *    cada generación y no pueden coincidir
             *    con un bloqueId persistido de una
             *    generación anterior.
             */

            let bloque =
                bloques.find(
                    item =>
                        String(
                            item.id
                        ) ===
                        String(
                            sesion.bloqueId
                        )
                );


            if (
                !bloque
            ) {

                const fechaSesion =
                    convertirAFecha(
                        sesion.fechaProgramada
                    );


                const fechaFinSesion =
                    convertirAFecha(
                        sesion.fechaFin
                    );


                if (
                    fechaSesion &&
                    fechaFinSesion
                ) {

                    bloque =
                        bloques.find(
                            item => {

                                const inicioBloque =
                                    convertirAFecha(
                                        item.fechaInicio ??
                                        item.inicio
                                    );

                                const finBloque =
                                    convertirAFecha(
                                        item.fechaFin ??
                                        item.fin
                                    );

                                if (
                                    !inicioBloque ||
                                    !finBloque
                                ) {
                                    return false;
                                }

                                return (
                                    inicioBloque <=
                                    fechaSesion &&
                                    finBloque >=
                                    fechaFinSesion
                                );

                            }
                        );

                }

            }


            if (
                !bloque
            ) {

                return;

            }


            /*
             * El bloque debe ser realmente válido
             * para la nueva actividad.
             */

            if (
                !esBloqueValidoParaActividad(
                    bloque,
                    actividadNueva
                )
            ) {

                return;

            }


            /*
             * Si existe otra sesión solapada en el
             * mismo bloque, no intentar desplazar
             * una sola de ellas.
             */

            const sesionesEnBloque =
                sesionesConsideradas.filter(
                    existente =>

                        existente.id !==
                        sesion.id &&

                        bloquesSeSolapan(
                            bloque,
                            {
                                fechaProgramada:
                                    existente.fechaProgramada,

                                fechaFin:
                                    existente.fechaFin
                            }
                        )
                );


            if (
                sesionesEnBloque.length > 0
            ) {

                return;

            }


            const distancia =
                calcularDistanciaBloqueAFechaIdeal(
                    actividadNueva,
                    1,
                    bloque
                );


            candidatos.push({

                sesion,

                bloque,

                distancia

            });

        }
    );


    candidatos.sort(
        (a, b) =>
            a.distancia -
            b.distancia
    );


    /*
     * Intentar cada candidato hasta encontrar
     * una reasignación completamente factible.
     */

    for (
        const candidato
        of candidatos
    ) {

        const actividadAfectada =
            actividades.find(
                item =>
                    String(
                        item.id
                    ) ===
                    String(
                        candidato.sesion.actividadId
                    )
            );


        if (
            !actividadAfectada
        ) {

            continue;

        }


        const resultado =
            simularReasignacionSesion(
                candidato.sesion,
                candidato.bloque,
                actividadAfectada,
                bloques,
                sesionesConsideradas
            );


        if (
            resultado
        ) {

            return {

                bloqueLiberado:
                    candidato.bloque,

                reasignaciones:
                    resultado.reasignaciones

            };

        }

    }


    return null;

}

function esBloqueValidoParaActividad(
    bloque,
    actividad
) {

    if (
        !bloque ||
        !actividad
    ) {

        return false;

    }


    const inicio =
        convertirAFecha(
            bloque.fechaInicio
        );


    const fin =
        convertirAFecha(
            bloque.fechaFin
        );


    const entrega =
        convertirAFecha(
            actividad.limiteEntregaObjeto ??
            actividad.fechaEntregaObjeto
        );


    if (
        !inicio ||
        !fin ||
        !entrega
    ) {

        return false;

    }


    const ahora =
        new Date();


    if (
        inicio <= ahora
    ) {

        return false;

    }


    /*
     * El bloque completo debe terminar
     * estrictamente antes del límite de entrega.
     *
     * Para fechas sin hora, el límite es el final
     * del día local; para fechas con hora, el
     * instante exacto.
     */

    if (
        fin >= entrega
    ) {

        return false;

    }


    return true;

}

function calcularDistanciaBloqueAFechaIdeal(
    actividad,
    numeroRepaso,
    bloque
) {

    const fechaIdeal =
        calcularFechaIdealRepaso(
            actividad,
            numeroRepaso
        );


    const inicio =
        convertirAFecha(
            bloque?.fechaInicio
        );


    if (
        !fechaIdeal ||
        !inicio
    ) {

        return Number.MAX_SAFE_INTEGER;

    }


    return Math.abs(
        inicio.getTime() -
        fechaIdeal.getTime()
    );

}

function simularReasignacionSesion(
    sesionObjetivo,
    bloqueNuevo,
    actividad,
    bloques,
    sesionesConsideradas
) {

    if (
        !sesionObjetivo ||
        !bloqueNuevo ||
        !actividad ||
        !Array.isArray(bloques) ||
        !Array.isArray(sesionesConsideradas)
    ) {

        return null;

    }


    if (
        sesionObjetivo.estado !==
        "pendiente"
    ) {

        return null;

    }


    if (
        Number(
            sesionObjetivo.numeroRepaso
        ) <= 1
    ) {

        return null;

    }


    /*
     * El bloque nuevo debe ser válido para
     * la actividad afectada.
     */

    if (
        !esBloqueValidoParaActividad(
            bloqueNuevo,
            actividad
        )
    ) {

        return null;

    }


    /*
     * Crear una copia aislada de las sesiones.
     *
     * La sesión original NO se modifica.
     */

    const sesionesSimuladas =
        sesionesConsideradas
            .map(
                sesion => ({
                    ...sesion
                })
            );


    const objetivoSimulado =
        sesionesSimuladas.find(
            sesion =>
                String(
                    sesion.id
                ) ===
                String(
                    sesionObjetivo.id
                )
        );


    if (
        !objetivoSimulado
    ) {

        return null;

    }


    /*
     * El bloque nuevo no puede estar ocupado
     * por otra sesión.
     */

    const otrasSesiones =
        sesionesSimuladas.filter(
            sesion =>
                String(
                    sesion.id
                ) !==
                String(
                    sesionObjetivo.id
                )
        );


    if (
        bloqueEstaOcupado(
            bloqueNuevo,
            otrasSesiones
        )
    ) {

        return null;

    }


    /*
     * El parámetro recibido representa el bloque
     * que la sesión debe LIBERAR para el
     * Repaso 1.
     *
     * La sesión objetivo necesita un hogar
     * alternativo real antes de considerar libre
     * ese bloque. Se reutilizan los mismos
     * predicados del mecanismo de repasos
     * posteriores y se excluye explícitamente el
     * bloque original como destino.
     */

    const hogaresAlternativos =
        bloques
            .filter(
                bloque =>
                    String(
                        bloque.id
                    ) !==
                    String(
                        bloqueNuevo.id
                    ) &&

                    esBloqueValidoParaActividad(
                        bloque,
                        actividad
                    ) &&

                    !bloqueEstaOcupado(
                        bloque,
                        otrasSesiones
                    )
            )
            .sort(
                (a, b) =>
                    calcularDistanciaBloqueAFechaIdeal(
                        actividad,
                        Number(
                            sesionObjetivo.numeroRepaso
                        ),
                        a
                    ) -
                    calcularDistanciaBloqueAFechaIdeal(
                        actividad,
                        Number(
                            sesionObjetivo.numeroRepaso
                        ),
                        b
                    )
            );


    if (
        hogaresAlternativos.length === 0
    ) {

        /*
         * Sin hogar alternativo válido:
         * rechazar TODA la reasignación.
         * El bloque original NO queda liberado.
         */

        return null;

    }


    const hogarObjetivo =
        hogaresAlternativos[0];


    /*
     * Mover temporalmente el objetivo al
     * hogar alternativo.
     */

    objetivoSimulado.fechaProgramada =
        hogarObjetivo.fechaInicio
            .toISOString();


    objetivoSimulado.fechaFin =
        hogarObjetivo.fechaFin
            .toISOString();


    objetivoSimulado.bloqueId =
        hogarObjetivo.id;


    objetivoSimulado.bloqueTipo =
        hogarObjetivo.tipo;


    objetivoSimulado.bloqueOrigen =
        hogarObjetivo.origen;


    /*
     * Obtener los repasos posteriores
     * pendientes de la misma actividad.
     */

    const posteriores =
        sesionesSimuladas
            .filter(
                sesion =>

                    String(
                        sesion.actividadId
                    ) ===
                    String(
                        actividad.id
                    ) &&

                    Number(
                        sesion.numeroRepaso
                    ) >
                    Number(
                        sesionObjetivo.numeroRepaso
                    ) &&

                    sesion.estado ===
                    "pendiente"
            )
            .sort(
                (a, b) =>
                    Number(
                        a.numeroRepaso
                    ) -
                    Number(
                        b.numeroRepaso
                    )
            );


    /*
     * La simulación debe poder mantener toda
     * la cadena restante.
     */

    const reasignaciones = [

        {

            sesion:
                sesionObjetivo,

            nuevoBloque:
                hogarObjetivo

        }

    ];


    let fechaAnterior =
        convertirAFecha(
            objetivoSimulado.fechaProgramada
        );


    const sesionesBloqueadas =
        sesionesSimuladas.filter(
            sesion =>
                String(
                    sesion.id
                ) !==
                String(
                    sesionObjetivo.id
                )
        );

    sesionesBloqueadas.push(objetivoSimulado);


    for (
        const posterior
        of posteriores
    ) {

        const numeroRepaso =
            Number(
                posterior.numeroRepaso
            );


        const candidatos =
            bloques
                .filter(
                    bloque => {

                        if (
                            !esBloqueValidoParaActividad(
                                bloque,
                                actividad
                            )
                        ) {

                            return false;

                        }


                        /*
                         * El siguiente repaso debe
                         * ocurrir después del anterior.
                         */

                        if (
                            bloque.fechaInicio <=
                            fechaAnterior
                        ) {

                            return false;

                        }


                        /*
                         * No puede utilizar un bloque
                         * ocupado por otra sesión.
                         */

                        if (
                            bloqueEstaOcupado(
                                bloque,
                                sesionesBloqueadas
                            )
                        ) {

                            return false;

                        }


                        /*
                         * Tampoco puede utilizar un
                         * bloque ya asignado dentro
                         * de esta misma simulación.
                         */

                        if (
                            bloqueEstaOcupado(
                                bloque,
                                posteriores
                                    .filter(
                                        item =>
                                            item !==
                                            posterior
                                    )
                            )
                        ) {

                            return false;

                        }


                        return true;

                    }
                )
                .sort(
                    (a, b) =>
                        calcularDistanciaBloqueAFechaIdeal(
                            actividad,
                            numeroRepaso,
                            a
                        ) -
                        calcularDistanciaBloqueAFechaIdeal(
                            actividad,
                            numeroRepaso,
                            b
                        )
                );


        if (
            candidatos.length === 0
        ) {

            /*
             * No existe secuencia completa.
             *
             * Rechazar TODA la reasignación.
             */

            return null;

        }


        const bloqueSeleccionado =
            candidatos[0];


        posterior.fechaProgramada =
            bloqueSeleccionado.fechaInicio
                .toISOString();


        posterior.fechaFin =
            bloqueSeleccionado.fechaFin
                .toISOString();


        posterior.bloqueId =
            bloqueSeleccionado.id;


        posterior.bloqueTipo =
            bloqueSeleccionado.tipo;


        posterior.bloqueOrigen =
            bloqueSeleccionado.origen;


        reasignaciones.push({

            sesion:
                sesionesConsideradas.find(
                    sesion =>
                        String(
                            sesion.id
                        ) ===
                        String(
                            posterior.id
                        )
                ) || posterior,

            nuevoBloque:
                bloqueSeleccionado

        });


        fechaAnterior =
            bloqueSeleccionado.fechaInicio;


        sesionesBloqueadas.push(
            posterior
        );

    }


    return {

        reasignaciones

    };

}

function aplicarReasignacionesTemporales(
    sesiones,
    reasignaciones
) {

    if (
        !Array.isArray(sesiones) ||
        !Array.isArray(reasignaciones)
    ) {

        return;

    }


    reasignaciones.forEach(
        movimiento => {

            if (
                !movimiento ||
                !movimiento.sesion ||
                !movimiento.nuevoBloque
            ) {

                return;

            }


            const sesion =
                sesiones.find(
                    existente =>
                        String(
                            existente.id
                        ) ===
                        String(
                            movimiento.sesion.id
                        )
                );


            /*
             * Nunca modificar una sesión que
             * no exista o que ya esté completada.
             */

            if (
                !sesion ||
                sesion.estado !==
                "pendiente"
            ) {

                return;

            }


            sesion.fechaProgramada =
                movimiento.nuevoBloque
                    .fechaInicio
                    .toISOString();


            sesion.fechaFin =
                movimiento.nuevoBloque
                    .fechaFin
                    .toISOString();


            sesion.bloqueId =
                movimiento.nuevoBloque.id;


            sesion.bloqueTipo =
                movimiento.nuevoBloque.tipo;


            sesion.bloqueOrigen =
                movimiento.nuevoBloque.origen;

        }
    );

}

function bloquesSeSolapan(
    bloque,
    sesion
) {

    if (
        !bloque ||
        !sesion
    ) {

        return false;

    }


    const inicioBloque =
        convertirAFecha(
            bloque.fechaInicio ??
            bloque.inicio
        );


    const finBloque =
        convertirAFecha(
            bloque.fechaFin ??
            bloque.fin
        );


    const inicioSesion =
        convertirAFecha(
            sesion.fechaProgramada
        );


    const finSesion =
        convertirAFecha(
            sesion.fechaFin
        );


    if (
        !inicioBloque ||
        !finBloque ||
        !inicioSesion ||
        !finSesion
    ) {

        return false;

    }


    const tolerancia =
        Number(
            CONFIG_REPASOS
                .toleranciaSolapamientoMs
        ) || 0;


    return (
        inicioBloque <
        (
            finSesion.getTime() +
            tolerancia
        )
        &&
        finBloque >
        (
            inicioSesion.getTime() -
            tolerancia
        )
    );

}

/* =========================================================
   BUSCAR MEJOR BLOQUE
   ========================================================= */

function buscarMejorBloque(
    actividad,
    numeroRepaso,
    bloques,
    sesionesConsideradas = estadoRepasos.sesiones
) {

    if (
        !Array.isArray(bloques) ||
        bloques.length === 0
    ) {
        return null;
    }


    const fechaEntrega =
        actividad.fechaEntregaObjeto;


    const fechaIdeal =
        calcularFechaIdealRepaso(
            actividad,
            numeroRepaso
        );


    if (!fechaIdeal) {
        return null;
    }


    const ahora =
        new Date();


    const candidatos =
        bloques.filter(
            bloque => {

                if (
                    !bloque ||
                    !bloque.fechaInicio ||
                    !bloque.fechaFin
                ) {
                    return false;
                }


                if (
                    bloque.fechaInicio <=
                    ahora
                ) {
                    return false;
                }


                /*
                 * El bloque completo debe terminar
                 * estrictamente antes de la entrega.
                 *
                 * También rechaza un bloque que
                 * termine exactamente a la hora
                 * de entrega.
                 */

                if (
                    bloque.fechaFin >=
                    fechaEntrega
                ) {
                    return false;
                }


                /*
                 * Evitar cualquier sesión existente
                 * o recién creada.
                 */

                if (
                    bloqueEstaOcupado(
                        bloque,
                        sesionesConsideradas
                    )
                ) {
                    return false;
                }


                return true;

            }
        );


    if (
        candidatos.length === 0
    ) {
        return null;
    }


    candidatos.sort(
        (a, b) => {

            const distanciaA =
                Math.abs(
                    a.fechaInicio -
                    fechaIdeal
                );


            const distanciaB =
                Math.abs(
                    b.fechaInicio -
                    fechaIdeal
                );


            if (
                distanciaA !==
                distanciaB
            ) {

                return (
                    distanciaA -
                    distanciaB
                );

            }


            return (
                a.fechaInicio -
                b.fechaInicio
            );

        }
    );


    return candidatos[0];

}


/* =========================================================
   FECHA IDEAL DE REPASO
   ========================================================= */

function calcularFechaIdealRepaso(
    actividad,
    numeroRepaso,
    ahoraReferencia = new Date()
) {

    const ahora =
        convertirAFecha(
            ahoraReferencia
        ) ||
        new Date();


    const entrega =
        actividad.limiteEntregaObjeto ??
        actividad.fechaEntregaObjeto;


    if (
        !entrega ||
        entrega <= ahora
    ) {
        return null;
    }


    /*
     * Si ya existe un repaso completado,
     * usarlo como referencia para el siguiente.
     */

    const sesionesCompletadas =
        estadoRepasos.sesiones
            .filter(
                sesion =>
                    sesion.actividadId ===
                    actividad.id &&
                    sesion.estado ===
                    "completado"
            )
            .sort(
                (a, b) =>
                    convertirAFecha(
                        b.completadoEn ||
                        b.fechaProgramada
                    ) -
                    convertirAFecha(
                        a.completadoEn ||
                        a.fechaProgramada
                    )
            );


    let referencia =
        ahora;


    if (
        numeroRepaso > 1 &&
        sesionesCompletadas.length > 0
    ) {

        const ultimaFecha =
            convertirAFecha(
                sesionesCompletadas[0]
                    .completadoEn ||
                sesionesCompletadas[0]
                    .fechaProgramada
            );


        if (
            ultimaFecha
        ) {

            referencia =
                ultimaFecha > ahora
                    ? ahora
                    : ultimaFecha;

        }

    }


    const indice =
        Math.min(
            Math.max(
                numeroRepaso - 1,
                0
            ),
            CONFIG_REPASOS
                .intervalos.length - 1
        );


    const dias =
        CONFIG_REPASOS
            .intervalos[indice] || 1;


    let ideal =
        sumarDias(
            referencia,
            dias
        );


    /*
     * Cuando quedan 2 días o menos para
     * la entrega, mantener el repaso dentro
     * del tiempo restante y orientarlo hacia
     * el último período válido antes de entregar.
     *
     * No se crea ningún bloque artificial.
     * buscarMejorBloque() decidirá si existe
     * realmente un bloque utilizable.
     */

    const margenMs =
        entrega.getTime() -
        ahora.getTime();


    const dosDiasMs =
        2 *
        24 *
        60 *
        60 *
        1000;


    if (
        margenMs <=
        dosDiasMs
    ) {

        const margenSeguroMs =
            60 *
            1000;


        const limiteAntesEntrega =
            new Date(
                entrega.getTime() -
                margenSeguroMs
            );


        if (
            ideal >=
            entrega ||
            ideal > limiteAntesEntrega
        ) {

            ideal =
                limiteAntesEntrega;

        }

    }
    else if (
        ideal >= entrega
    ) {

        /*
         * Fuera de los últimos 2 días,
         * conservar la lógica existente:
         * acercar la fecha ideal sin cruzar
         * la entrega.
         */

        const margenDias =
            Math.floor(
                margenMs /
                (1000 * 60 * 60 * 24)
            );


        ideal =
            sumarDias(
                ahora,
                Math.max(
                    0,
                    margenDias - 1
                )
            );

    }


    if (
        ideal >= entrega
    ) {
        return null;
    }


    return ideal;

}


/* =========================================================
   CREAR SESIÓN
   ========================================================= */

function crearSesionRepaso(
    actividad,
    numeroRepaso,
    bloque
) {

    return {

        id:
            generarId(),

        actividadId:
            actividad.id,

        actividad:
            actividad.actividad ??
            actividad.nombre ??
            "Actividad",

        materia:
            actividad.materia ??
            "",

        tipoActividad:
            actividad.tipo ??
            "",

        importancia:
            normalizarImportancia(
                actividad.importancia
            ),

        numeroRepaso,

        fechaProgramada:
            bloque.fechaInicio
                .toISOString(),

        fechaFin:
            bloque.fechaFin
                .toISOString(),

        bloqueId:
            bloque.id,

        bloqueTipo:
            bloque.tipo,

        bloqueOrigen:
            bloque.origen,

        estado:
            "pendiente",

        creadoEn:
            new Date()
                .toISOString()

    };

}


/* =========================================================
   CONTADORES
   ========================================================= */

function contarSesionesActividad(
    actividadId
) {

    const id =
        String(
            actividadId
        );


    return estadoRepasos.sesiones.filter(
        sesion =>
            String(
                sesion.actividadId
            ) === id
    ).length;

}


function contarRepasosRealizados(
    actividadId
) {

    const id =
        String(
            actividadId
        );


    return estadoRepasos.sesiones.filter(
        sesion =>
            String(
                sesion.actividadId
            ) === id &&
            sesion.estado ===
            "completado"
    ).length;

}

function esUltimoRepasoDeActividad(
    actividadId
) {

    const id =
        String(
            actividadId
        );

    const actividad =
        Array.isArray(
            estadoRepasos.actividades
        )
            ? estadoRepasos.actividades.find(
                item =>
                    item &&
                    String(item.id) === id
            )
            : null;

    if (
        !actividad
    ) {
        return false;
    }

    const maxRepasos =
        obtenerMaxRepasos(
            actividad.esquemaRepaso,
            actividad.tipo
        );

    if (
        maxRepasos < 1
    ) {
        return false;
    }

    const completadas =
        contarRepasosRealizados(
            actividadId
        );

    const pendientes =
        estadoRepasos.sesiones.filter(
            sesion =>
                sesion &&
                String(
                    sesion.actividadId
                ) === id &&
                sesion.estado ===
                "pendiente"
        ).length;

    return (
        completadas >= maxRepasos &&
        pendientes === 0
    );

}


/* =========================================================
   FUSIÓN DE SESIONES
   ========================================================= */

function fusionarSesiones(
    existentes,
    nuevas
) {

    const resultado =
        Array.isArray(existentes)
            ? [...existentes]
            : [];


    if (
        !Array.isArray(nuevas)
    ) {

        return resultado;

    }


    nuevas.forEach(
        nueva => {

            if (
                !nueva
            ) {

                return;

            }


            const indiceExistente =
                resultado.findIndex(
                    existente =>
                        String(
                            existente.actividadId
                        ) ===
                        String(
                            nueva.actividadId
                        ) &&

                        Number(
                            existente.numeroRepaso
                        ) ===
                        Number(
                            nueva.numeroRepaso
                        )
                );


            if (
                indiceExistente === -1
            ) {

                resultado.push(
                    nueva
                );

                return;

            }


            const existente =
                resultado[
                    indiceExistente
                ];


            /*
             * Nunca reemplazar el historial completado.
             */
            if (
                existente.estado ===
                "completado"
            ) {

                return;

            }


            /*
             * Si la sesión existente está pendiente,
             * la nueva planificación representa el
             * cronograma vigente y debe sustituirla.
             */
            resultado[
                indiceExistente
            ] = nueva;

        }
    );


    return resultado;

}


/* =========================================================
   ELIMINAR DUPLICADOS
   ========================================================= */

function eliminarSesionesDuplicadas(
    sesiones
) {

    if (
        !Array.isArray(sesiones)
    ) {

        return [];

    }


    const clavesCompletadas =
        new Set();

    const pendientesVistas =
        new Set();


    sesiones.forEach(
        sesion => {

            if (
                sesion &&
                sesion.estado ===
                "completado"
            ) {

                clavesCompletadas.add(
                    [
                        String(
                            sesion.actividadId
                        ),
                        Number(
                            sesion.numeroRepaso
                        )
                    ].join("|")
                );

            }

        }
    );


    return sesiones.filter(
        sesion => {

            if (
                !sesion
            ) {

                return false;

            }


            /*
             * El historial completado se conserva
             * íntegramente, incluidos sus duplicados.
             */
            if (
                sesion.estado ===
                "completado"
            ) {

                return true;

            }


            const clave =
                [
                    String(
                        sesion.actividadId
                    ),
                    Number(
                        sesion.numeroRepaso
                    )
                ].join("|");


            /*
             * Una sesión pendiente no puede coexistir
             * con una completada del mismo repaso.
             */
            if (
                clavesCompletadas.has(
                    clave
                )
            ) {

                return false;

            }


            if (
                pendientesVistas.has(
                    clave
                )
            ) {

                return false;

            }


            pendientesVistas.add(
                clave
            );

            return true;

        }
    );

}


/* =========================================================
   SINCRONIZAR SESIONES PENDIENTES
   ========================================================= */

/**
 * Sincroniza las sesiones pendientes con la consulta actual.
 *
 * - Actividad activa confirmada: la sesión permanece.
 * - Actividad vencida confirmada: se eliminan solo sus
 *   sesiones pendientes futuras.
 * - Actividad no confirmada o ausente: sus sesiones
 *   pendientes futuras se extraen temporalmente para que
 *   no ocupen disponibilidad. Las sesiones pasadas y las
 *   completadas se conservan.
 *
 * Devuelve las sesiones extraídas temporalmente.
 */
function sincronizarSesionesPendientes(
    entregas,
    actividades
) {

    const sesionesNoConfirmadas =
        [];


    if (
        !Array.isArray(
            estadoRepasos.sesiones
        )
    ) {

        estadoRepasos.sesiones =
            [];

        return sesionesNoConfirmadas;

    }


    const normalizarId =
        id =>
            formatearUuid(
                String(
                    id ?? ""
                )
            );


    const idsActivas =
        new Set();


    if (
        Array.isArray(
            actividades
        )
    ) {

        actividades.forEach(
            actividad => {

                if (
                    !actividad
                ) {
                    return;
                }


                idsActivas.add(
                    normalizarId(
                        obtenerIdActividad(
                            actividad
                        )
                    )
                );

            }
        );

    }


    const idsVencidas =
        new Set();


    if (
        Array.isArray(
            entregas
        )
    ) {

        entregas.forEach(
            entrega => {

                if (
                    !entrega ||
                    typeof entrega !==
                    "object"
                ) {
                    return;
                }


                const valorFechaEntrega =
                    obtenerFechaEntrega(
                        entrega
                    );


                if (
                    !interpretarFechaEntrega(
                        valorFechaEntrega
                    ) ||
                    !estaVencida(
                        valorFechaEntrega
                    )
                ) {
                    return;
                }


                idsVencidas.add(
                    normalizarId(
                        obtenerIdActividad(
                            entrega
                        )
                    )
                );

            }
        );

    }


    const ahoraMs =
        Date.now();


    estadoRepasos.sesiones =
        estadoRepasos.sesiones.filter(
            sesion => {

                if (
                    !sesion
                ) {
                    return false;
                }


                /*
                 * El historial completado se conserva
                 * siempre.
                 */
                if (
                    sesion.estado ===
                    "completado"
                ) {
                    return true;
                }


                /*
                 * Solo se sincronizan sesiones pendientes.
                 * Otros estados conservan el comportamiento
                 * existente.
                 */
                if (
                    sesion.estado !==
                    "pendiente"
                ) {
                    return true;
                }


                const actividadId =
                    normalizarId(
                        sesion.actividadId
                    );


                const intervalo =
                    obtenerIntervaloSesionGlobal(
                        sesion
                    );


                const esFutura =
                    Boolean(
                        intervalo &&
                        intervalo.fin >
                        ahoraMs
                    );


                /*
                 * Las sesiones pasadas no ocupan
                 * disponibilidad y deben conservarse.
                 */
                if (
                    !esFutura
                ) {
                    return true;
                }


                /*
                 * Una actividad vencida confirmada ya
                 * no puede recibir repasos futuros.
                 */
                if (
                    idsVencidas.has(
                        actividadId
                    )
                ) {
                    return false;
                }


                /*
                 * La ausencia no demuestra archivado.
                 * Se extrae la sesión para que el
                 * planificador no la use, pero se
                 * devuelve para restaurarla antes de
                 * construir el resultado definitivo.
                 */
                if (
                    !idsActivas.has(
                        actividadId
                    )
                ) {

                    sesionesNoConfirmadas.push(
                        sesion
                    );

                    return false;

                }


                return true;

            }
        );


    return sesionesNoConfirmadas;

}


/* =========================================================
   LIMPIAR SESIONES INVÁLIDAS
   ========================================================= */

function limpiarSesionesInvalidas(
    actividades,
    bloquesDisponibles
) {

    if (
        !Array.isArray(actividades)
    ) {
        return;
    }


    const mapa =
        new Map(
            actividades.map(
                actividad =>
                    [
                        String(
                            actividad.id
                        ),
                        actividad
                    ]
            )
        );


    const ahora =
        new Date();


    estadoRepasos.sesiones =
        estadoRepasos.sesiones.filter(
            sesion => {

                if (
                    !sesion
                ) {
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


                const actividad =
                    mapa.get(
                        String(
                            sesion.actividadId
                        )
                    );


                /*
                 * La ausencia de una actividad en
                 * una respuesta externa no demuestra
                 * que haya sido eliminada.
                 *
                 * Las sesiones pendientes solamente
                 * se eliminan mediante una acción
                 * explícita de archivado.
                 */
                if (
                    !actividad
                ) {
                    return true;
                }


                /*
                 * Eliminar sesiones pendientes cuyo número
                 * de repaso supere el máximo permitido por
                 * el esquema de la actividad.
                 *
                 * Las sesiones completadas ya fueron conservadas
                 * por la comprobación anterior.
                 */
                const maxRepasosActividad =
                    obtenerMaxRepasos(
                    actividad.esquemaRepaso,
                    actividad.tipo
                );


                if (
                    Number(sesion.numeroRepaso) >
                    maxRepasosActividad
                ) {
                    return false;
                }


                if (
                    sesion.estado ===
                    "pendiente"
                ) {
                    return true;
                }


                const fechaSesion =
                    convertirAFecha(
                        sesion.fechaProgramada
                    );

                const fechaFinSesion =
                    convertirAFecha(
                        sesion.fechaFin
                    );


                if (
                    !fechaSesion ||
                    !fechaFinSesion
                ) {
                    return false;
                }


                if (
                    fechaSesion <=
                    ahora
                ) {
                    return false;
                }


                if (
                    fechaSesion >=
                    actividad.fechaEntregaObjeto ||
                    fechaFinSesion >=
                    actividad.fechaEntregaObjeto
                ) {
                    return false;
                }


                return true;
            }
        );

}


/* =========================================================
   FILTRAR BLOQUES OCUPADOS
   ========================================================= */

function filtrarBloquesNoOcupados(
    bloques,
    sesiones
) {

    if (
        !Array.isArray(bloques)
    ) {

        return [];

    }


    return bloques.filter(
        bloque =>
            !bloqueEstaOcupado(
                bloque,
                sesiones
            )
    );

}


/* =========================================================
   COMPROBAR SOLAPAMIENTO
   ========================================================= */

function bloqueEstaOcupado(
    bloque,
    sesiones
) {

    if (
        !bloque ||
        !Array.isArray(sesiones)
    ) {
        return false;
    }


    const inicioBloque =
        convertirAFecha(
            bloque.fechaInicio ??
            bloque.inicio
        );


    const finBloque =
        convertirAFecha(
            bloque.fechaFin ??
            bloque.fin
        );


    if (
        !inicioBloque ||
        !finBloque
    ) {
        return false;
    }


    const tolerancia =
        Number(
            CONFIG_REPASOS
                .toleranciaSolapamientoMs
        ) || 0;


        return sesiones.some(
        sesion => {
            if (!sesion) {
                return false;
            }
             if (
                sesion.archivada === true
            ) {
                return false;
            }
            const inicioSesion =
                convertirAFecha(
                    sesion.fechaProgramada
                );


            const finSesion =
                convertirAFecha(
                    sesion.fechaFin
                );


            if (
                !inicioSesion ||
                !finSesion
            ) {
                return false;
            }


            return (
                inicioBloque <
                (
                    finSesion.getTime() +
                    tolerancia
                )
                &&
                finBloque >
                (
                    inicioSesion.getTime() -
                    tolerancia
                )
            );

        }
    );

}


/* =========================================================
   UTILIDADES DE FECHA
   ========================================================= */

function convertirAFecha(
    valor
) {

    if (
        valor instanceof Date
    ) {

        if (
            Number.isNaN(
                valor.getTime()
            )
        ) {

            return null;

        }


        return new Date(
            valor.getTime()
        );

    }


    if (
        valor === null ||
        valor === undefined ||
        valor === ""
    ) {

        return null;

    }


    const fecha =
        new Date(
            valor
        );


    if (
        Number.isNaN(
            fecha.getTime()
        )
    ) {

        return null;

    }


    return fecha;

}


function calcularDiasRestantes(
    fecha
) {

    const fechaObjetivo =
        interpretarFechaEntrega(
            fecha
        );


    if (
        !fechaObjetivo
    ) {

        return null;

    }


    const ahora =
        new Date();


    /*
     * Días restantes de calendario local.
     *
     * Se resta 1 a la diferencia bruta para alinear
     * la convención con Notion: "quedan X días" excluye
     * el día actual. Una entrega mañana muestra 0.
     * Piso en 0 para evitar negativos cuando la entrega
     * es hoy o ya pasó (estaVencida la detecta aparte).
     */
    const diff =
        diferenciaDiasCalendario(
            ahora,
            fechaObjetivo
        );


    return diff === null
        ? null
        : Math.max(0, diff - 1);

}


function sumarDias(
    fecha,
    dias
) {

    const resultado =
        convertirAFecha(
            fecha
        );


    if (
        !resultado
    ) {

        return null;

    }


    resultado.setDate(
        resultado.getDate() +
        Number(dias || 0)
    );


    return resultado;

}


/* =========================================================
   GENERAR ID
   ========================================================= */

function generarId() {

    if (
        typeof crypto !== "undefined" &&
        typeof crypto.randomUUID ===
        "function"
    ) {

        return crypto.randomUUID();

    }


    return (
        Date.now().toString(36) +
        "-" +
        Math.random()
            .toString(36)
            .substring(2, 11)
    );

}


/* =========================================================
   HASH SIMPLE PARA IDS DE EMERGENCIA
   ========================================================= */

function hashSimple(
    texto
) {

    const valor =
        String(
            texto || ""
        );


    let hash = 0;


    for (
        let i = 0;
        i < valor.length;
        i++
    ) {

        hash =
            (
                (
                    hash << 5
                ) -
                hash
            ) +
            valor.charCodeAt(i);


        hash |= 0;

    }


    return Math.abs(
        hash
    ).toString(
        36
    );

}


/* =========================================================
   RENDERIZADO
========================================================= */

function registrarErrorPlanificacion(
    tipo,
    mensaje,
    detalle = ""
) {

    estadoRepasos.errorUltimaPlanificacion =
        {
            tipo,
            mensaje,
            detalle:
                String(
                    detalle || ""
                ),
            fecha:
                new Date()
                    .toISOString()
        };

}


function limpiarErrorPlanificacion() {

    estadoRepasos.errorUltimaPlanificacion =
        null;

}


function renderizarCronogramaTrasErrorPlanificacion() {

    try {

        renderizarCronogramaRepasos();
        renderizarHistorialArchivado();

    }
    catch (error) {

        console.error(
            "❌ No se pudo actualizar el cronograma tras un error de planificación:",
            error
        );

    }

}


function construirIndicesPlanificacionRepasos(
    planificacion
) {

    const indices =
        {
            hayPlanificacion:
                Boolean(
                    planificacion &&
                    typeof planificacion ===
                        "object"
                ),
            sesionesAsignadas:
                new Set(),
            necesidadesPorSesion:
                new Map(),
            necesidadesPorClave:
                new Map()
        };


    if (!indices.hayPlanificacion) {
        return indices;
    }


    if (
        Array.isArray(
            planificacion.sesionesAsignadas
        )
    ) {

        planificacion.sesionesAsignadas
            .forEach(
                asignada => {

                    if (
                        !asignada ||
                        asignada.sesionId ===
                            null ||
                        asignada.sesionId ===
                            undefined
                    ) {
                        return;
                    }


                    indices.sesionesAsignadas.add(
                        String(
                            asignada.sesionId
                        )
                    );

                }
            );

    }


    if (
        Array.isArray(
            planificacion.necesidadesNoAsignadas
        )
    ) {

        planificacion.necesidadesNoAsignadas
            .forEach(
                necesidad => {

                    if (
                        !necesidad
                    ) {
                        return;
                    }


                    if (
                        necesidad.sesionId !==
                            null &&
                        necesidad.sesionId !==
                            undefined
                    ) {

                        indices
                            .necesidadesPorSesion
                            .set(
                                String(
                                    necesidad.sesionId
                                ),
                                necesidad
                            );

                    }


                    const clave =
                        [
                            String(
                                necesidad.actividadId
                            ),
                            Number(
                                necesidad.numeroRepaso
                            )
                        ]
                            .join(
                                "|"
                            );


                    indices
                        .necesidadesPorClave
                        .set(
                            clave,
                            necesidad
                        );

                }
            );

    }


    return indices;

}


function obtenerNombreMotivoNoAsignacion(
    motivo
) {

    const nombres =
        {
            sin_disponibilidad:
                "Sin disponibilidad",

            sin_bloque_antes_de_entrega:
                "Sin bloque antes de entrega",

            conflicto_capacidad:
                "Conflicto de capacidad",

            predecesor_pendiente:
                "Repaso anterior pendiente",

            fuera_de_horizonte:
                "Fuera de horizonte"
        };


    return (
        nombres[motivo] ||
        "Sin asignación"
    );

}


function obtenerNecesidadDeSesionRepaso(
    sesion,
    indices
) {

    if (
        !sesion ||
        !indices
    ) {
        return null;
    }


    const porSesion =
        indices
            .necesidadesPorSesion
            .get(
                String(
                    sesion.id
                )
            );


    if (porSesion) {
        return porSesion;
    }


    const clave =
        [
            String(
                sesion.actividadId
            ),
            Number(
                sesion.numeroRepaso
            )
        ]
            .join(
                "|"
            );


    return (
        indices
            .necesidadesPorClave
            .get(
                clave
            ) || null
    );

}


function crearEstadoVisualRepaso(
    sesion,
    indices
) {

    if (
        sesion.estado ===
        "completado"
    ) {

        return {
            tipo:
                "completado",
            texto:
                "✅ Completado",
            clase:
                "",
            detalle:
                ""
        };

    }


    if (
        !indices ||
        !indices.hayPlanificacion
    ) {

        return {
            tipo:
                "no-disponible",
            texto:
                "❔ Estado no disponible",
            clase:
                "status-badge semaforo-amarillo",
            detalle:
                "No hay una planificación válida en memoria."
        };

    }


    if (
        indices
            .sesionesAsignadas
            .has(
                String(
                    sesion.id
                )
            )
    ) {

        const fecha =
            convertirAFecha(
                sesion.fechaProgramada
            );


        if (
            fecha &&
            fecha < new Date()
        ) {

            return {
                tipo:
                    "perdido",
                texto:
                    "⚠️ Perdido",
                clase:
                    "status-badge semaforo-rojo",
                detalle:
                    "La sesión está asignada, pero su fecha ya pasó."
            };

        }


        return {
            tipo:
                "programado",
            texto:
                "⏳ Programado",
            clase:
                "status-badge semaforo-amarillo",
            detalle:
                ""
        };

    }


    const necesidad =
        obtenerNecesidadDeSesionRepaso(
            sesion,
            indices
        );


    if (necesidad) {

        const nombreMotivo =
            obtenerNombreMotivoNoAsignacion(
                necesidad.motivo
            );


        return {
            tipo:
                "sin-disponibilidad",
            texto:
                `⚠️ ${nombreMotivo}`,
            clase:
                nombreMotivo ===
                    "Sin disponibilidad"
                    ? "status-badge semaforo-rojo"
                    : "status-badge semaforo-amarillo",
            detalle:
                necesidad.detalle ||
                obtenerDetalleNoAsignacion(
                    necesidad.motivo
                )
        };

    }


    return {
        tipo:
            "no-disponible",
        texto:
            "❔ Estado no disponible",
        clase:
            "status-badge semaforo-amarillo",
        detalle:
            "No hay información de asignación para esta sesión."
    };

}


function renderizarResumenPlanificacion(
    planificacion,
    indices
) {

    const contenedor =
        document.getElementById(
            "resumen-cronograma-repasos"
        );


    if (!contenedor) {
        return;
    }


    contenedor.innerHTML =
        "";


    const error =
        estadoRepasos
            .errorUltimaPlanificacion;


    if (error) {

        const mensajeError =
            document.createElement(
                "p"
            );


        mensajeError.className =
            "resumen-planificacion-error";


        mensajeError.textContent =
            error.mensaje;


        contenedor.appendChild(
            mensajeError
        );


        if (
            error.detalle
        ) {

            const detalleError =
                document.createElement(
                    "small"
                );


            detalleError.className =
                "resumen-planificacion-detalle";


            detalleError.textContent =
                error.detalle;


            contenedor.appendChild(
                detalleError
            );

        }

    }


    if (
        !indices.hayPlanificacion
    ) {

        const mensajeSinPlan =
            document.createElement(
                "p"
            );


        mensajeSinPlan.className =
            "resumen-planificacion-aviso";


        mensajeSinPlan.textContent =
            "El estado de planificación no está disponible. Las sesiones deben verificarse mediante una nueva planificación.";


        contenedor.appendChild(
            mensajeSinPlan
        );

        return;

    }


    const asignadas =
        Array.isArray(
            planificacion.sesionesAsignadas
        )
            ? planificacion
                .sesionesAsignadas
                .length
            : 0;


    const noAsignadas =
        Array.isArray(
            planificacion.necesidadesNoAsignadas
        )
            ? planificacion
                .necesidadesNoAsignadas
                .length
            : 0;


    const total =
        asignadas +
        noAsignadas;


    const cifras =
        document.createElement(
            "p"
        );


    cifras.className =
        "resumen-planificacion-cifras";


    cifras.textContent =
        `Necesidades identificadas: ${total} · Sesiones asignadas: ${asignadas} · Necesidades no asignadas: ${noAsignadas}`;


    contenedor.appendChild(
        cifras
    );


    const fechaPlanificacion =
        convertirAFecha(
            planificacion.generadoEn
        );


    if (fechaPlanificacion) {

        const fechaTexto =
            document.createElement(
                "p"
            );


        fechaTexto.className =
            "resumen-planificacion-fecha";


        fechaTexto.textContent =
            `${error ? "Planificación conservada" : "Última planificación"}: ${fechaPlanificacion.toLocaleString(
                "es-CO",
                {
                    dateStyle:
                        "medium",
                    timeStyle:
                        "short"
                }
            )}`;


        contenedor.appendChild(
            fechaTexto
        );

    }


    if (
        !Array.isArray(
            planificacion.necesidadesNoAsignadas
        ) ||
        planificacion.necesidadesNoAsignadas
            .length === 0
    ) {
        return;
    }


    const titulo =
        document.createElement(
            "p"
        );


    titulo.className =
        "resumen-planificacion-subtitulo";


    titulo.textContent =
        "Necesidades no cubiertas:";


    contenedor.appendChild(
        titulo
    );


    planificacion.necesidadesNoAsignadas
        .forEach(
            necesidad => {

                if (!necesidad) {
                    return;
                }


                const item =
                    document.createElement(
                        "p"
                    );


                item.className =
                    "resumen-planificacion-necesidad";


                const nombreActividad =
                necesidad.materia
                    ? `${necesidad.actividad || "Actividad"} (${necesidad.materia})`
                    : necesidad.actividad ||
                      "Actividad";



                const sinSesion =
                    necesidad.sesionId ===
                        null ||
                    necesidad.sesionId ===
                        undefined;


                const situacion =
                    sinSesion
                        ? "sin sesión creada"
                        : "sesión conservada sin asignación";


                item.textContent =
                    `${nombreActividad} · Repaso ${necesidad.numeroRepaso}: ${obtenerNombreMotivoNoAsignacion(
                        necesidad.motivo
                    )} — ${necesidad.detalle || obtenerDetalleNoAsignacion(
                        necesidad.motivo
                    )} (${situacion})`;


                contenedor.appendChild(
                    item
                );

            }
        );

}


function renderizarCronogramaRepasos() {

    const tbody =
        document.getElementById(
            "tabla-cronograma-body"
        );


    if (
        !tbody
    ) {

        return;

    }


    tbody.innerHTML = "";


    const planificacion =
        estadoRepasos
            .ultimaPlanificacion;


    const indices =
        construirIndicesPlanificacionRepasos(
            planificacion
        );


    renderizarResumenPlanificacion(
        planificacion,
        indices
    );


    const sesiones =
        estadoRepasos.sesiones
            .filter(
                sesion =>
                    !sesion ||
                    sesion.archivada !== true
            )
            .sort(
                (
                    a,
                    b
                ) => {

                    const fechaA =
                        convertirAFecha(
                            a.fechaProgramada
                        );


                    const fechaB =
                        convertirAFecha(
                            b.fechaProgramada
                        );


                    if (
                        !fechaA &&
                        !fechaB
                    ) {

                        return 0;

                    }


                    if (
                        !fechaA
                    ) {

                        return 1;

                    }


                    if (
                        !fechaB
                    ) {

                        return -1;

                    }


                    return (
                        fechaA -
                        fechaB
                    );

                }
            );


    if (
        sesiones.length === 0
    ) {

        const tr =
            document.createElement(
                "tr"
            );


        const td =
            document.createElement(
                "td"
            );


        td.className =
            "empty-message";


        td.colSpan =
            5;


        td.textContent =
            "No hay sesiones de repaso programadas.";


        tr.appendChild(
            td
        );


        tbody.appendChild(
            tr
        );


        return;

    }


    sesiones.forEach(
        sesion => {

            tbody.appendChild(
                crearFilaRepaso(
                    sesion,
                    indices
                )
            );

        }
    );

}


/* =========================================================
   FILA DE REPASO
   ========================================================= */

function crearFilaRepaso(
    sesion,
    indices
) {

    const tr =
        document.createElement(
            "tr"
        );


    const fecha =
        convertirAFecha(
            sesion.fechaProgramada
        );


    const fechaTexto =
        fecha
            ? fecha.toLocaleString(
                "es-CO",
                {
                    dateStyle:
                        "medium",
                    timeStyle:
                        "short"
                }
            )
            : "Sin fecha";


    const estadoVisual =
        crearEstadoVisualRepaso(
            sesion,
            indices
        );


    tr.dataset.estado =
        estadoVisual.tipo;


    const tdEstado =
        document.createElement(
            "td"
        );


    if (
        estadoVisual.tipo ===
        "completado"
    ) {

        tdEstado.textContent =
            estadoVisual.texto;

    }
    else {

        const estado =
            document.createElement(
                "span"
            );


        estado.className =
            estadoVisual.clase;


        estado.textContent =
            estadoVisual.texto;


        tdEstado.appendChild(
            estado
        );


        if (
            estadoVisual.detalle
        ) {

            const detalle =
                document.createElement(
                    "small"
                );


            detalle.className =
                "detalle-estado-planificacion";


            detalle.textContent =
                estadoVisual.detalle;


            tdEstado.appendChild(
                detalle
            );

        }

    }


    const tdActividad =
        document.createElement(
            "td"
        );


    const strong =
        document.createElement(
            "strong"
        );


        strong.textContent =
        `Repaso ${sesion.numeroRepaso}\u00a0\u2014\u00a0${sesion.actividad || "Actividad"}`;

    const br =
        document.createElement(
            "br"
        );

    const small =
        document.createElement(
            "small"
        );

    small.textContent =
        sesion.materia ||
        "";



    tdActividad.appendChild(
        strong
    );


    tdActividad.appendChild(
        br
    );


    tdActividad.appendChild(
        small
    );


    const tdFecha =
        document.createElement(
            "td"
        );


    tdFecha.textContent =
        fechaTexto;


    const tdBloque =
        document.createElement(
            "td"
        );


    tdBloque.innerHTML =
        formatearBloque(
            sesion
        );


    const tdAccion =
        document.createElement(
            "td"
        );


    if (
        sesion.estado ===
        "completado"
    ) {

        tdAccion.textContent =
            "—";

    }
    else {

        const boton =
            document.createElement(
                "button"
            );


        boton.type =
            "button";


        boton.className =
            "btn-action";


        boton.textContent =
            "✅";


        boton.setAttribute(
            "aria-label",
            "Marcar repaso como completado"
        );


        boton.addEventListener(
            "click",
            () => {

                marcarRepasoCompletado(
                    sesion.id
                )
                    .catch(
                        error => {

                            console.error(
                                "❌ Error inesperado al completar el repaso:",
                                error
                            );


                            mostrarMensaje(
                                "Ocurrió un error inesperado al completar el repaso."
                            );

                        }
                    );

            }
        );


        tdAccion.appendChild(
            boton
        );

    }


    tr.appendChild(
        tdEstado
    );


    tr.appendChild(
        tdActividad
    );


    tr.appendChild(
        tdFecha
    );


    tr.appendChild(
        tdBloque
    );


    tr.appendChild(
        tdAccion
    );


    return tr;

}


/* =========================================================
   FORMATEAR BLOQUE
   ========================================================= */

function formatearBloque(
    sesion
) {

    const inicio =
        convertirAFecha(
            sesion.fechaProgramada
        );


    const fin =
        convertirAFecha(
            sesion.fechaFin
        );


    if (
        !inicio ||
        !fin
    ) {

        return "Sin bloque";

    }


    const horaInicio =
        inicio.toLocaleTimeString(
            "es-CO",
            {
                hour: "2-digit",
                minute: "2-digit"
            }
        );


    const horaFin =
        fin.toLocaleTimeString(
            "es-CO",
            {
                hour: "2-digit",
                minute: "2-digit"
            }
        );


    return (
        horaInicio +
        " - " +
        horaFin
    );

}


/* =========================================================
   COMPLETAR REPASO
   ========================================================= */

async function marcarRepasoCompletado(
    id
) {

    const sesion =
        estadoRepasos.sesiones.find(
            item =>
                String(item.id) ===
                String(id)
        );


    if (
        !sesion
    ) {

        console.warn(
            "⚠️ No se encontró la sesión:",
            id
        );

        return;

    }


    if (
        sesion.estado ===
        "completado"
    ) {

        return;

    }


    const estadoAnterior =
        sesion.estado;

    const completadoEnAnterior =
        sesion.completadoEn;

    const teniaCompletadoEn =
        Object.prototype.hasOwnProperty.call(
            sesion,
            "completadoEn"
        );


        sesion.estado =
        "completado";

    sesion.completadoEn =
        new Date()
            .toISOString();

    const teniaArchivada =
        Object.prototype.hasOwnProperty.call(
            sesion,
            "archivada"
        );

    const archivadaAnterior =
        sesion.archivada;

    sesion.archivada =
        true;

    const guardado =
        guardarSesionesRepaso();



    if (
        !guardado
    ) {

                sesion.estado =
            estadoAnterior;

        if (
            teniaCompletadoEn
        ) {

            sesion.completadoEn =
                completadoEnAnterior;

        }
        else {

            delete sesion.completadoEn;

        }

        if (
            teniaArchivada
        ) {

            sesion.archivada =
                archivadaAnterior;

        }
        else {

            delete sesion.archivada;

        }

        try {

            renderizarCronogramaRepasos();
            renderizarHistorialArchivado();

        }
        catch (error) {

            console.error(
                "❌ No se pudo actualizar la interfaz tras restaurar el repaso:",
                error
            );

        }


        mostrarMensaje(
            "No se pudo guardar el repaso completado. El estado anterior se mantuvo para evitar perder la información."
        );

        return;

    }


    let errorRender =
        null;

    let errorGeneracion =
        null;


    try {

        renderizarCronogramaRepasos();
        renderizarHistorialArchivado();

    }
    catch (error) {

        errorRender =
            error;

        console.error(
            "❌ No se pudo actualizar la interfaz tras completar el repaso:",
            error
        );

    }


    /*
     * Al completar una sesión, regeneramos
     * para calcular posibles sesiones futuras.
     * La cola existente evita regeneraciones
     * concurrentes y conserva los rechazos.
     */

    try {

        await regenerarRepasosSeguro(
            estadoRepasos.actividades
        );

    }
    catch (error) {

        errorGeneracion =
            error;

    }


    if (
        errorGeneracion
    ) {

        console.error(
            "❌ No se pudo regenerar el cronograma tras completar el repaso:",
            errorGeneracion
        );

    }


    if (
        errorRender ||
        errorGeneracion
    ) {

        let mensaje =
            "El repaso se guardó, pero ";


        if (
            errorRender &&
            errorGeneracion
        ) {

            mensaje +=
                "no se pudo actualizar la interfaz ni el cronograma de repasos.";

        }
        else if (
            errorRender
        ) {

            mensaje +=
                "no se pudo actualizar la interfaz.";

        }
        else {

            mensaje +=
                "no se pudo actualizar el cronograma de repasos.";

        }


        mostrarMensaje(mensaje);
    }

     if (
        !errorGeneracion &&
        esUltimoRepasoDeActividad(
            sesion.actividadId
        ) &&
        typeof completarYEliminar ===
        "function"
    ) {

        try {

            await completarYEliminar(
                sesion.actividadId,
                sesion.actividad ||
                "la actividad"
            );

        }
        catch (error) {

            console.error(
                "❌ Error al cerrar la actividad tras completar su último repaso:",
                error
            );

        }

    }

}

/* =========================================================
   FUNCIÓN PÚBLICA PARA REGENERAR
   ========================================================= */

let regeneracionRepasosDebounceTimer =
    null;

let regeneracionRepasosDebounceId =
    0;

let regeneracionRepasosPromesas =
    [];


function recalcularCronogramaRepasos() {

    if (
        regeneracionRepasosDebounceTimer
    ) {

        clearTimeout(
            regeneracionRepasosDebounceTimer
        );

    }


    const promesa =
        new Promise(
            (resolve, reject) => {

                regeneracionRepasosPromesas.push({
                    resolve,
                    reject
                });

            }
        );


    /*
     * Los llamadores actuales ignoran esta promesa.
     * Este manejador evita unhandledRejection sin
     * ocultar el error, que se registra en el callback.
     */
    promesa.catch(
        () => {}
    );


    const id =
        ++regeneracionRepasosDebounceId;

    const lote =
        regeneracionRepasosPromesas;


    regeneracionRepasosDebounceTimer =
        setTimeout(
            async () => {

                /*
                 * Un temporizador reemplazado puede
                 * ejecutarse igualmente. Solo el último
                 * debe procesar el lote.
                 */
                if (
                    id !==
                    regeneracionRepasosDebounceId
                ) {

                    return;

                }


                regeneracionRepasosDebounceTimer =
                    null;


                /*
                 * Separar el lote actual para que las
                 * llamadas que lleguen durante la
                 * regeneración creen su propio lote y
                 * su propio temporizador.
                 */
                if (
                    regeneracionRepasosPromesas ===
                    lote
                ) {

                    regeneracionRepasosPromesas =
                        [];

                }


                try {

                    while (
                        regeneracionRepasosEnCurso
                    ) {

                        await new Promise(
                            resolve =>
                                setTimeout(
                                    resolve,
                                    10
                                )
                        );

                    }


                    /*
                     * Si la regeneración que estaba en curso
                     * ya registró una solicitud pendiente,
                     * esa solicitud será procesada por
                     * regenerarRepasosSeguro().
                     *
                     * No iniciar otra regeneración desde
                     * el debounce para evitar duplicarla.
                     */
                    const entregasLocales =
                        Array.isArray(
                            estadoRepasos.actividades
                        ) &&
                        estadoRepasos.ultimaGeneracion !== null
                            ? estadoRepasos.actividades
                            : undefined;


                    if (
                        Array.isArray(
                            entregasLocales
                        )
                    ) {

                        await regenerarRepasosSeguro(
                            entregasLocales
                        );

                    }
                    else {

                        /*
                         * Sin datos locales no se debe iniciar
                         * una consulta implícita: null comunica
                         * el fallo de forma explícita.
                         */
                        await regenerarRepasosSeguro(
                            null
                        );

                    }


                    lote.forEach(
                        solicitud =>
                            solicitud.resolve()
                    );

                }
                catch (error) {

                    /*
                     * Error de la regeneración que atiende
                     * este lote. Se registra y se propaga
                     * únicamente a las promesas del lote.
                     */
                    console.error(
                        "❌ Error recalculando cronograma de repasos:",
                        error
                    );


                    lote.forEach(
                        solicitud =>
                            solicitud.reject(
                                error
                            )
                    );

                }

            },
            100
        );


    return promesa;

}

/* =========================================================
   EXPORTACIÓN GLOBAL
   ========================================================= */

if (
    typeof window !== "undefined"
) {

    window.inicializarRepasos =
        inicializarRepasos;

    window.generarCronogramaRepasos =
        generarCronogramaRepasos;

    window.recalcularCronogramaRepasos =
        recalcularCronogramaRepasos;

    window.marcarRepasoCompletado =
        marcarRepasoCompletado;

}

function diagnosticarMotorRepasos() {

    const ahora =
        new Date();


    const actividades =
        estadoRepasos.actividades || [];


    const bloques =
        estadoRepasos.bloquesDisponibles || [];


    const sesiones =
        estadoRepasos.sesiones || [];


    console.group(
        "🧠 Diagnóstico del motor de repasos"
    );


    console.log(
        "Ahora:",
        ahora
    );


    console.log(
        "Actividades:",
        actividades.length
    );


    console.log(
        "Bloques disponibles:",
        bloques.length
    );


    console.log(
        "Sesiones almacenadas:",
        sesiones.length
    );


    console.log(
        "Sesiones pendientes:",
        sesiones.filter(
            sesion =>
                sesion.estado ===
                "pendiente"
        ).length
    );


    console.log(
        "Sesiones completadas:",
        sesiones.filter(
            sesion =>
                sesion.estado ===
                "completado"
        ).length
    );


    bloques.forEach(
        (bloque, indice) => {

            console.log(
                `${indice + 1}.`,
                bloque.origen,
                bloque.tipo,
                bloque.fechaInicio,
                "→",
                bloque.fechaFin
            );

        }
    );


    console.groupEnd();


    return {

        ahora,

        actividades,

        bloques,

        sesiones

    };

}


if (
    typeof window !==
    "undefined"
) {

    window.diagnosticarMotorRepasos =
        diagnosticarMotorRepasos;

}

/* =========================================================
REGENERACIÓN CONTROLADA
========================================================= */

/* =========================================================
REGENERACIÓN CONTROLADA
========================================================= */

let regeneracionRepasosEnCurso =
    false;

let regeneracionRepasosPendiente =
    false;

let regeneracionRepasosEntregasPendientes =
    undefined;

let regeneracionRepasosPromesasPendientes =
    [];


async function regenerarRepasosSeguro(
    entregasDisponibles = undefined
) {

    if (
        regeneracionRepasosEnCurso
    ) {

        regeneracionRepasosPendiente =
            true;

        regeneracionRepasosEntregasPendientes =
            entregasDisponibles;


        return new Promise(
            (resolve, reject) => {

                regeneracionRepasosPromesasPendientes
                    .push({
                        resolve,
                        reject
                    });

            }
        );
    }


    regeneracionRepasosEnCurso =
        true;


    let errorOriginal =
        null;

    let huboErrorOriginal =
        false;


    try {

        let entregasActuales =
            entregasDisponibles;

        let esOriginal =
            true;


        do {

            /*
             * Las llamadas que llegaron durante la
             * iteración anterior forman este lote.
             * La última entrega recibida gana.
             */
            const promesasLote =
                esOriginal
                    ? null
                    : regeneracionRepasosPromesasPendientes;


            if (
                !esOriginal
            ) {

                regeneracionRepasosPromesasPendientes =
                    [];

            }


            regeneracionRepasosPendiente =
                false;

            regeneracionRepasosEntregasPendientes =
                undefined;


            let errorIteracion =
                null;

            let huboErrorIteracion =
                false;


            try {

                const resultadoGeneracion =
                    await generarCronogramaRepasos(
                        entregasActuales
                    );


                /*
                 * null representa que la regeneración no
                 * llegó a completarse de forma válida.
                 * No interpretarlo como éxito.
                 */
                if (
                    resultadoGeneracion ===
                    null
                ) {

                    throw new Error(
                        "La regeneración de repasos no pudo completarse."
                    );

                }

            }
            catch (error) {

                errorIteracion =
                    error;

                huboErrorIteracion =
                    true;


                /*
                 * Solo el error de la primera iteración
                 * pertenece a la llamada original.
                 */
                if (
                    esOriginal
                ) {

                    errorOriginal =
                        error;

                    huboErrorOriginal =
                        true;

                }

            }


            /*
             * Cada lote recibe el resultado de la
             * regeneración que efectivamente lo atendió.
             */
            if (
                promesasLote
            ) {

                promesasLote.forEach(
                    promesa => {

                        if (
                            huboErrorIteracion
                        ) {

                            promesa.reject(
                                errorIteracion
                            );

                        }
                        else {

                            promesa.resolve();

                        }

                    }
                );

            }


            /*
             * Si llegó una nueva solicitud mientras
             * esta regeneración estaba ejecutándose,
             * no importa si la anterior tuvo éxito
             * o falló: la solicitud pendiente debe
             * ejecutarse.
             */
            if (
                regeneracionRepasosPendiente
            ) {

                entregasActuales =
                    regeneracionRepasosEntregasPendientes;

            }


            esOriginal =
                false;


        } while (
            regeneracionRepasosPendiente
        );


        /*
         * La llamada original conserva el resultado
         * de su propia iteración:
         *
         * - si la primera regeneración falló, rechaza;
         * - si tuvo éxito, resuelve aunque una
         *   regeneración posterior haya fallado.
         *
         * Las llamadas pendientes se resuelven o
         * rechazan en el lote de la iteración que
         * las atiende.
         */
        if (
            huboErrorOriginal
        ) {

            throw errorOriginal;

        }


    }
    finally {

        regeneracionRepasosEnCurso =
            false;


        /*
         * Si el bucle terminara de forma inesperada,
         * no dejar promesas pendientes sin resolver.
         */
        const promesasSinProcesar =
            regeneracionRepasosPromesasPendientes;


        regeneracionRepasosPromesasPendientes =
            [];


        regeneracionRepasosPendiente =
            false;

        regeneracionRepasosEntregasPendientes =
            undefined;


        if (
            promesasSinProcesar.length > 0
        ) {

            const errorFinal =
                huboErrorOriginal
                    ? errorOriginal
                    : new Error(
                        "Regeneración de repasos interrumpida antes de procesar solicitudes pendientes."
                    );


            promesasSinProcesar.forEach(
                promesa =>
                    promesa.reject(
                        errorFinal
                    )
            );

        }

    }
}


if (
    typeof window !==
    "undefined"
) {

    window.regenerarRepasosSeguro =
        regenerarRepasosSeguro;

}

/* =========================================================
   VACIAR HISTORIAL ARCHIVADO
   ========================================================= */

async function vaciarHistorialArchivado() {

    const esArchivada =
        sesion =>
            Boolean(sesion) &&
            sesion.estado === "completado" &&
            sesion.archivada === true;


    const cantidad =
        estadoRepasos.sesiones.filter(
            esArchivada
        ).length;


    if (
        cantidad === 0
    ) {

        mostrarMensaje(
            "No hay repasos archivados para vaciar."
        );

        return;

    }


    const confirmar =
        await mostrarConfirmacion(
            `¿Eliminar definitivamente ${cantidad} repaso(s) archivado(s)? Esta acción no se puede deshacer y libera su disponibilidad.`
    );

    if (
        !confirmar
    ) {
        return;
    }


    const sesionesAnteriores =
        estadoRepasos.sesiones;


    estadoRepasos.sesiones =
        sesionesAnteriores.filter(
            sesion => !esArchivada(sesion)
        );


    const guardado =
        guardarSesionesRepaso();


    if (
        !guardado
    ) {

        estadoRepasos.sesiones =
            sesionesAnteriores;

        aplicarInvalidacionesPendientes();

        mostrarMensaje(
            "No se pudo vaciar el historial. Los datos se conservaron."
        );

        return;

    }


    try {

        renderizarCronogramaRepasos();
        renderizarHistorialArchivado();

    }
    catch (error) {

        console.error(
            "❌ No se pudo actualizar la interfaz tras vaciar el historial:",
            error
        );

    }


    try {

        await regenerarRepasosSeguro(
            estadoRepasos.actividades
        );

    }
    catch (error) {

        console.error(
            "❌ No se pudo regenerar el cronograma tras vaciar el historial:",
            error
        );

    }

}

/* =========================================================
   RESTAURAR SESIÓN ARCHIVADA
   ========================================================= */

async function restaurarSesionArchivada(
    id
) {

    const sesion =
        estadoRepasos.sesiones.find(
            item =>
                String(item.id) ===
                String(id)
        );

    if (
        !sesion
    ) {

        console.warn(
            "⚠️ No se encontró la sesión a restaurar:",
            id
        );

        return;

    }

    if (
        sesion.estado !==
            "completado" ||
        sesion.archivada !==
            true
    ) {

        return;

    }

    const estadoAnterior =
        sesion.estado;

    const completadoEnAnterior =
        sesion.completadoEn;

    const teniaCompletadoEn =
        Object.prototype.hasOwnProperty.call(
            sesion,
            "completadoEn"
        );

    const archivadaAnterior =
        sesion.archivada;

    const teniaArchivada =
        Object.prototype.hasOwnProperty.call(
            sesion,
            "archivada"
        );

    sesion.estado =
        "pendiente";

    delete sesion.completadoEn;

    delete sesion.archivada;

    const guardado =
        guardarSesionesRepaso();

    if (
        !guardado
    ) {

        sesion.estado =
            estadoAnterior;

        if (
            teniaCompletadoEn
        ) {

            sesion.completadoEn =
                completadoEnAnterior;

        }
        else {

            delete sesion.completadoEn;

        }

        if (
            teniaArchivada
        ) {

            sesion.archivada =
                archivadaAnterior;

        }
        else {

            delete sesion.archivada;

        }

        mostrarMensaje(
            "No se pudo restaurar el repaso. El estado anterior se mantuvo para evitar perder la información."
        );

        return;

    }

    let errorRender =
        null;

    let errorGeneracion =
        null;

    try {

        renderizarCronogramaRepasos();
        renderizarHistorialArchivado();

    }
    catch (error) {

        errorRender =
            error;

        console.error(
            "❌ No se pudo actualizar la interfaz tras restaurar el repaso:",
            error
        );

    }

    try {

        await regenerarRepasosSeguro(
            estadoRepasos.actividades
        );

    }
    catch (error) {

        errorGeneracion =
            error;

        console.error(
            "❌ No se pudo regenerar el cronograma tras restaurar el repaso:",
            error
        );

    }

    if (
        errorRender ||
        errorGeneracion
    ) {

        let mensaje =
            "El repaso se restauró, pero ";

        if (
            errorRender &&
            errorGeneracion
        ) {

            mensaje +=
                "no se pudo actualizar la interfaz ni el cronograma de repasos.";

        }
        else if (
            errorRender
        ) {

            mensaje +=
                "no se pudo actualizar la interfaz.";

        }
        else {

            mensaje +=
                "no se pudo actualizar el cronograma de repasos.";

        }

        mostrarMensaje(mensaje);

    }

}

if (
    typeof window !==
    "undefined"
) {

    window.restaurarSesionArchivada =
        restaurarSesionArchivada;

}

function inicializarVaciarHistorial() {

    const boton =
        document.getElementById(
            "btn-vaciar-historial"
        );


    if (!boton) {
        return;
    }


    boton.addEventListener(
        "click",
        () => {

            vaciarHistorialArchivado()
                .catch(
                    error => {

                        console.error(
                            "❌ Error inesperado al vaciar el historial:",
                            error
                        );

                        mostrarMensaje(
                            "Ocurrió un error inesperado al vaciar el historial."
                        );

                    }
                );

        }
    );

}


function renderizarHistorialArchivado() {

    const tbody =
        document.getElementById(
            "tabla-historial-body"
        );

    if (!tbody) {
        return;
    }

    tbody.innerHTML = "";

    const archivadas =
        estadoRepasos.sesiones
            .filter(
                sesion =>
                    sesion &&
                    sesion.estado === "completado" &&
                    sesion.archivada === true
            )
            .sort(
                (a, b) =>
                    convertirAFecha(
                        b.completadoEn
                    ) -
                    convertirAFecha(
                        a.completadoEn
                    )
            );

    if (
        archivadas.length === 0
    ) {

        const tr =
            document.createElement("tr");

        const td =
            document.createElement("td");

        td.className =
            "empty-message";

        td.colSpan =
            4;

        td.textContent =
            "No hay repasos archivados.";

        tr.appendChild(td);

        tbody.appendChild(tr);

        return;

    }

    archivadas.forEach(
        sesion => {

            const tr =
                document.createElement("tr");

            const tdRepaso =
                document.createElement("td");

            tdRepaso.textContent =
                `Repaso ${sesion.numeroRepaso}\u00a0\u2014\u00a0${sesion.actividad || "Actividad"}`;

            const tdMateria =
                document.createElement("td");

            tdMateria.textContent =
                sesion.materia || "";

            const tdFecha =
                document.createElement("td");

            const fecha =
                convertirAFecha(
                    sesion.completadoEn
                );

            tdFecha.textContent =
                fecha
                    ? fecha.toLocaleString(
                        "es-CO",
                        {
                            dateStyle: "medium",
                            timeStyle: "short"
                        }
                    )
                    : "—";

            const tdAccion =
                document.createElement("td");

            const boton =
                document.createElement("button");

            boton.type =
                "button";

            boton.className =
                "btn-action";

            boton.textContent =
                "↩️ Restaurar";

            boton.setAttribute(
                "aria-label",
                "Restaurar repaso al cronograma"
            );

            boton.addEventListener(
                "click",
                () => {

                    restaurarSesionArchivada(
                        sesion.id
                    )
                        .catch(
                            error => {

                                console.error(
                                    "❌ Error inesperado al restaurar el repaso:",
                                    error
                                );

                                mostrarMensaje(
                                    "Ocurrió un error inesperado al restaurar el repaso."
                                );

                            }
                        );

                }
            );

            tdAccion.appendChild(boton);

            tr.appendChild(tdRepaso);
            tr.appendChild(tdMateria);
            tr.appendChild(tdFecha);
            tr.appendChild(tdAccion);

            tbody.appendChild(tr);

        }
    );

}
