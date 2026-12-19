# Implementation Plan: d22-reprogramacion-persistencia (bugfix D-22)

## Overview

Estas tareas implementan el bugfix D-22 (persistencia de reprogramaciones) exactamente según lo especificado por los documentos de requisitos y diseño del spec `d22-reprogramacion-persistencia` (`.kiro/specs/d22-reprogramacion-persistencia/bugfix.md` y `.kiro/specs/d22-reprogramacion-persistencia/design.md`).

El cambio se limita exclusivamente a la función `reprogramarTarea()` en `js/modules/entregas.js`, aplicando el patrón de invalidación diferida que `completarYEliminar()` ya aplica tras D-21.2 y reutilizando el ledger existente `estadoRepasos.invalidacionesPendientes` de `js/modules/repaso.js` sin modificarlo. Se preservan el filtro de sesiones existente (conservación del historial `"completado"`), el manejo de `entregasLocales`/`cargarEntregas()` (nunca convertir `null` en `[]`), el orden de sentencias (validación → confirmación remota → carga de entregas → invalidación directa → regeneración → mensajes), los mensajes actuales de éxito y validación, y el estilo de formato del archivo.

Advertencia de línea base: el árbol de trabajo contiene cambios locales D-21.2 SIN confirmar (patrón completo en `completarYEliminar()` y mecanismo del ledger en `js/modules/repaso.js`) además de la eliminación preexistente de `CONTEXTO_AUDITORIA.md`. Esos cambios constituyen la línea base de este bugfix y NO deben revertirse ni sobrescribirse durante ninguna tarea.

Las cláusulas de comportamiento invariable (3.1–3.10) del documento de requisitos quedan cubiertas por la propia limitación del alcance: no se modifica `js/modules/repaso.js`, `js/modules/ui.js`, el Worker, Notion, CORS, el esquema de almacenamiento, el orden de carga de scripts ni los listeners existentes. No hay tareas de limpieza, refactor ni despliegue.

## Tasks

1. Implementar el cambio mínimo en reprogramarTarea()

    Aplicar en `js/modules/entregas.js`, únicamente dentro de `reprogramarTarea()`, el Change Plan del design.md, punto por punto:

    (a) Declarar `actividadReprogramadaId` inicializada en `null` junto a las variables locales previas al `try` (`reprogramacionRemotaConfirmada`, `falloPersistenciaInvalidacion`), replicando el patrón de `actividadArchivadaId` en `completarYEliminar()`. Inmediatamente después de `reprogramacionRemotaConfirmada = true;`, asignar `actividadReprogramadaId = formatearUuid(String(pageId));`.

    (b) En la rama `if (!guardado)` existente dentro del bloque `if (Array.isArray(estadoRepasos.sesiones))`: conservar `falloPersistenciaInvalidacion = true;` y el `console.error` actual, y añadir `registrarInvalidacionPendiente(actividadReprogramadaId);` en esa misma rama, de modo que el registro quede realizado antes de `await regenerarRepasosSeguro(entregasActualizadas)`.

    (c) Inmediatamente después de `await regenerarRepasosSeguro(entregasActualizadas);` y antes de la selección de la alerta de la rama de éxito, insertar la reasignación `falloPersistenciaInvalidacion = invalidacionEstaPendiente(actividadReprogramadaId);` con un comentario breve equivalente al de `completarYEliminar()` (la regeneración pudo persistir la invalidación pendiente; si ya no queda pendiente, la operación local terminó correctamente). La alerta de la rama de fallo pendiente se adapta a reprogramación: la actividad fue reprogramada en Notion, pero no se pudo completar el guardado local de la invalidación de repasos; la invalidación queda pendiente y se aplicará en el próximo guardado exitoso; no es necesario volver a reprogramarla. La alerta de éxito ("Actividad reprogramada correctamente.") se conserva sin cambios.

    (d) En la rama `catch` con `reprogramacionRemotaConfirmada === true`, ramificar la alerta según `invalidacionEstaPendiente(actividadReprogramadaId)`: si la invalidación sigue pendiente, mostrar el mensaje adaptado de reprogramación; si ya no está pendiente, conservar el mensaje actual de cronograma local no actualizado. La rama `catch` sin confirmación remota conserva su mensaje actual sin cambios.

    Preservar intactos: el filtro de sesiones existente (eliminación de pendientes de la actividad, conservación de `"completado"`), el manejo de `entregasLocales`/`cargarEntregas()` (nunca convertir `null` en `[]`), la construcción de `entregasActualizadas` y su error, el orden de las sentencias, los mensajes de éxito y de validación, y el estilo de formato del archivo (una expresión por línea, sin compactar ni reformatear código adyacente). No modificar ninguna otra función de `js/modules/entregas.js` ni ningún otro archivo (en particular `completarYEliminar()`, `js/modules/repaso.js`, `js/modules/ui.js`, `index.html`, css y Worker quedan sin cambios).

    [[skip:]]
    - Goal: aplicar el cambio mínimo autorizado por el design.md a `reprogramarTarea()` y solo a esa función, sin alterar la línea base D-21.2 ni ningún otro archivo.
    - Read first (antes de cualquier edición):
        - `js/modules/entregas.js`, función `reprogramarTarea()` (comienza ~línea 554): implementación activa a modificar.
        - `js/modules/entregas.js`, función `completarYEliminar()` (~línea 836): patrón de referencia del ledger a replicar; leer sin modificar.
        - `js/modules/repaso.js`: mecanismo del ledger (`registrarInvalidacionPendiente`, `invalidacionEstaPendiente`, `aplicarInvalidacionesPendientes`, `guardarSesionesRepaso`) y confirmación de que `invalidacionEstaPendiente(null)` devuelve falso por la normalización existente; leer sin modificar.
        - `.kiro/specs/d22-reprogramacion-persistencia/bugfix.md` (cláusulas 2.1–2.6 y 3.1–3.10) y `.kiro/specs/d22-reprogramacion-persistencia/design.md` (Change Plan, Implementation Notes, estilo del archivo).
        - Orden de carga de scripts en `index.html` (solo lectura, para confirmar que las funciones del ledger son globales y se resuelven en tiempo de llamada).
    - Verify (comandos de verificación pre-ejecución):
        - Confirmar que la línea base D-21.2 está presente en el árbol de trabajo antes de editar: `git diff --stat`
        - Confirmar sintaxis previa del archivo a modificar: `node --check js/modules/entregas.js`
    SKIP

