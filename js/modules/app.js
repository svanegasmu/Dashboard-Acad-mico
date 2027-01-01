/* =========================================================
   ACADEMIC HUB - PUNTO DE ENTRADA DE LA APLICACIÓN
   ========================================================= */

/*
 * Objeto de sesión autenticada, conservado tras pasar el
 * gate OAuth. Disponible para futuras funciones de
 * interfaz (menú de cuenta). null mientras no haya sesión.
 */
let _sesionAutenticada = null;


/* =========================================================
   INICIALIZACIÓN
   ========================================================= */

document.addEventListener("DOMContentLoaded", () => {
    inicializarAplicacion();
});


/**
 * Inicializa todos los componentes principales
 * de Academic Hub.
 */
async function inicializarAplicacion() {
    console.log(
        "🎓 Academic Hub iniciando..."
    );


    /*
     * Gate de autenticación (solo entorno de desarrollo
     * con OAuth).
     *
     * Si no supera el gate, la función retorna y no se
     * inicializa ningún módulo ni se cargan entregas.
     */
    const sesionValida =
        await aplicarGateAutenticacion();


    if (!sesionValida) {
        return;
    }


    try {

        inicializarNavegacion();
        inicializarFormularios();
        inicializarHorario();
        inicializarDisponibilidadUI();
        const repasosCargados =
            inicializarRepasos();
        inicializarSeccionActiva();


        const entregasIniciales =
            await cargarEntregas();


        /*
         * null representa un fallo de carga.
         *
         * No convertirlo en [] ni continuar con
         * la regeneración, para evitar que el motor
         * realice una segunda consulta a Notion.
         */
        if (
            !Array.isArray(
                entregasIniciales
            )
        ) {
            return;
        }


        /*
         * Si el historial de repasos no pudo recuperarse,
         * no iniciar una regeneración que pueda sobrescribir
         * los datos corruptos. El resto de la aplicación
         * continúa disponible.
         */
        if (
            repasosCargados === false
        ) {

            console.error(
                "❌ Regeneración inicial omitida: el historial de repasos no se recuperó."
            );

            return;

        }


        if (
            typeof regenerarRepasosSeguro ===
            "function"
        ) {

            await regenerarRepasosSeguro(
                entregasIniciales
            );

        }


        console.log(
            "✅ Academic Hub iniciado correctamente."
        );

    } catch (error) {

        console.error(
            "❌ Error al inicializar Academic Hub:",
            error
        );

    }
    inicializarFiltrosMetricas();
}


/* =========================================================
   AUTENTICACIÓN (GATE OAUTH)
   ========================================================= */

/**
 * Aplica el gate de autenticación OAuth.
 *
 * Devuelve true cuando la aplicación puede continuar con
 * su inicialización normal, y false cuando debe
 * detenerse (sesión ausente en desarrollo).
 *
 * En producción el OAuth no aplica: CONFIG.auth.baseUrl
 * queda vacío y comprobarSesion podría no existir si
 * auth.js no se cargó, así que el gate se omite y la
 * aplicación se comporta exactamente como hoy.
 */
