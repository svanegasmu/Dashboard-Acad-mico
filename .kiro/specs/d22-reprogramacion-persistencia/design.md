# Bugfix Design Document

## Introduction

Este documento describe el diseño del bugfix D-22 (persistencia de reprogramaciones) para la funcionalidad `d22-reprogramacion-persistencia` en Academic Hub, y se apoya en el documento de requisitos correspondiente: `.kiro/specs/d22-reprogramacion-persistencia/bugfix.md`.

Academic Hub es una SPA estática construida con HTML, CSS y JavaScript clásico (funciones globales, sin módulos ni frameworks), con carga de scripts en orden fijo en `index.html` (utils.js antes de entregas.js antes de repaso.js; las referencias entre archivos se resuelven en tiempo de llamada). El frontend consulta Notion a través de un Cloudflare Worker, cuya arquitectura no se modifica.

Defecto resumido: `reprogramarTarea()` (`js/modules/entregas.js`, comienza aproximadamente en la línea 554; invocada desde `js/modules/ui.js` mediante `addEventListener`) diverge del patrón que `completarYEliminar()` (~línea 836 del mismo archivo) ya aplica tras D-21.2. Tras confirmar remotamente la nueva fecha (`actualizarFechaEntrega(pageId, fechaFinal)` con `reprogramacionRemotaConfirmada = true`), filtra de `estadoRepasos.sesiones` las sesiones `pendiente` de esa actividad (conservando `"completado"`), llama a `guardarSesionesRepaso()` (~línea 761) y, si el guardado falla, únicamente fija `falloPersistenciaInvalidacion = true` y emite un `console.error`. Nunca invoca `registrarInvalidacionPendiente()`. Después espera `regenerarRepasosSeguro(entregasActualizadas)` (~línea 781) y selecciona los mensajes de usuario a partir del valor obsoleto de `falloPersistenciaInvalidacion`, tanto en la rama de éxito como en la rama `catch` con confirmación remota.

Consecuencia: ante un doble fallo de persistencia (invalidación directa y regeneración), las sesiones pendientes con la fecha anterior de la actividad quedan en `localStorage`; como la actividad sigue presente en Notion (reprogramada, no archivada), ni `sincronizarSesionesPendientes()` ni `limpiarSesionesInvalidas()` las eliminan, y pueden reaparecer tras una recarga duplicándose con las sesiones generadas para la nueva fecha.

## Root Cause / Diagnóstico

Causa técnica precisa: asimetría funcional con `completarYEliminar()` dentro del mismo archivo `js/modules/entregas.js`. El mecanismo genérico de invalidaciones pendientes introducido por D-21.2 existe en `js/modules/repaso.js` (`estadoRepasos.invalidacionesPendientes`, `registrarInvalidacionPendiente()`, `invalidacionEstaPendiente()`, `aplicarInvalidacionesPendientes()` ejecutada como primera sentencia de `guardarSesionesRepaso()` antes del `localStorage.setItem`, con vaciado del ledger solo tras un `setItem` exitoso). `completarYEliminar()` lo utiliza; `reprogramarTarea()` no. Ubicaciones exactas del defecto dentro de `reprogramarTarea()`:

1. Ausencia de registro en el ledger: en el bloque `if (Array.isArray(estadoRepasos.sesiones))`, la rama `if (!guardado)` tras el `guardarSesionesRepaso()` de invalidación directa fija `falloPersistenciaInvalidacion = true` y emite `console.error`, pero no invoca `registrarInvalidacionPendiente(...)` con el identificador normalizado de la actividad. Resultado: `estadoRepasos.invalidacionesPendientes` queda vacío para ese ID y ningún guardado futuro garantiza la eliminación de las sesiones antiguas almacenadas.
2. Ausencia de re-evaluación post-regeneración: tras `await regenerarRepasosSeguro(entregasActualizadas)`, la selección del mensaje usa únicamente el valor local `falloPersistenciaInvalidacion` fijado antes de la regeneración, sin re-evaluar `invalidacionEstaPendiente(...)`, a diferencia de `completarYEliminar()`. Si una escritura interna de la regeneración recupera la persistencia, el usuario recibe igualmente el mensaje de fallo.
3. Rama `catch` con confirmación remota: informa siempre que el cronograma local no pudo actualizarse, sin consultar el contenido del ledger.

