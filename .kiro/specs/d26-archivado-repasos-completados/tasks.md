# Implementation Plan: D-26 Archivado de repasos completados

## Overview

Implementa el ciclo de vida de las sesiones completadas mediante archivado por marca (`archivada: true`), vista de historial, restauración como pendiente con reubicación delegada al motor, y purga a los 15 días, según requirements.md y design.md. El motor de planificación no se modifica: las sesiones archivadas permanecen en `estadoRepasos.sesiones` y el motor las sigue viendo para la curva del olvido, el conteo y el optimizador. El alcance se limita a `js/modules/repaso.js` (motor y render de cronograma/historial), `index.html` (sección de historial) y, si corresponde, su CSS. No se crea un almacén separado, no se toca Notion/Worker, no se añaden dependencias. Sin commits ni push como parte de las tareas.

## Tasks

- [ ] 1. Añadir configuración de retención
  - En `CONFIG_REPASOS` de `js/modules/repaso.js`, añadir `diasRetencionArchivados: 15`.
  - No modificar `intervalos`, `maximoRepasos` ni otras entradas existentes.
  - _Requirements: 5.1, 6.4_

- [ ] 2. Marcar como archivada al completar
  - En `marcarRepasoCompletado`, tras fijar `estado = "completado"` y `completadoEn`, establecer `sesion.archivada = true` antes de `guardarSesionesRepaso()`.
  - Ampliar el rollback existente (cuando el guardado falla) para revertir también `archivada` a su valor previo (ausente o el que tuviera).
  - No cambiar el resto del flujo (render, regeneración, manejo de errores).
  - _Requirements: 1.1, 1.3, 1.4_

- [ ] 3. Ocultar las sesiones archivadas del cronograma
  - En `renderizarCronogramaRepasos`, excluir de la lista renderizada las sesiones con `archivada === true`.
  - No alterar el orden ni el resto de la construcción de filas de las sesiones visibles.
  - _Requirements: 1.2_

- [ ] 4. Función de purga de archivadas vencidas
  - Añadir `purgarArchivadasVencidas()` en `js/modules/repaso.js` que elimine de `estadoRepasos.sesiones` las sesiones con `estado === "completado"` y `archivada === true` cuya antigüedad de `completadoEn` sea mayor o igual a `CONFIG_REPASOS.diasRetencionArchivados`, usando la utilidad de días de calendario local existente.
  - Persistir con `guardarSesionesRepaso()`; ante fallo, no corromper el estado (apoyarse en las protecciones existentes y en `recuperacionFallida`).
  - Invocarla en `inicializarRepasos`, después de cargar las sesiones y antes del render/regeneración inicial.
  - _Requirements: 5.1, 5.2, 5.3, 5.4_

- [ ] 5. Sección de historial archivado en el HTML
  - En `index.html`, añadir una sección de historial archivado con su tabla o lista (actividad, materia, número de repaso, fecha de completado, acción restaurar) y un contenedor con id para el cuerpo y para el mensaje de estado vacío.
  - No modificar las secciones existentes de entregas, semáforo, disponibilidad ni registro.
  - _Requirements: 3.1, 3.3_

- [ ] 6. Render del historial archivado
  - Añadir `renderizarHistorialArchivado()` en `js/modules/repaso.js` que liste `estadoRepasos.sesiones.filter(s => s.estado === "completado" && s.archivada === true)` ordenadas por `completadoEn` descendente.
  - Cada fila muestra actividad, materia, número de repaso y fecha de completado, con un botón "Restaurar" registrado mediante `addEventListener`.
  - Mostrar mensaje de estado vacío cuando no haya archivadas.
  - Invocar este render donde se renderiza el cronograma y tras archivar/restaurar/purgar, para mantener la vista sincronizada.
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [ ] 7. Restaurar una sesión archivada
  - Añadir `restaurarSesionArchivada(id)` en `js/modules/repaso.js`: localizar la sesión archivada, poner `estado = "pendiente"` y eliminar las propiedades `archivada` y `completadoEn`.
  - Llamar a `guardarSesionesRepaso()`; si falla, revertir en memoria (volver a `completado`, `archivada: true`, `completadoEn` anterior) y no dejar la sesión perdida.
  - En éxito, disparar `regenerarRepasosSeguro(estadoRepasos.actividades)` para reubicar en el bloque original si sigue válido o reasignar con la lógica normal; la prevención de duplicados queda delegada en `fusionarSesiones`/`eliminarSesionesDuplicadas`.
  - Exponer la función para el botón de la UI del historial.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

- [ ]* 8. Estilos de la sección de historial
  - En el CSS correspondiente, añadir estilos mínimos para la sección de historial archivado coherentes con las tablas existentes, sin alterar estilos de otras secciones.
  - _Requirements: 3.1_

- [ ] 9. Verificación integral
  - Ejecutar `node --check js/modules/repaso.js` sin errores de sintaxis.
  - Con arnés de consola (y parche reversible de `Storage.prototype.setItem` para los casos de fallo), verificar los casos del diseño: completar archiva y oculta del cronograma; la referencia de espaciado del siguiente repaso sigue usando el `completadoEn` de la archivada; `contarRepasosRealizados` sigue contando las archivadas; restaurar con bloque vigente reubica y con bloque pasado reasigna sin duplicados; purga elimina las de ≥15 días y conserva las de 14; fallos de persistencia no corrompen ni pierden datos.
  - Confirmar que entregas, semáforo, disponibilidad y planificación no cambian su comportamiento.
  - Confirmar con `git diff --stat` que solo cambian los archivos previstos.
  - _Requirements: 1.1, 1.2, 1.4, 2.1, 2.2, 2.3, 2.4, 3.3, 4.1, 4.2, 4.3, 4.5, 4.6, 5.1, 5.3, 6.1, 6.2, 6.3_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "5"] },
    { "id": 1, "tasks": ["2", "3", "4"] },
    { "id": 2, "tasks": ["6"] },
    { "id": 3, "tasks": ["7", "8"] },
    { "id": 4, "tasks": ["9"] }
  ]
}
```

## Notes

- La tarea 1 (config) y la 5 (HTML) son independientes y pueden ir primero.
- La purga (4) necesita la config (1); el archivado (2) y el ocultamiento (3) son el núcleo del flujo de completar.
- El render del historial (6) necesita que exista la sección HTML (5) y que el flag `archivada` ya se escriba (2).
- La restauración (7) necesita el render del historial (6) para su botón.
- La tarea 8 es opcional (estilos).
- La tarea 9 integra y verifica todo.
- Preservar el estilo del archivo (una expresión por línea; sin reformatear código adyacente). El motor de planificación no se modifica.
