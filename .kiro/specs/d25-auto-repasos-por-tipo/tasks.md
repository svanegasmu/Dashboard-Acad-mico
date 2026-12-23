# Implementation Plan: D-25 Auto repasos por tipo

## Overview

Implementa el mapeo tipo→repasos para el esquema `auto` y limpia las etiquetas de importancia, según requirements.md y design.md. Alcance limitado a `js/modules/repaso.js` (función `obtenerMaxRepasos`, configuración `CONFIG_REPASOS` y las llamadas internas que deben pasar el tipo) y `index.html` (solo etiquetas de las opciones de importancia). No se modifica la curva del olvido, el máximo global, el optimizador, el Worker ni el esquema de Notion. No se crean archivos ni dependencias nuevas. Sin commits ni push como parte de las tareas.

## Tasks

- [ ] 1. Añadir la tabla de mapeo a `CONFIG_REPASOS`
  - En `js/modules/repaso.js`, dentro del objeto `CONFIG_REPASOS`, añadir `reposPorTipoAuto` con las claves normalizadas `parcial: 4`, `exposición: 4`, `exposicion: 4`, `taller: 2`, `lectura: 2`, y `reposPorTipoAutoPorDefecto: 2`.
  - No modificar `intervalos`, `maximoRepasos`, `pesoImportancia` ni ninguna otra entrada existente.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 3.4, 5.3_

- [ ] 2. Ampliar `obtenerMaxRepasos` para aceptar el tipo
  - Cambiar la firma a `obtenerMaxRepasos(esquema, tipo)`, con `tipo` opcional.
  - Conservar la rama de esquemas explícitos (`0`, `1`, `2`, `4`) sin cambios: devuelven ese número ignorando el tipo.
  - Para esquema `""`/`auto`/no reconocido: normalizar el tipo con `String(tipo ?? "").trim().toLowerCase()` y leer `CONFIG_REPASOS.reposPorTipoAuto[tipoNormalizado]`; si no existe, usar `CONFIG_REPASOS.reposPorTipoAutoPorDefecto`.
  - Mantener que el retorno siempre sea uno de {0, 1, 2, 4}.
  - Actualizar el comentario/JSDoc de la función para reflejar el nuevo parámetro y el mapeo.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3_

- [ ] 3. Pasar el tipo en todas las llamadas internas a `obtenerMaxRepasos`
  - En `js/modules/repaso.js`, actualizar cada llamada `obtenerMaxRepasos(actividad.esquemaRepaso)` a `obtenerMaxRepasos(actividad.esquemaRepaso, actividad.tipo)`.
  - Cubrir las ubicaciones en `prepararActividades`, `construirUltimaPlanificacion`, `construirContextoPlanificacionGlobal`, `resolverPlanificacionGlobal` (cálculos de planificación global), `limpiarSesionesInvalidas` y cualquier otra llamada existente a la función.
  - No cambiar la lógica alrededor de cada llamada; solo añadir el segundo argumento.
  - _Requirements: 3.1, 5.2_

- [ ] 4. Limpiar las etiquetas de importancia en el formulario
  - En `index.html`, reescribir los textos visibles de las opciones de `importancia` para describir solo el nivel (Alta, Media, Baja) sin mención a tipos de actividad.
  - No cambiar los atributos `value="Alta"`, `value="Media"`, `value="Baja"` ni el `id`/estructura del `select`.
  - _Requirements: 4.1, 4.2, 4.3, 4.4_

- [ ] 5. Verificar el cambio contra la tabla de decisión
  - Ejecutar `node --check js/modules/repaso.js` y confirmar que no hay errores de sintaxis.
  - Verificar con un arnés temporal fuera del proyecto (o en consola) la tabla de decisión completa del diseño: los 15 casos esquema×tipo deben devolver el valor esperado, incluyendo `Exposición` con y sin tilde, tipo vacío/ausente, esquema con espacios/mayúsculas, y esquemas explícitos que ignoran el tipo.
  - Confirmar por búsqueda textual que no quedan llamadas `obtenerMaxRepasos(` con un solo argumento en `js/modules/repaso.js`.
  - Confirmar que los `value` de importancia en `index.html` no cambiaron y que `git diff --stat` solo muestra `js/modules/repaso.js` e `index.html`.
  - _Requirements: 1.6, 2.5, 3.3, 4.4, 5.1, 5.2, 5.3, 5.4_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3", "4"] },
    { "id": 3, "tasks": ["5"] }
  ]
}
```

## Notes

- La tarea 1 debe ir antes de la 2 porque `obtenerMaxRepasos` lee la tabla de `CONFIG_REPASOS`.
- Las tareas 3 y 4 son independientes entre sí y pueden hacerse en cualquier orden tras la 2.
- La tarea 5 es la verificación final e integra todo.
- Preservar el estilo del archivo (una expresión por línea; sin reformatear código adyacente).