El filtro de sesiones en memoria sí es correcto (conserva `"completado"`, elimina pendientes de la actividad); el defecto está exclusivamente en la persistencia diferida y en la selección de mensajes.

## Proposed Solution / Diseño del cambio mínimo

Aplicar a `reprogramarTarea()` el mismo patrón que `completarYEliminar()` ya aplica, reutilizando el ledger existente en `js/modules/repaso.js` sin modificarlo:

- Capturar tras la confirmación remota un identificador local normalizado `actividadReprogramadaId = formatearUuid(String(pageId))`, inicializado en `null` antes del `try` para que la rama `catch` pueda consultarlo con seguridad.
- En la rama `if (!guardado)` existente, conservar `falloPersistenciaInvalidacion = true` y el `console.error` actual, y añadir `registrarInvalidacionPendiente(actividadReprogramadaId)` antes de `await regenerarRepasosSeguro(entregasActualizadas)`. El registro es idempotente y UUID-normalizado por el propio mecanismo.
- Tras finalizar `await regenerarRepasosSeguro(entregasActualizadas)`, reasignar `falloPersistenciaInvalidacion = invalidacionEstaPendiente(actividadReprogramadaId)` inmediatamente antes de seleccionar la alerta de la rama de éxito.
- En la rama `catch` con `reprogramacionRemotaConfirmada === true`, ramificar la alerta según `invalidacionEstaPendiente(actividadReprogramadaId)`; la rama `catch` sin confirmación remota conserva su mensaje actual sin cambios.

El cambio queda limitado EXCLUSIVAMENTE a `reprogramarTarea()` en `js/modules/entregas.js`. No se modifica `js/modules/repaso.js`, `js/modules/ui.js`, el Worker, Notion, CORS, el esquema de almacenamiento ni el orden de carga de scripts. No se crean archivos nuevos, no se renombra nada y no se refactoriza nada.

## Change Plan (puntos exactos de inserción)

Todos los puntos se aplican dentro de `reprogramarTarea()` en `js/modules/entregas.js`:

(a) Declaración e inicialización del identificador local. Junto a la declaración existente de `falloPersistenciaInvalidacion` (antes del `try`, inicializada en `false`), declarar `actividadReprogramadaId` inicializada en `null`, replicando el patrón de `actividadArchivadaId` en `completarYEliminar()`. Inmediatamente después de `reprogramacionRemotaConfirmada = true;`, asignar `actividadReprogramadaId = formatearUuid(String(pageId));`. Así la rama `catch` puede consultarla de forma segura incluso si el error ocurre antes de la asignación (en ese caso será `null` y `invalidacionEstaPendiente(null)` devuelve falso por la normalización existente).

(b) Registro en el ledger ante fallo del guardado directo. Dentro del bloque `if (Array.isArray(estadoRepasos.sesiones))`, en la rama `if (!guardado)` existente tras `const guardado = guardarSesionesRepaso();`: conservar `falloPersistenciaInvalidacion = true;`, conservar el `console.error("❌ No se pudo persistir la invalidación local de repasos tras reprogramar.")` actual y añadir `registrarInvalidacionPendiente(actividadReprogramadaId);` dentro de esa misma rama, de modo que quede registrado antes de `await regenerarRepasosSeguro(entregasActualizadas)`. El filtro de sesiones previo (conservación de `"completado"`, eliminación de pendientes de la actividad) permanece intacto.

(c) Re-evaluación tras la regeneración. Inmediatamente después de `await regenerarRepasosSeguro(entregasActualizadas);` y antes de la selección de alerta de la rama de éxito, insertar la reasignación `falloPersistenciaInvalidacion = invalidacionEstaPendiente(actividadReprogramadaId);` con un comentario breve replicando el equivalente de `completarYEliminar()` (la regeneración pudo persistir la invalidación pendiente; si ya no queda pendiente, la operación local terminó correctamente). El mensaje de la rama de fallo pendiente se adapta a reprogramación: la actividad fue reprogramada en Notion, pero no se pudo completar el guardado local de la invalidación de repasos; la invalidación queda pendiente y se aplicará en el próximo guardado exitoso; no es necesario volver a reprogramarla. La alerta de éxito ("Actividad reprogramada correctamente.") se conserva sin cambios.

