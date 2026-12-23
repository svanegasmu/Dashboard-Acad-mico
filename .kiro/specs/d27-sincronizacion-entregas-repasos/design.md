# Design Document

## Overview

D-27 sincroniza entregas y repasos en dos sentidos. El **Sentido 1** (check en entregas cierra la actividad y sus repasos) ya está implementado hoy en `completarYEliminar`: archiva en Notion, elimina los repasos pendientes de la actividad (conserva completados), usa el ledger D-21.2 ante fallo de persistencia y regenera. D-27 no cambia ese flujo; solo lo documenta como el comportamiento esperado del Sentido 1.

El trabajo real es el **Sentido 2** (completar el último repaso archiva la actividad). Se implementa dentro de `marcarRepasoCompletado` (`js/modules/repaso.js`): tras completar un repaso con éxito, se detecta si ese fue el último repaso de la actividad; si lo fue, se delega el cierre de la actividad en `completarYEliminar`, que ya contiene la confirmación del usuario, la escritura remota, la invalidación de pendientes y los mensajes de error. Reutilizar `completarYEliminar` evita duplicar lógica y mantiene una sola ruta de archivado.

## Key Decisions

### Decisión 1: Reutilizar `completarYEliminar` para el Sentido 2

`completarYEliminar(pageId, nombreActividad)` ya hace todo lo que el Sentido 2 necesita: pide confirmación (`confirm("¿Deseas archivar...")`), archiva en Notion vía `archivarEntrega`, elimina las sesiones pendientes de la actividad, registra la invalidación pendiente si falla la persistencia local, regenera el cronograma y muestra mensajes coherentes. En lugar de escribir una ruta de archivado nueva, `marcarRepasoCompletado` invoca esta función cuando detecta el último repaso.

Esto satisface de forma natural:
- El requisito de **confirmación explícita** (2.2): el `confirm` de `completarYEliminar` es esa confirmación. Si el usuario rechaza, la función retorna sin archivar y el repaso completado se conserva (2.4).
- La **seguridad de la escritura remota** (R3): el manejo de fallos remotos y de persistencia ya vive en `completarYEliminar`.
- **No archivar dos veces** (3.3): se dispara una sola vez, tras un completado exitoso, y solo si la detección del último repaso da positivo.

### Decisión 2: Detección del último repaso

Tras completar un repaso con éxito (ya persistido), se evalúa para la actividad de esa sesión:
- `maxRepasos = obtenerMaxRepasos(actividad.esquemaRepaso, actividad.tipo)` (la firma con tipo si D-25 está presente; con un solo argumento si no).
- `completadas = contarRepasosRealizados(actividadId)`.
- `pendientes = número de sesiones de la actividad con estado "pendiente"`.

Es el último repaso cuando `maxRepasos >= 1`, `completadas >= maxRepasos` y `pendientes === 0`. Si `maxRepasos === 0`, nunca se dispara (2.6). Si quedan pendientes o aún faltan completadas para el máximo, no se dispara (2.5).

La evaluación se hace **después** de que `marcarRepasoCompletado` persista el completado y, cuando D-26 esté presente, después de marcar `archivada`. Así el conteo refleja el estado final.

### Decisión 3: Orden respecto a la regeneración

`marcarRepasoCompletado` hoy, tras completar, llama a `regenerarRepasosSeguro`. La detección del último repaso y el posible archivado se realizan **después** de esa regeneración, de modo que:
- La regeneración no crea un nuevo repaso pendiente que invalide la condición "sin pendientes".
- El archivado, al delegar en `completarYEliminar`, dispara su propia regeneración final que deja el estado consistente.

Si se disparara antes de la regeneración, un repaso futuro recién planificado podría aparecer justo después y dejar la actividad archivada con un pendiente huérfano. Evaluar tras la regeneración evita esa carrera.

### Decisión 4: Independencia de D-26

El Sentido 2 solo necesita `contarRepasosRealizados`, `obtenerMaxRepasos` y el conteo de pendientes, todos presentes sin D-26. Donde D-26 exista, el repaso completado queda `archivada: true` y el historial se conserva; donde no, el completado permanece visible como hoy. En ambos casos `completarYEliminar` conserva los completados. Así D-27 no depende de D-26.

## Architecture

```mermaid
flowchart TD
    Check[Check en entrega] --> CE[completarYEliminar]
    CE --> Arch[archivarEntrega -> Notion]
    Arch --> Inval[elimina pendientes + ledger D-21.2]
    Inval --> Regen1[regenerarRepasosSeguro]

    Rep[Check en repaso] --> MRC[marcarRepasoCompletado]
    MRC --> Comp[completa y persiste el repaso]
    Comp --> Regen2[regenerarRepasosSeguro]
    Regen2 --> Det{¿último repaso?}
    Det -- no --> Fin[fin, sin archivar]
    Det -- sí --> CE2[completarYEliminar con confirmación]
    CE2 --> Arch
```

