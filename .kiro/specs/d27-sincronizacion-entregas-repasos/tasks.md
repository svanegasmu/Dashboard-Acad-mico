# Implementation Plan: D-27 Sincronización entregas ↔ repasos

## Overview

Implementa la sincronización bidireccional entre entregas y repasos según requirements.md y design.md. El Sentido 1 (check en entregas cierra la actividad y sus repasos) ya existe en `completarYEliminar` y solo se verifica como regresión. El Sentido 2 (completar el último repaso archiva la actividad, con confirmación) se implementa dentro de `marcarRepasoCompletado` en `js/modules/repaso.js`, detectando el último repaso y delegando el cierre en `completarYEliminar`, que ya contiene la confirmación, la escritura remota, la invalidación de pendientes y el manejo de errores. No se modifica `completarYEliminar`, ni el motor de planificación, ni el Worker, ni el esquema de Notion. No se añaden dependencias ni archivos. D-27 es independiente de D-25 y D-26. Sin commits ni push como parte de las tareas.

## Tasks

- [ ] 1. Función de detección del último repaso
  - Añadir en `js/modules/repaso.js` una función auxiliar pura `esUltimoRepasoDeActividad(actividadId)` que devuelva booleano a partir del estado actual.
  - La función obtiene la actividad desde `estadoRepasos.actividades` por `actividadId`; si no existe, devuelve `false`.
  - Calcula `maxRepasos` con `obtenerMaxRepasos` (pasando `esquemaRepaso` y, si la firma lo admite, `tipo`), `completadas` con `contarRepasosRealizados(actividadId)`, y `pendientes` como el número de sesiones de esa actividad con estado `"pendiente"`.
  - Devuelve `true` solo si `maxRepasos >= 1`, `completadas >= maxRepasos` y `pendientes === 0`; en cualquier otro caso `false` (incluido `maxRepasos === 0`).
  - _Requirements: 2.1, 2.5, 2.6_

- [ ] 2. Disparar el cierre de la actividad tras completar el último repaso
  - En `marcarRepasoCompletado`, después del bloque actual que completa, persiste, renderiza y ejecuta `regenerarRepasosSeguro`, y solo si no hubo error de guardado ni de generación, evaluar `esUltimoRepasoDeActividad(actividadId)` para la sesión recién completada.
  - Si es el último repaso, obtener el nombre de la actividad desde `estadoRepasos.actividades` e invocar `await completarYEliminar(actividadId, nombreActividad)`.
  - La detección y el archivado se realizan después de la regeneración, para no dejar un pendiente huérfano por un repaso recién planificado.
  - No revertir el repaso ya completado si el usuario cancela la confirmación de `completarYEliminar` o si el archivado remoto falla.
  - _Requirements: 2.2, 2.3, 2.4, 2.7, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4_

- [ ] 3. Verificar el Sentido 1 como regresión
  - Confirmar por inspección que el flujo del check de entregas (`completarYEliminar`) sigue archivando la actividad, eliminando las sesiones pendientes de esa actividad, conservando las completadas, usando el ledger D-21.2 ante fallo de persistencia y regenerando, sin cambios de código en esa función.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [ ] 4. Verificación integral
  - Ejecutar `node --check js/modules/repaso.js` sin errores de sintaxis.
  - Con arnés de consola (y parche reversible de `Storage.prototype.setItem` para los casos de fallo), verificar los casos del diseño: completar repasos intermedios no archiva; completar el último repaso dispara la confirmación; confirmar archiva la actividad; cancelar conserva el repaso completado y no archiva; máximo 0 nunca dispara; actividad con pendiente por generar no dispara hasta que no queden pendientes; fallo remoto conserva el repaso completado y permite reintento manual; funcionamiento con D-26 presente y ausente.
  - Confirmar que `completarYEliminar`, el motor de planificación y el Sentido 1 no cambiaron su comportamiento.
  - Confirmar con `git diff --stat` que solo cambia `js/modules/repaso.js`.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 3.1, 3.2, 3.3, 3.5, 4.1, 4.2, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3"] },
    { "id": 3, "tasks": ["4"] }
  ]
}
```

## Notes

- La tarea 1 (detección) debe ir antes de la 2 (disparo), que la usa.
- La tarea 3 es verificación de no regresión del Sentido 1; no implica cambios de código.
- La tarea 4 integra y verifica todo.
- El Sentido 2 reutiliza `completarYEliminar` sin modificarla; su `confirm` interno es la confirmación exigida por los requisitos.
- Preservar el estilo del archivo (una expresión por línea; sin reformatear código adyacente). El motor de planificación no se modifica.