async function aplicarGateAutenticacion() {

    const oauthActivo =
        typeof CONFIG !== "undefined" &&
        CONFIG.auth &&
        typeof CONFIG.auth.baseUrl === "string" &&
        CONFIG.auth.baseUrl !== "";


    /*
     * Sin OAuth (producción) o sin auth.js cargado, no se
     * bloquea: la aplicación sigue funcionando sin login.
     */
    if (
        !oauthActivo ||
        typeof comprobarSesion !== "function"
    ) {

        ocultarPantallaLogin();

        ocultarBotonLogout();

        return true;

    }


    /*
     * Retorno del callback OAuth: limpiar el query param
     * "auth=ok" para no reprocesarlo en futuras cargas.
     */
    if (
        window.location.search.indexOf(
            "auth=ok"
        ) !== -1
    ) {

        history.replaceState(
            null,
            "",
            window.location.pathname
        );

    }


    const sesion =
        await comprobarSesion();


    if (
        !sesion ||
        !sesion.autenticado
    ) {

        ocultarBotonLogout();

        mostrarPantallaLogin();

        return false;

    }


    /*
     * Conservamos el objeto de sesión para futuras
     * funciones de interfaz (p. ej. un menú de cuenta).
     * No añade peticiones de red ni altera el gate: el
     * objeto ya viene de la comprobación anterior.
     */
        _sesionAutenticada = sesion;

    ocultarPantallaLogin();

    mostrarBotonLogout();

    /*
     * Fase 3: asegurar la estructura de Notion antes de
     * habilitar la app. Idempotente: si ya existe, el
     * backend responde "completo" de inmediato.
     */
    const estructuraLista =
        await asegurarEstructuraNotion();

    if (!estructuraLista) {

        // La pantalla de estado ya informó al usuario;
        // no se habilita la app hasta que la estructura esté lista.
        return false;

    }

    return true;

}

/**
 * Ejecuta /init y gestiona la pantalla "preparando…".
 * Devuelve true solo cuando la estructura está completa.
 */
async function asegurarEstructuraNotion() {

    if (
        typeof inicializarEstructura !== "function"
    ) {

        // Sin la función (p. ej. auth.js no cargó): no bloquear.
        return true;

    }

    mostrarPantallaPreparando();

    const resultado =
        await inicializarEstructura();

    if (
        resultado.estado === "completo"
    ) {

        ocultarPantallaPreparando();
        mostrarEnlaceEspacio(
            resultado.pagina_raiz_url
        );


        return true;

    }

    if (
        resultado.estado === "en_progreso"
    ) {

        // Otro init en curso: reintentar una vez tras una pausa breve.
        await new Promise(
            r => setTimeout(r, 3000)
        );

        const reintento =
            await inicializarEstructura();

        if (
            reintento.estado === "completo"
        ) {

            ocultarPantallaPreparando();

            return true;

        }

        mostrarPantallaPreparando(
            reintento.estado
        );

        return false;

    }

    // sin_pagina_accesible | error
    mostrarPantallaPreparando(
        resultado.estado
    );

    return false;

}

/**
 * Muestra la pantalla de preparación de estructura.
 * Si se pasa un estado, adapta el mensaje (instrucciones
 * o error) y muestra un botón de reintento.
 */
function mostrarPantallaPreparando(
    estado
) {

    const pantalla =
        document.getElementById(
            "pantalla-preparando"
        );

    const texto =
        document.getElementById(
            "preparando-texto"
        );

    const botonReintentar =
        document.getElementById(
            "preparando-reintentar"
        );

    if (!pantalla) {
        return;
    }

    // Ocultar la app mientras se prepara.
    const contenido =
        document.querySelector(".main-content");

    const barra =
        document.querySelector(".sidebar");

    if (contenido) {
        contenido.style.display = "none";
    }

    if (barra) {
        barra.style.display = "none";
    }

    pantalla.style.display = "flex";

    if (texto) {

        if (
            estado === "sin_pagina_accesible"
        ) {

            texto.textContent =
                "Para empezar, abre Notion y comparte una página con la integración " +
                "\"academic-hub-api-oauth\". Luego pulsa Reintentar.";

        }
        else if (
            estado === "en_progreso"
        ) {

            texto.textContent =
                "Tu espacio se está preparando. Espera unos segundos y pulsa Reintentar.";

        }
        else if (
            estado === "error"
        ) {

            texto.textContent =
                "No se pudo preparar tu espacio en Notion. Revisa tu conexión y reintenta.";

        }
        else {

            texto.textContent =
                "Preparando tu espacio en Notion…";

        }

    }

    if (botonReintentar) {

        // Botón de reintento visible solo cuando hay un estado de parada.
        botonReintentar.style.display =
            estado
                ? "inline-flex"
                : "none";

        if (
            estado &&
            !_listenerReintentarRegistrado
        ) {

            botonReintentar.addEventListener(
                "click",
                reintentarInicializacion
            );

            _listenerReintentarRegistrado = true;

        }

    }

}