Ambos sentidos convergen en `completarYEliminar`, la única ruta de archivado.

## Components and Interfaces

### `marcarRepasoCompletado(id)` — ampliación

Tras el bloque actual (completar, persistir, render, `regenerarRepasosSeguro`), y solo si el completado y la regeneración no fallaron:

1. Obtener la actividad de la sesión completada desde `estadoRepasos.actividades` por `actividadId`.
2. Si no se encuentra la actividad (p. ej. ya no está en el conjunto activo), no disparar el Sentido 2.
3. Calcular `maxRepasos`, `completadas`, `pendientes` para esa actividad.
4. Si se cumple la condición de último repaso, invocar `await completarYEliminar(actividadId, nombreActividad)`.
   - `nombreActividad` se toma de la actividad (`actividad.actividad` o equivalente) para el texto de la confirmación.
5. El resultado de `completarYEliminar` (incluida la cancelación del usuario) no revierte el repaso ya completado.

La detección se encapsula en una función auxiliar pura, p. ej. `esUltimoRepasoDeActividad(actividadId)`, que devuelve booleano a partir del estado actual. Mantiene `marcarRepasoCompletado` legible y testeable.

### `completarYEliminar(pageId, nombreActividad)` — sin cambios

Se reutiliza tal cual. Su `confirm` cubre la confirmación del Sentido 2. Su manejo de fallos remotos y de persistencia cubre R3. No se modifica.

### Sentido 1 — sin cambios de código

El flujo del check de entregas ya cumple el Requirement 1. Se verifica que sigue intacto; no se escribe código nuevo para este sentido.

## Data Models

No se introducen campos ni estructuras nuevas. Se usan:
- `estadoRepasos.sesiones` (estado y `actividadId` de cada sesión).
- `estadoRepasos.actividades` (para obtener `esquemaRepaso`, `tipo` y nombre de la actividad).
- Las funciones existentes `obtenerMaxRepasos` y `contarRepasosRealizados`.

No cambia el esquema de Notion ni `localStorage`.

## Error Handling

- **Cancelación de la confirmación (Sentido 2):** `completarYEliminar` retorna sin archivar; el repaso queda completado; la actividad sigue disponible para archivarse manualmente (R2.4).
- **Fallo de la escritura remota automática:** manejado por `completarYEliminar` (mensajes existentes); el repaso completado no se pierde (R3.1, R3.2). La actividad puede reintentarse manualmente desde entregas.
- **Actividad no encontrada en el conjunto activo:** el Sentido 2 no se dispara; no hay error.
- **Regeneración concurrente:** `completarYEliminar` y `marcarRepasoCompletado` usan `regenerarRepasosSeguro`, que ya serializa las regeneraciones (R3.5).
- **Doble disparo:** la condición de último repaso solo es verdadera una vez (tras ese completado no quedan pendientes); una segunda invocación de `marcarRepasoCompletado` para una sesión ya completada retorna temprano (R3.3).

## Testing Strategy

Lógica determinista de decisión sobre el estado; se verifica con **pruebas de ejemplo** y arnés de consola, no property-based testing.

### Casos de ejemplo

- Actividad con máximo 4, se completan los repasos 1–3: al completar cada uno, `esUltimoRepasoDeActividad` es falso; no se archiva.
- Misma actividad, se completa el repaso 4 (sin pendientes restantes): la detección es verdadera; se invoca `completarYEliminar`; con confirmación afirmativa la actividad se archiva; con cancelación no se archiva y el repaso 4 queda completado.
- Actividad con máximo 1: al completar su único repaso, se dispara la detección.
- Actividad con máximo 0: nunca dispara el Sentido 2.
- Actividad con un pendiente aún no planificado/por generar: no dispara hasta que no queden pendientes ni por generar.
- Sentido 1: check en entregas archiva y elimina pendientes, conserva completados (regresión del comportamiento actual).
- Fallo remoto en el archivado automático (arnés): el repaso queda completado, mensaje de error, actividad reintetable.
- D-26 presente y ausente: en ambos el conteo de completados y la conservación funcionan.

### Verificaciones

- `node --check` de los archivos tocados.
- `git diff --stat` acotado a `js/modules/repaso.js` (y, si fuese necesario, el punto de invocación), sin cambios en `completarYEliminar` ni en el motor de planificación.

## Out of Scope

- Autocompletado de repasos perdidos (comportamiento actual intacto).
- Cambios en `completarYEliminar`, en el archivado remoto o en el Worker.
- Mapeo de repasos por tipo (D-25) y archivado de completados (D-26): etapas separadas, con las que D-27 es compatible.
- Subir el máximo de repasos o agrupar repasos del mismo día.
- Cualquier cambio en el esquema de datos de Notion o en la arquitectura Frontend → Worker → Notion.
