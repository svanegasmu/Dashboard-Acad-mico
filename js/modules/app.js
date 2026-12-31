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

    return true;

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