(d) Ramificación en la rama `catch`. En la rama `catch` con `reprogramacionRemotaConfirmada === true`, ramificar la alerta según `invalidacionEstaPendiente(actividadReprogramadaId)`: si la invalidación sigue pendiente, mostrar el mensaje adaptado de reprogramación ("La actividad fue reprogramada en Notion, pero no se pudo completar el guardado local de la invalidación de repasos. La invalidación queda pendiente. No es necesario volver a reprogramarla."); si ya no está pendiente, conservar el mensaje actual de cronograma local no actualizado ("...No es necesario volver a reprogramarla."). La rama `catch` sin confirmación remota conserva su mensaje actual sin cambios.

Elementos que permanecen intactos: el filtro de sesiones existente con conservación de `"completado"`; el manejo de `entregasLocales`/`cargarEntregas()` con `null` nunca convertido en lista vacía; la construcción de `entregasActualizadas` y el error lanzado si no es un array válido; el orden de las sentencias existente (validación → confirmación remota → carga de entregas → invalidación directa → regeneración → mensajes); los mensajes de éxito y de validación actuales; el resto de funciones del archivo, incluida `completarYEliminar()`.

## Verification Plan

Mapeo de cada cláusula del documento de requisitos con su verificación:

- Cláusula 2.1 (registro en el ledger ante fallo del guardado directo): arnés de navegador a nivel de mecanismo con parche reversible de `Storage.prototype.setItem` (lanzar excepción), reproduciendo el segmento local de `reprogramarTarea()`: confirmación remota simulada, filtro de sesiones y llamada a `guardarSesionesRepaso()` con fallo. Verificar que `estadoRepasos.invalidacionesPendientes` contiene exactamente una entrada igual a `formatearUuid(String(pageId))` y que `estadoRepasos.sesiones` en memoria no contiene sesiones pendientes de esa actividad, conservando `"completado"`.
- Cláusula 2.2 (re-evaluación y mensajes): en el mismo arnés, extender la simulación hasta la fase de mensajes; y por inspección estática confirmar la reasignación de `falloPersistenciaInvalidacion = invalidacionEstaPendiente(...)` antes de la selección de alerta en ambas ramas (éxito y `catch` con confirmación remota), con los textos especificados.
- Cláusula 2.3 (aplicación en el primer guardado exitoso): en el arnés, restaurar `Storage.prototype.setItem` y ejecutar un `guardarSesionesRepaso()` exitoso; verificar que el mecanismo existente (sin modificaciones) elimina las sesiones pendientes de la actividad, conserva `"completado"` y las sesiones de otras actividades, y vacía el ledger solo tras el `setItem` exitoso. No requiere cambios: es verificación del mecanismo preexistente reutilizado.
- Cláusula 2.4 (doble fallo, observables intermedios): arnés con `setItem` fallido durante la invalidación directa y durante los guardados internos de `regenerarRepasosSeguro()`; verificar (a) memoria sin pendientes de la actividad, (b) ledger con exactamente una entrada igual al ID normalizado, (c) `localStorage.getItem(obtenerClaveRepasos())` idéntico byte a byte al contenido previo (sin escritura parcial), consistente con la limitación R1.
- Cláusula 2.5 (recuperación tras fallos consecutivos): tras restaurar `setItem`, en el primer guardado exitoso verificar que el volcado persistido excluye toda sesión pendiente de la actividad reprogramada, conserva el historial `"completado"` y las sesiones de otras actividades, deja el ledger como array vacío y no contiene duplicados (ninguna sesión de la actividad con fecha anterior coexiste con las regeneradas; ninguna pareja de sesiones suyas comparte número de repaso).
- Cláusula 2.6 (flujo sin fallos): arnés con `setItem` operativo; verificar invalidación aplicada y persistida en el guardado directo, regeneración ejecutada, alerta de éxito y `estadoRepasos.invalidacionesPendientes` como array vacío sin entrada residual.
- Cláusulas 3.1–3.10 (prevención de regresiones): verificación por inspección estática: único archivo modificado `js/modules/entregas.js`; `js/modules/repaso.js`, `js/modules/ui.js`, `index.html` y `css` sin cambios; `completarYEliminar()` sin cambios; orden filtro → guardado → regeneración preservado; sin nuevos listeners, sin atributos de evento en línea, sin consultas nuevas a Notion.
- Sintaxis: `node --check` sobre `js/modules/entregas.js` (mínimo), sin errores.
- Escenario manual end-to-end post-despliegue (reprogramar una actividad con almacenamiento fallido y verificar la limpieza tras recarga): **verificación pendiente**, bloqueado por la restricción CORS del Worker hasta un despliegue autorizado; no forma parte de la verificación de esta fase.