let _listenerReintentarRegistrado = false;

/**
 * Reintenta la inicialización y, si queda lista, recarga
 * para que el gate continúe el arranque normal.
 */
async function reintentarInicializacion() {

    const lista =
        await asegurarEstructuraNotion();

    if (lista) {

        window.location.reload();

    }

}

/**
 * Oculta la pantalla de preparación y restaura la app.
 */
function ocultarPantallaPreparando() {

    const pantalla =
        document.getElementById(
            "pantalla-preparando"
        );

    if (pantalla) {
        pantalla.style.display = "none";
    }

    const contenido =
        document.querySelector(".main-content");

    const barra =
        document.querySelector(".sidebar");

    if (contenido) {
        contenido.style.display = "";
    }

    if (barra) {
        barra.style.display = "";
    }

}



/*
 * Evita registrar el listener del botón de logout más de
 * una vez, aunque el gate de autenticación se ejecute
 * varias veces.
 */
let _listenerLogoutRegistrado = false;


/**
 * Muestra el botón de cerrar sesión (solo con sesión
 * autenticada) y conecta su clic a cerrarSesion() una
 * única vez.
 */
function mostrarBotonLogout() {

    const boton =
        document.getElementById(
            "btn-logout"
        );


    if (!boton) {
        return;
    }


    boton.style.display =
        "flex";


    if (
        !_listenerLogoutRegistrado &&
        typeof cerrarSesion === "function"
    ) {

        boton.addEventListener(
            "click",
            cerrarSesion
        );

        _listenerLogoutRegistrado =
            true;

    }

}


/**
 * Oculta el botón de cerrar sesión (p. ej. en la
 * pantalla de login).
 */
function ocultarBotonLogout() {

    const boton =
        document.getElementById(
            "btn-logout"
        );


    if (boton) {

        boton.style.display =
            "none";

    }

}


/**
 * Muestra la pantalla de login y oculta el contenido
 * principal de la aplicación.
 */
function mostrarPantallaLogin() {

    const pantalla =
        document.getElementById(
            "pantalla-login"
        );


    if (pantalla) {

        pantalla.style.display =
            "flex";

        pantalla.setAttribute(
            "aria-hidden",
            "false"
        );

    }


    const contenido =
        document.querySelector(
            ".main-content"
        );

    const barra =
        document.querySelector(
            ".sidebar"
        );


    if (contenido) {

        contenido.style.display =
            "none";

    }


    if (barra) {

        barra.style.display =
            "none";

    }


    const boton =
        document.getElementById(
            "btn-login-notion"
        );


    if (
        boton &&
        typeof iniciarSesionNotion === "function"
    ) {

        boton.addEventListener(
            "click",
            iniciarSesionNotion
        );

    }

}


/**
 * Oculta la pantalla de login y restaura el contenido
 * principal de la aplicación.
 */
function ocultarPantallaLogin() {

    const pantalla =
        document.getElementById(
            "pantalla-login"
        );


    if (pantalla) {

        pantalla.style.display =
            "none";

        pantalla.setAttribute(
            "aria-hidden",
            "true"
        );

    }


    const contenido =
        document.querySelector(
            ".main-content"
        );

    const barra =
        document.querySelector(
            ".sidebar"
        );


    if (contenido) {

        contenido.style.display =
            "";

    }


    if (barra) {

        barra.style.display =
            "";

    }

}


/* =========================================================
   NAVEGACIÓN
   ========================================================= */

/**
 * Configura los elementos de navegación
 * de la barra lateral.
 */
function inicializarNavegacion() {

    const elementos = document.querySelectorAll(".nav-item");

     elementos.forEach(elemento => {

        const activarSeccion = () => {

            const tab = elemento.dataset.tab;

            if (!tab) {
                return;
            }

            switchTab(tab);

        };

        elemento.addEventListener(
            "click",
            activarSeccion
        );

        elemento.addEventListener(
            "keydown",
            (event) => {

                if (
                    event.key === "Enter" ||
                    event.key === " "
                ) {

                    event.preventDefault();

                    activarSeccion();

                }

            }
        );

    });
}

