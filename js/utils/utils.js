/* =========================================================
   UTILIDADES GENERALES
========================================================= */


/**
 * Convierte un UUID sin guiones al formato estándar.
 */
function formatearUuid(uuid) {

    if (!uuid) {
        return "";
    }

    const limpio = uuid.replaceAll("-", "");

    if (limpio.length !== 32) {
        return uuid;
    }

    return [
        limpio.slice(0, 8),
        limpio.slice(8, 12),
        limpio.slice(12, 16),
        limpio.slice(16, 20),
        limpio.slice(20)
    ].join("-");
}


function combinarFechaHora(
    fecha,
    hora
) {

    if (
        typeof fecha !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ) {
        return null;
    }


    const horaFinal =
        hora || "00:00";


    if (
        !/^\d{2}:\d{2}$/.test(horaFinal)
    ) {
        return null;
    }


    const [
        horas,
        minutos
    ] =
        horaFinal
            .split(":")
            .map(Number);


    if (
        horas < 0 ||
        horas > 23 ||
        minutos < 0 ||
        minutos > 59
    ) {
        return null;
    }


    /*
     * La fecha de entrega representa la hora local
     * introducida por el usuario.
     *
     * Se conserva explícitamente el offset local
     * para evitar que el navegador/Notion interprete
     * la fecha en UTC y produzca un desfase de día.
     */
    const fechaLocal =
        new Date(
            Number(fecha.substring(0, 4)),
            Number(fecha.substring(5, 7)) - 1,
            Number(fecha.substring(8, 10)),
            horas,
            minutos,
            0,
            0
        );


    if (
        Number.isNaN(
            fechaLocal.getTime()
        )
    ) {
        return null;
    }


    const offsetMinutos =
        -fechaLocal.getTimezoneOffset();


    const signo =
        offsetMinutos >= 0
            ? "+"
            : "-";


    const horasOffset =
        String(
            Math.floor(
                Math.abs(offsetMinutos) / 60
            )
        ).padStart(
            2,
            "0"
        );


    const minutosOffset =
        String(
            Math.abs(offsetMinutos) % 60
        ).padStart(
            2,
            "0"
        );


    return (
        `${fecha}T${horaFinal}:00` +
        `${signo}${horasOffset}:${minutosOffset}`
    );

}

/**
 * Indica si un valor es una fecha calendario sin hora.
 *
 * Formato admitido: YYYY-MM-DD.
 */
function esFechaSoloDia(valor) {

    return (
        typeof valor === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(valor)
    );

}


/**
 * Interpreta una fecha de entrega respetando su semántica:
 *
 * - "YYYY-MM-DD" sin hora: fecha calendario local.
 * - ISO con hora: instante exacto (conserva el offset).
 */
function interpretarFechaEntrega(valor) {

    if (valor instanceof Date) {

        return Number.isNaN(valor.getTime())
            ? null
            : new Date(valor.getTime());

    }


    if (
        valor === null ||
        valor === undefined ||
        valor === ""
    ) {

        return null;

    }


    if (esFechaSoloDia(valor)) {

        const anio = Number(valor.slice(0, 4));
        const mes = Number(valor.slice(5, 7));
        const dia = Number(valor.slice(8, 10));


        const fecha = new Date(
            anio,
            mes - 1,
            dia
        );


        if (
            Number.isNaN(fecha.getTime()) ||
            fecha.getFullYear() !== anio ||
            fecha.getMonth() !== mes - 1 ||
            fecha.getDate() !== dia
        ) {

            return null;

        }


        return fecha;

    }


    const fecha = new Date(valor);


    return Number.isNaN(fecha.getTime())
        ? null
        : fecha;

}


/**
 * Devuelve el final del día calendario local
 * (23:59:59.999) de la fecha indicada.
 */
function obtenerFinDiaLocal(fecha) {

    const base =
        fecha instanceof Date
            ? fecha
            : interpretarFechaEntrega(fecha);


    if (
        !base ||
        Number.isNaN(base.getTime())
    ) {

        return null;

    }


    return new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate(),
        23,
        59,
        59,
        999
    );

}


/**
 * Diferencia en días de calendario local entre dos fechas.
 *
 * Usa los componentes locales convertidos a UTC para que el
 * resultado no dependa de la hora ni de días de 23/25 horas
 * (cambios de horario estacional).
 */
function diferenciaDiasCalendario(desde, hasta) {

    const fechaDesde =
        desde instanceof Date
            ? desde
            : interpretarFechaEntrega(desde);

    const fechaHasta =
        hasta instanceof Date
            ? hasta
            : interpretarFechaEntrega(hasta);


    if (!fechaDesde || !fechaHasta) {
        return null;
    }


    const utcDesde =
        Date.UTC(
            fechaDesde.getFullYear(),
            fechaDesde.getMonth(),
            fechaDesde.getDate()
        );

    const utcHasta =
        Date.UTC(
            fechaHasta.getFullYear(),
            fechaHasta.getMonth(),
            fechaHasta.getDate()
        );


    return Math.round(
        (utcHasta - utcDesde) / 86400000
    );

}


/**
 * Determina si una fecha ya venció.
 *
 * - Fecha sin hora: vence al terminar su día local.
 * - Fecha con hora: vence en su instante exacto.
 */
function estaVencida(fechaEntrega) {

    const fecha =
        interpretarFechaEntrega(
            fechaEntrega
        );


    if (!fecha) {
        return false;
    }


    const limite =
        esFechaSoloDia(fechaEntrega)
            ? obtenerFinDiaLocal(fecha)
            : fecha;


    if (!limite) {
        return false;
    }


    return limite.getTime() < Date.now();
}



/**
 * Escapa texto antes de insertarlo
 * directamente mediante innerHTML.
 */
function escaparHTML(texto) {

    if (texto === null || texto === undefined) {
        return "";
    }

    return String(texto)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}