## Risks / Riesgos

- Cambios de mensajes de usuario en las ramas de fallo (2.2 y rama `catch`): los mensajes nuevos sustituyen a los actuales solo en los escenarios de invalidación pendiente; revisar los textos para no inducir al usuario a reprogramar de nuevo.
- Necesidad de no alterar el orden filtro → guardado → regeneración: cualquier reordenamiento rompería tanto la invalidación directa como la regeneración con entregas actualizadas.
- Idempotencia dependiente del ledger existente: el comportamiento de entrada única ante invocaciones repetidas depende de `registrarInvalidacionPendiente()` y de la normalización UUID de `formatearUuid`; no introducir normalizaciones alternativas ni comparaciones de string crudo.
- Variable `actividadReprogramadaId` en la rama `catch`: debe inicializarse en `null` antes del `try`; `invalidacionEstaPendiente(null)` debe devolver falso por la normalización existente (verificar antes de confiar).
- Limitación R1 heredada de D-21.2: el ledger vive en memoria; si ningún guardado tiene éxito antes de una recarga, la invalidación se pierde y las sesiones antiguas pueden reaparecer. Documentada como limitación aceptada; su endurecimiento queda fuera de alcance.
- Estilo de formato: el archivo usa una expresión por línea con llaves y saltos característicos; cualquier edición debe respetarlo para evitar diffs ruidosos y conflictos con la línea base D-21.2 no confirmada.

## Out of Scope / Fuera de Alcance

Idénticos a los del documento de requisitos:

- D-23: duplicación de sesiones en las ramas de `actividades`/`bloques` vacíos del motor de repasos.
- D-24: tratamiento de estados de sesión desconocidos.
- Persistir `invalidacionesPendientes` en almacenamiento (endurecimiento de R1).
- Cualquier cambio en Worker, Notion, CORS, esquema o arquitectura Frontend → Worker → Notion.
- Refactors, renombres, reorganización de archivos o cambios en el motor de repasos (`planificarSesiones`, `generarCronogramaRepasos`, `regenerarRepasosSeguro`, `guardarSesionesRepaso`, `limpiarSesionesInvalidas`, `sincronizarSesionesPendientes`, etc.).
- Cambios en `js/modules/repaso.js`, `js/modules/ui.js`, `index.html` o `css`.
- Acciones de despliegue, push o commit.

## Files Touched

- `js/modules/entregas.js` — únicamente la función `reprogramarTarea()` (declaración de `actividadReprogramadaId`, asignación tras la confirmación remota, registro en el ledger en la rama `if (!guardado)`, re-evaluación tras la regeneración y ramificación de mensajes en la rama `catch`).

## Implementation Notes

- Convenciones de estilo del archivo `js/modules/entregas.js`: una expresión por línea, saltos de línea frecuentes entre sentencias, llaves de apertura en línea propia, argumentos de llamadas multilinea con un argumento por línea, comentarios de bloque `/* ... */` con líneas cortas. Toda inserción debe replicar este formato; no compactar ni reformatear código adyacente.
- Advertencia de línea base: preservar los cambios locales D-21.2 presentes en el árbol de trabajo y no confirmados (patrón completo en `completarYEliminar()` y mecanismo del ledger en `js/modules/repaso.js`). No revertirlos ni sobrescribirlos; constituyen la línea base sobre la que se aplica este bugfix.
- Las funciones del ledger (`registrarInvalidacionPendiente`, `invalidacionEstaPendiente`) y `formatearUuid` son globales y se resuelven en tiempo de llamada por el orden de carga fijo de `index.html`; no se requieren importaciones ni cambios de orden.
- Mantener el identificador local como variable de la función (no añadir estado global nuevo), reutilizando el ledger existente como única fuente de verdad para invalidaciones pendientes.