/**
 * Cambia la sección visible.
 */
function switchTab(
    nombreSeccion
) {

    if (!nombreSeccion) {
        return;
    }

    const secciones =
        document.querySelectorAll(
            ".section"
        );

    const elementos =
        document.querySelectorAll(
            ".nav-item"
        );

    const seccionActual =
        document.querySelector(
            ".section.active"
        );

    const yaActiva =
        seccionActual &&
        seccionActual.id ===
        nombreSeccion;

    let seccionEncontrada =
        false;


    secciones.forEach(
        seccion => {

            const activa =
                seccion.id ===
                nombreSeccion;

            seccion.classList.toggle(
                "active",
                activa
            );

            if (activa) {
                seccionEncontrada =
                    true;
            }

        }
    );


    elementos.forEach(
        elemento => {

            const activo =
                elemento.dataset.tab ===
                nombreSeccion;

            elemento.classList.toggle(
                "active",
                activo
            );

        }
    );


    if (!seccionEncontrada) {

        console.warn(
            `La sección "${nombreSeccion}" no existe.`
        );

        return;
    }


    if (yaActiva) {
        return;
    }


    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });

    if (
        nombreSeccion ===
        "cronograma-repasos" &&
        typeof renderizarCronogramaRepasos ===
        "function"
    ) {

        renderizarCronogramaRepasos();

    }


    if (
        nombreSeccion === "horario" &&
        typeof renderizarHorarios ===
        "function"
    ) {

        renderizarHorarios();

    }

}


/**
 * Determina la sección inicial.
 */
function inicializarSeccionActiva() {

    const seccionActiva =
        document.querySelector(".section.active");


    if (seccionActiva) {

        switchTab(
            seccionActiva.id
        );

        return;
    }


    const primeraSeccion =
        document.querySelector(".section");


    if (primeraSeccion) {

        switchTab(
            primeraSeccion.id
        );

    }

}


/* =========================================================
   FORMULARIOS
   ========================================================= */

/**
 * Conecta los formularios HTML
 * con sus respectivas funciones.
 */
function inicializarFormularios() {

    const formularioActividad =
        document.getElementById(
            "form-actividad"
        );


    if (
        formularioActividad &&
        typeof enviarANotion === "function"
    ) {

        formularioActividad.addEventListener(
            "submit",
            enviarANotion
        );

    }


    const formularioHorario =
        document.getElementById(
            "form-horario"
        );


    if (
        formularioHorario &&
        typeof guardarBloqueHorario === "function"
    ) {

        formularioHorario.addEventListener(
            "submit",
            guardarBloqueHorario
        );

    }

}

function inicializarFiltrosMetricas() {

    document.querySelectorAll(
        ".metric-card[data-filtro]"
    ).forEach(
        card => {

            card.addEventListener(
                "click",
                () => {

                    const filtro =
                        card.dataset.filtro;

                    _filtroActivo =
                        _filtroActivo === filtro
                            ? null
                            : filtro;

                    document.querySelectorAll(
                        ".metric-card[data-filtro]"
                    ).forEach(
                        c => {

                            c.classList.toggle(
                                "metric-card--activa",
                                c.dataset.filtro ===
                                _filtroActivo
                            );

                        }
                    );

                    if (
                        typeof aplicarFiltroEntregas ===
                        "function"
                    ) {

                        aplicarFiltroEntregas();

                    }

                }
            );

        }
    );

}

/**
 * Muestra el enlace a la página raíz "Academic Hub" en
 * Notion, si el backend devolvió su URL.
 */
function mostrarEnlaceEspacio(
    url
) {

    const enlace =
        document.getElementById(
            "enlace-espacio-notion"
        );

    if (
        !enlace ||
        !url
    ) {
        return;
    }

    enlace.href = url;

    enlace.style.display = "flex";

}