2. Verificar el cambio y las regresiones

    Verificar la implementación de la tarea 1 sin modificar código adicional:

    - Ejecutar `node --check js/modules/entregas.js` desde la raíz del repositorio y confirmar ausencia de errores sintácticos.
    - Comprobar mediante búsqueda textual que dentro de `reprogramarTarea()` existen exactamente las llamadas nuevas `registrarInvalidacionPendiente(actividadReprogramadaId)` y `invalidacionEstaPendiente(actividadReprogramadaId)` (la segunda en la re-evaluación post-regeneración y, con el mismo identificador, en la rama `catch` con confirmación remota), y que el filtro de sesiones y las alertas existentes ("Actividad reprogramada correctamente.", mensajes de validación de fecha/hora, mensaje de error sin confirmación remota) siguen presentes.
    - Comprobar con `git diff --stat` que, además de los cambios locales D-21.2 preexistentes en `js/modules/repaso.js` y `js/modules/entregas.js` y de la eliminación preexistente de `CONTEXTO_AUDITORIA.md`, no aparecen otros archivos modificados; en particular, `js/modules/repaso.js` no recibe cambios adicionales respecto a esa línea base, y `js/modules/ui.js`, `index.html` y css permanecen sin cambios.
    - Registrar como verificación pendiente (no ejecutar en esta fase): el arnés de navegador a nivel de mecanismo con parche reversible de `Storage.prototype.setItem` (cláusulas 2.1–2.5 del bugfix.md) y el escenario manual end-to-end post-despliegue, bloqueado por la restricción CORS del Worker hasta un despliegue autorizado.
    - No ejecutar commit, push ni acciones de despliegue.

    [[skip:]]
    - Goal: confirmar sintaxis, presencia de los puntos de cambio, ausencia de modificaciones fuera de alcance y preservación de la línea base D-21.2, sin modificar código.
    - Read first (antes de verificar):
        - `js/modules/entregas.js`: la función `reprogramarTarea()` ya modificada por la tarea 1, verificando los puntos (a)–(d) del Change Plan y la ausencia de cambios en `completarYEliminar()` y demás funciones.
        - `.kiro/specs/d22-reprogramacion-persistencia/bugfix.md` (criterios de aceptación y cláusulas 3.1–3.10) y `.kiro/specs/d22-reprogramacion-persistencia/design.md` (Verification Plan).
    - Verify (comandos de verificación):
        - Sintaxis del archivo modificado: `node --check js/modules/entregas.js`
        - Alcance de los cambios respecto a la línea base D-21.2: `git diff --stat`
    SKIP

## Task Dependency Graph

```json
{
  "waves": [
    {
      "wave": 1,
      "tasks": [1]
    },
    {
      "wave": 2,
      "tasks": [2]
    }
  ]
}
```

- Task 1 → Task 2 (secuencial): la verificación de la tarea 2 requiere que el cambio mínimo de la tarea 1 ya esté aplicado en `reprogramarTarea()`.
- No existen dependencias con otras specs ni tareas paralelas.

## Notes

- Advertencia de línea base: el árbol de trabajo contiene cambios locales D-21.2 sin confirmar (`completarYEliminar()` en `js/modules/entregas.js` y el mecanismo del ledger en `js/modules/repaso.js`) y la eliminación preexistente de `CONTEXTO_AUDITORIA.md`; constituyen la línea base del bugfix y no deben revertirse ni sobrescribirse durante ninguna tarea.
- Las cláusulas de comportamiento invariable (3.1–3.10) del documento de requisitos se cubren por la limitación del alcance: `js/modules/repaso.js`, `js/modules/ui.js`, `index.html`, css, Worker, Notion, CORS, esquema de almacenamiento y listeners existentes permanecen sin cambios.
- Sin tareas de limpieza, refactor ni despliegue; sin commits ni pushes como parte de este plan.
- Verificaciones pendientes registradas: arnés de navegador con parche reversible de `Storage.prototype.setItem` y escenario manual end-to-end post-despliegue (bloqueado por CORS del Worker hasta un despliegue autorizado).
- Limitación conocida aceptada R1 (heredada de D-21.2): el ledger `invalidacionesPendientes` vive en memoria y se pierde con la recarga; su endurecimiento queda fuera de alcance.
