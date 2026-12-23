# Design Document

## Overview

D-26 da un ciclo de vida a las sesiones de repaso completadas: al dar el check, la sesión se completa y se **archiva** (sale del cronograma activo, pasa a una vista de historial), puede **restaurarse** como pendiente si fue un error, y se **elimina** automáticamente 15 días después de completarse.

La decisión central de este diseño es **cómo** se archiva, porque determina si el cambio es seguro para el motor de repasos (marcado como estable). Tras auditar el código, el diseño adopta un **archivado por marca (soft archive)**: la sesión completada permanece en `estadoRepasos.sesiones` con un indicador nuevo `archivada`, en lugar de moverse a un `localStorage` separado. El motor sigue viendo todas las completadas para sus cálculos; la interfaz las oculta del cronograma y las muestra en el historial. Esto satisface los requisitos de archivado, historial, restauración y expiración sin reescribir la lógica del motor.

## Key Decisions

### Decisión 1: Archivado por marca, no almacén separado

El requisito original sugería un `localStorage` separado para el historial. La auditoría del motor descartó esa opción como insegura:

`estadoRepasos.sesiones` con sus completadas es la fuente de verdad de la que el motor deriva, entre otros:
- `calcularFechaIdealRepaso` (referencia de espaciado: `completadoEn` del último completado de la actividad).
- `contarRepasosRealizados` y `contarSesionesActividad` (qué repaso toca).
- `construirContextoPlanificacionGlobal`: los mapas `completadasPorActividad`, `numerosCompletadosPorActividad` y el conjunto `actividadesConPrimerCompletado`, de los que dependen la cobertura R1 y el optimizador global.
- `eliminarSesionesDuplicadas` y `fusionarSesiones` (conservación del historial completado).

Sacar las completadas del estado activo rompería al menos estos ocho puntos, contradiciendo el requisito 6.1 (no alterar la planificación, el conteo ni la prevención de duplicados). Por tanto, la sesión completada **permanece** en `estadoRepasos.sesiones` y se marca con `archivada: true`. El "historial archivado" es una **vista filtrada** de esas sesiones (`estado === "completado" && archivada === true`), no un almacén físico distinto.

Esto cumple el requisito 2 (referencia de espaciado) de forma natural: el motor nunca deja de ver la completada. Y respeta el requisito 6.5 (no mezclar fuentes) porque no se crea una segunda fuente de verdad; se añade un atributo a la fuente existente.

### Decisión 2: Un único campo nuevo, `archivada`

Se añade a la sesión un campo booleano `archivada`. Ausente o `false` = sesión visible normal. `true` = completada y archivada (oculta del cronograma, visible en historial). No se añaden más campos: `completadoEn`, `bloqueId`, `fechaProgramada` y `fechaFin` ya existen y bastan para reubicar al restaurar.

### Decisión 3: La expiración borra de verdad

La eliminación tras 15 días sí elimina la sesión de `estadoRepasos.sesiones` (no solo de la vista). Es el único momento en que una completada se retira del motor, y es seguro porque a los 15 días del completado la referencia de espaciado ya cumplió su función (el siguiente repaso, si existía, ya se planificó o la actividad ya venció). La eliminación ocurre al iniciar la app, antes de la primera planificación.

### Decisión 4: Reubicación al restaurar reutiliza la lógica existente

Restaurar pone `estado: "pendiente"`, elimina `archivada` y `completadoEn`, y deja intactos `bloqueId`/`fechaProgramada`/`fechaFin`. Luego dispara una regeneración (`regenerarRepasosSeguro`). El motor, con sus reglas actuales, conserva la sesión en su bloque si sigue válido o la reasigna; no se añade lógica de reubicación nueva, se delega en el motor.

## Architecture

```mermaid
flowchart TD
    Check[Usuario da check] --> Marca[marcarRepasoCompletado]
    Marca --> C1[estado = completado, completadoEn = ahora, archivada = true]
    C1 --> Guardar[guardarSesionesRepaso]
    Guardar --> Render[render: cronograma oculta archivadas]

    Inicio[Inicio de app] --> Exp[purgarArchivadasVencidas: borra completadas archivadas con >=15 días]
    Exp --> Motor[regeneración normal]

    HistUI[Sección Historial] --> VistaFiltrada[lista estado=completado y archivada=true]
    VistaFiltrada --> Restaurar[restaurarSesionArchivada]
    Restaurar --> R1[estado = pendiente, quita archivada y completadoEn]
    R1 --> Regen[regenerarRepasosSeguro reubica o reasigna]
```

El motor de planificación **no cambia**: sigue operando sobre `estadoRepasos.sesiones` completo, incluidas las archivadas, exactamente como hoy.

## Components and Interfaces

### `marcarRepasoCompletado(id)` — modificación mínima

Tras marcar `estado = "completado"` y `completadoEn`, añadir `sesion.archivada = true` antes de `guardarSesionesRepaso()`. La lógica de rollback existente (restaurar estado anterior si el guardado falla) se amplía para también revertir `archivada`. El resto de la función (render, regeneración, manejo de errores) no cambia.

### `renderizarCronogramaRepasos()` — filtro de visualización

Al construir la lista de filas, excluir las sesiones con `archivada === true`. El cronograma solo muestra pendientes y completadas no archivadas (en la práctica, solo pendientes, porque toda completada queda archivada; las completadas antiguas de datos previos sin el flag se siguen mostrando hasta que se archiven o expiren).