## Overview

Resumen ejecutivo del bugfix D-22: corregir la divergencia de `reprogramarTarea()` (`js/modules/entregas.js`) respecto del patrón de invalidación diferida que `completarYEliminar()` ya aplica tras D-21.2, de modo que la reprogramación confirmada remotamente registre su invalidación en el ledger `estadoRepasos.invalidacionesPendientes` cuando el guardado local directo falle, la re-evalúe tras la regeneración y seleccione los mensajes de usuario en consecuencia. El cambio se limita exclusivamente a esa función; el resto del documento (Introduction, Root Cause, Proposed Solution, Change Plan, Verification Plan, Risks, Out of Scope, Files Touched, Implementation Notes) constituye el diseño completo exigido por los requisitos del bugfix.

## Architecture

Arquitectura existente, sin cambios:

- SPA estática en HTML/CSS/JavaScript clásico: funciones globales, sin módulos, sin frameworks, sin dependencias nuevas.
- Orden de carga fijo en `index.html`: utils.js antes de entregas.js antes de repaso.js; las referencias entre archivos (`formatearUuid`, `guardarSesionesRepaso`, `registrarInvalidacionPendiente`, `invalidacionEstaPendiente`, `actualizarFechaEntrega`, `cargarEntregas`, `regenerarRepasosSeguro`) se resuelven en tiempo de llamada.
- Persistencia local: `localStorage` bajo la clave devuelta por `obtenerClaveRepasos()` (`CONFIG_REPASOS.claveStorage`).
- Motor de repasos (`js/modules/repaso.js`) funcionalmente estable y SIN modificaciones en este bugfix: el ledger de invalidaciones pendientes y su aplicación como primera sentencia de `guardarSesionesRepaso()` (vaciado solo tras `setItem` exitoso) se reutilizan tal cual.
- Arquitectura de datos remota: Frontend → Cloudflare Worker → Notion, sin secretos en el frontend y sin cambios en Worker, Notion ni CORS.

## Components and Interfaces

Componentes afectados y sus interfaces (todas globales, sin cambios de firma):

- `reprogramarTarea(pageId, nombreActividad, tipo)` en `js/modules/entregas.js`: único componente modificado. Puntos internos de cambio: variable local `actividadReprogramadaId`; rama `if (!guardado)` dentro del bloque `if (Array.isArray(estadoRepasos.sesiones))`; re-evaluación tras `await regenerarRepasosSeguro(entregasActualizadas)`; ramificación de mensajes en la rama `catch` con `reprogramacionRemotaConfirmada === true`.
- Ledger de invalidaciones pendientes en `js/modules/repaso.js` (interfaz reutilizada, sin modificaciones): `registrarInvalidacionPendiente(id)` (idempotente, normaliza con `formatearUuid`), `invalidacionEstaPendiente(id)`, `aplicarInvalidacionesPendientes()`.
- `guardarSesionesRepaso()` en `js/modules/repaso.js` (interfaz reutilizada): aplica invalidaciones pendientes antes del `localStorage.setItem` y vacía el ledger solo tras una escritura exitosa.
- Punto de invocación existente en `js/modules/ui.js` mediante `addEventListener` (sin cambios).

## Data Models

Modelos de datos existentes, sin cambios en este bugfix:

- `estadoRepasos` (`js/modules/repaso.js`): entre otros campos, `sesiones` (array de sesiones), `actividades`, `ultimaGeneracion`, `ultimaPlanificacion`, `recuperacionFallida`, e `invalidacionesPendientes` (array de strings de IDs normalizados UUID, único ledger de invalidaciones y única fuente de verdad para este mecanismo).
- Sesión de repaso: objeto con, al menos, `actividadId`, `numeroRepaso`, `estado` (`"pendiente"`/`"completado"`), `fechaProgramada`/`fechaFin`, bloque y horario asignados.
- Ledger en memoria: entradas iguales a `formatearUuid(String(pageId))`; no se introduce ningún esquema, clave ni estructura nueva de almacenamiento.