### `renderizarHistorialArchivado()` — nueva función de render

Construye la lista de la nueva sección a partir de `estadoRepasos.sesiones.filter(s => s.estado === "completado" && s.archivada === true)`, ordenada por `completadoEn` descendente. Cada fila muestra actividad, materia, número de repaso y fecha de completado, más un botón "Restaurar" con `addEventListener`. Estado vacío con mensaje si no hay archivadas.

### `restaurarSesionArchivada(id)` — nueva función

- Busca la sesión archivada por id.
- Pone `estado = "pendiente"`, elimina las propiedades `archivada` y `completadoEn`.
- Llama a `guardarSesionesRepaso()`; si falla, revierte los cambios en memoria (vuelve a `completado`/`archivada`/`completadoEn`) y no deja la sesión perdida.
- En éxito, dispara `regenerarRepasosSeguro(estadoRepasos.actividades)` para que el motor reubique la sesión en su bloque original (si sigue válido) o la reasigne.
- Prevención de duplicados: delegada en `eliminarSesionesDuplicadas`/`fusionarSesiones` del motor, que ya garantizan una sola sesión por (actividad, número de repaso).

### `purgarArchivadasVencidas()` — nueva función

- Ejecutada en la inicialización, antes de la primera regeneración.
- Elimina de `estadoRepasos.sesiones` las sesiones con `estado === "completado" && archivada === true` cuya antigüedad de `completadoEn` sea ≥ 15 días, calculada con la utilidad de días de calendario local existente.
- Persiste con `guardarSesionesRepaso()`. Si el guardado falla, no corrompe el estado (se apoya en las protecciones de persistencia existentes).

### Configuración

Nueva entrada en `CONFIG_REPASOS`: `diasRetencionArchivados: 15`.

## Data Models

Sesión de repaso (campos relevantes, sin cambios salvo el nuevo flag):

- `id`, `actividadId`, `actividad`, `materia`, `numeroRepaso`
- `estado`: `"pendiente"` | `"completado"`
- `completadoEn`: ISO string (solo en completadas)
- `bloqueId`, `fechaProgramada`, `fechaFin`
- **`archivada`** (nuevo): `boolean` opcional. Ausente/`false` = visible; `true` = completada y archivada.

No cambia el esquema de Notion ni la clave de `localStorage` de sesiones. No se crea un almacén nuevo.

## Error Handling

- **Fallo al persistir el archivado** (R1.4): se revierte `estado`, `completadoEn` y `archivada` en memoria; la sesión conserva su estado anterior. Reutiliza el patrón de rollback ya presente en `marcarRepasoCompletado`.
- **Fallo al persistir la restauración** (R4.6): se revierten los cambios; la sesión permanece como completada archivada. No se pierde entre vistas porque nunca hubo dos almacenes.
- **Fallo al persistir la purga** (R5.4): las protecciones de `guardarSesionesRepaso` y `recuperacionFallida` conservan el contenido almacenado; no se corrompe.
- **Datos previos sin el flag `archivada`**: una completada antigua sin el campo se trata como no archivada (sigue visible en el cronograma) hasta que el usuario la archive de nuevo o expire; no genera error.
- **Historial dañado** (R6.6): al ser una vista filtrada del mismo array ya validado al cargar, no hay un segundo almacén que pueda dañarse de forma independiente; la robustez de `cargarSesionesRepaso` cubre el caso.

## Testing Strategy

Lógica determinista sobre transformaciones de estado acotadas; se verifica con **pruebas de ejemplo** y arnés de consola, no property-based testing (dominio de reglas fijo, no propiedades universales sobre entradas generadas).

### Casos de ejemplo

- Completar un repaso → queda `estado: "completado"`, `archivada: true`, `completadoEn` fijado; desaparece del cronograma; aparece en historial.
- Referencia de espaciado: tras archivar el Repaso 1, calcular el Repaso 2 usa el `completadoEn` del Repaso 1 archivado (no se rompe la curva).
- Conteo: `contarRepasosRealizados` sigue contando las archivadas (siguen en el array).
- Restaurar con bloque vigente y libre → vuelve a `pendiente` en su bloque original; sale del historial.
- Restaurar con bloque pasado/ocupado → vuelve a `pendiente` y el motor la reasigna; sin duplicados.
- Purga: una completada archivada con `completadoEn` de hace 15 días o más se elimina al iniciar; una de hace 14 días permanece.
- Fallo de `localStorage` en archivar/restaurar/purgar (arnés con parche de `Storage.prototype.setItem`): el estado se conserva sin pérdida ni corrupción.
- Regresión: entregas, semáforo, disponibilidad y planificación sin cambios observables.

### Verificaciones

- `node --check js/modules/repaso.js` y del archivo de UI tocado.
- `git diff --stat` acotado a los archivos previstos (`js/modules/repaso.js`, la UI del cronograma/historial en `index.html` y el módulo de render correspondiente).

## Out of Scope

- Sincronización entregas ↔ repasos (etapa D separada).
- Autocompletado de repasos perdidos (se mantiene el comportamiento actual).
- Mapeo de repasos por tipo (D-25, etapa separada).
- Subir el máximo de repasos o agrupar repasos del mismo día.
- Cualquier cambio en Worker, Notion, CORS o esquema de datos remoto.
- Mover el historial a un almacenamiento físico separado: se descartó por seguridad del motor.