## Correctness Properties

Property 1: Registro idempotente en el ledger — bajo fallo del guardado directo tras confirmación remota, el ledger contiene exactamente una entrada igual al ID normalizado de la actividad reprogramada; invocaciones repetidas con el mismo `pageId` no añaden entradas.

**Validates: Requirements 2.1**

Property 2: Aplicación en el primer guardado exitoso — todo `guardarSesionesRepaso()` exitoso excluye las sesiones pendientes de la actividad invalidada, conserva las sesiones `"completado"` y las de otras actividades, y vacía el ledger solo tras el `setItem` exitoso.

**Validates: Requirements 2.3**

**Validates: Requirements 2.5**

Property 3: No escritura parcial — ante fallo persistente de `setItem`, el contenido de la clave de repasos en `localStorage` permanece idéntico byte a byte al previo.

**Validates: Requirements 2.4**

Property 4: Ausencia de duplicados tras recuperación — ninguna sesión pendiente de la actividad con fecha anterior coexiste con las sesiones regeneradas para la nueva fecha; ninguna pareja de sesiones de la actividad comparte número de repaso.

**Validates: Requirements 2.5**

Property 5: Preservación fuera del escenario de fallo — en el flujo sin fallos, el comportamiento (filtro, guardado directo, regeneración, alerta de éxito y ledger vacío) es idéntico al actual; `completarYEliminar()` y el motor de repasos permanecen sin cambios.

**Validates: Requirements 2.6**

**Validates: Requirements 3.1**

**Validates: Requirements 3.2**

**Validates: Requirements 3.3**

**Validates: Requirements 3.7**

## Error Handling

Manejo de errores del cambio, replicando el patrón existente de `completarYEliminar()`:

- Fallo del guardado directo de invalidación: se conserva el `console.error` actual y se registra la invalidación pendiente en el ledger para su aplicación diferida.
- Re-evaluación post-regeneración: `falloPersistenciaInvalidacion = invalidacionEstaPendiente(actividadReprogramadaId)` antes de seleccionar la alerta, tanto en la rama de éxito como en la `catch` con confirmación remota, evitando mensajes de fallo obsoletos si la regeneración recupera la persistencia.
- Rama `catch` con confirmación remota: mensaje de invalidación pendiente (no reprogramar de nuevo) o mensaje actual de cronograma local no actualizado, según el estado del ledger.
- Rama `catch` sin confirmación remota: mensaje de error actual sin cambios.
- `actividadReprogramadaId` inicializada en `null` antes del `try`: `invalidacionEstaPendiente(null)` devuelve falso por la normalización existente, de modo que la consulta en la rama `catch` es segura aun si el error ocurre antes de la asignación.
- No se ejecuta ni reverte la llamada remota: con la reprogramación remota confirmada, ningún fallo local posterior provoca una segunda `actualizarFechaEntrega()` ni una reversión en Notion.

## Testing Strategy

Estrategia de pruebas, detallada en el Verification Plan:

- Verificación sintáctica: `node --check` sobre `js/modules/entregas.js`.
- Arnés de navegador a nivel de mecanismo con parche reversible de `Storage.prototype.setItem` reproduciendo el segmento local de `reprogramarTarea()`: fallo directo (ledger con una entrada, memoria sin pendientes de la actividad, almacenamiento intacto), guardado exitoso posterior (ledger vacío, almacenamiento sin sesiones antiguas ni duplicados, historial `"completado"` y otras actividades conservados), fallos consecutivos con recuperación, y flujo sin fallos (ledger vacío y alerta de éxito).
- Verificación de regresiones por inspección estática: único archivo modificado `js/modules/entregas.js`; `js/modules/repaso.js`, `js/modules/ui.js`, `index.html` y `css` sin cambios.
- Escenario manual end-to-end post-despliegue: registrado como verificación pendiente, bloqueado por la restricción CORS del Worker hasta un despliegue autorizado; fuera de la verificación de esta fase.
