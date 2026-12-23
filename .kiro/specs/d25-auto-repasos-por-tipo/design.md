# Design Document

## Overview

D-25 hace que el esquema `auto` determine el número de repasos según el tipo de actividad. El cambio se concentra en una sola función del motor (`obtenerMaxRepasos` en `js/modules/repaso.js`) y en las etiquetas de dos campos del formulario de registro en `index.html`. No se modifica la curva del olvido, el máximo global, el optimizador de planificación, el Worker ni el esquema de Notion.

La función `obtenerMaxRepasos` hoy recibe solo el esquema. El cambio amplía su firma para recibir también el tipo de actividad, con el tipo como segundo parámetro opcional, de modo que las llamadas que no lo pasen sigan siendo válidas (degradan al valor por defecto del mapeo). Todas las llamadas internas del motor pasan a entregar también `actividad.tipo`.

## Key Decisions

- **Ampliar la firma en lugar de crear una función nueva.** `obtenerMaxRepasos` ya es el único punto de verdad para el máximo de repasos y está listado como función sensible del motor. Reutilizarlo evita duplicar lógica y mantener dos fuentes de verdad. El segundo parámetro es opcional para no romper ninguna llamada.
- **Tipo como parámetro, no lectura global.** La función permanece pura (sin leer estado global), recibiendo el tipo explícitamente. Esto conserva su testeabilidad y evita acoplarla a `estadoRepasos`.
- **Mapeo en `CONFIG_REPASOS`.** La tabla tipo→repasos y su valor por defecto viven en `CONFIG_REPASOS`, junto a `pesoImportancia` e `intervalos`, para mantener toda la configuración del motor en un solo lugar visible y editable.
- **Valor por defecto del mapeo = 2.** Un tipo no listado (incluido el fallback `"Tarea"` de Notion) recibe 2 repasos en modo `auto`, coherente con Taller y Lectura.
- **Normalización del tipo igual que la del esquema.** Se compara en minúsculas y recortado, reutilizando el mismo patrón `String(x ?? "").trim().toLowerCase()` ya presente en la función.
- **Solo etiquetas en el formulario.** Los valores enviados (`Alta`, `Media`, `Baja`) no cambian; solo se editan los textos visibles para quitar la mención a tipos.

## Architecture

El flujo afectado es la determinación del máximo de repasos dentro del motor:

```mermaid
flowchart TD
    A[prepararActividades] -->|actividad con tipo y esquemaRepaso| B[obtenerMaxRepasos esquema, tipo]
    B -->|esquema explícito 0/1/2/4| C[devuelve ese número]
    B -->|esquema auto o vacío o desconocido| D[mapeo por tipo]
    D -->|Parcial / Exposición| E[4]
    D -->|Taller / Lectura| F[2]
    D -->|otro tipo o sin tipo| G[2 por defecto]
```

Las funciones del motor que llaman a `obtenerMaxRepasos` (en `prepararActividades`, `construirUltimaPlanificacion`, `construirContextoPlanificacionGlobal`, `resolverPlanificacionGlobal`, `limpiarSesionesInvalidas`, y los cálculos de planificación global) operan siempre sobre un objeto `actividad` que ya contiene `tipo` y `esquemaRepaso`. Cada llamada pasa a entregar ambos.

## Components and Interfaces

### `obtenerMaxRepasos(esquema, tipo)` — `js/modules/repaso.js`

- **Entrada:** `esquema` (string | undefined), `tipo` (string | undefined, nuevo, opcional).
- **Salida:** número entre {0, 1, 2, 4}.
- **Contrato:**
  - Si `esquema` normalizado es `"0"`, `"1"`, `"2"` o `"4"`: devuelve ese número (ignora el tipo).
  - Si `esquema` normalizado es `""` o `"auto"`, o cualquier otro valor no reconocido: aplica el mapeo por tipo.
  - Mapeo por tipo (tipo normalizado): `parcial` → 4, `exposición`/`exposicion` → 4, `taller` → 2, `lectura` → 2, cualquier otro o ausente → 2.

### Tabla auxiliar del mapeo

Una nueva entrada en el bloque de configuración `CONFIG_REPASOS` (junto a `pesoImportancia` e `intervalos`, por coherencia y visibilidad) asocia el tipo normalizado con el número de repasos. Para cubrir `"Exposición"` con y sin tilde, el mapeo incluye ambas claves normalizadas. Se añade también un valor por defecto explícito en `CONFIG_REPASOS` para los tipos no listados.

Forma prevista:

```
reposPorTipoAuto: {
    parcial: 4,
    exposición: 4,
    exposicion: 4,
    taller: 2,
    lectura: 2
},
reposPorTipoAutoPorDefecto: 2
```

`obtenerMaxRepasos` lee de esta tabla; no define el mapeo en su cuerpo.

### Formulario de registro — `index.html`

- Campo `importancia`: etiquetas de las tres opciones reescritas para describir solo el nivel, sin paréntesis con tipos.
- Los atributos `value="Alta"`, `value="Media"`, `value="Baja"` permanecen idénticos.

## Data Models

No se introducen campos ni estructuras nuevas. Se usan los campos existentes del objeto `actividad`:

- `esquemaRepaso`: string con el esquema elegido.
- `tipo`: string con el tipo de actividad, proveniente de la propiedad `Tipo` de Notion (con fallback `"Tarea"` en el servicio de datos).

El esquema de almacenamiento de Notion y de `localStorage` no cambia.

## Error Handling

- **Esquema nulo o indefinido:** ya contemplado; se normaliza a `""` y se trata como `auto`.
- **Tipo nulo, indefinido o vacío:** se normaliza a `""`; el mapeo devuelve el valor por defecto (2).
- **Tipo con mayúsculas/espacios/acentos:** la normalización (minúsculas y recorte) y las claves duplicadas para acento resuelven las variantes esperadas; cualquier variante no prevista cae en el valor por defecto (2), que es seguro.
- **Valor de esquema no reconocido:** se trata como `auto` (comportamiento preexistente preservado).

## Testing Strategy

El cambio es lógica pura determinista en una función con dominio finito y pequeño (combinaciones de esquema × tipo). Se verifica con **pruebas de ejemplo** que cubren toda la tabla de decisión, más una verificación de no regresión y de sintaxis. No aplica property-based testing: el dominio es enumerable y las reglas son una tabla fija, no una propiedad universal sobre entradas generadas.

### Casos de ejemplo (tabla de decisión completa)

| esquema | tipo | esperado |
|---|---|---|
| `auto` | `Parcial` | 4 |
| `auto` | `Exposición` | 4 |
| `auto` | `Exposicion` (sin tilde) | 4 |
| `auto` | `Taller` | 2 |
| `auto` | `Lectura` | 2 |
| `auto` | `Tarea` | 2 |
| `auto` | `` (vacío) | 2 |
| `auto` | ausente | 2 |
| `` (vacío) | `Parcial` | 4 |
| `  AUTO  ` | ` parcial ` | 4 |
| `4` | `Lectura` | 4 |
| `2` | `Parcial` | 2 |
| `1` | `Exposición` | 1 |
| `0` | `Parcial` | 0 |
| `desconocido` | `Taller` | 2 |

### Verificaciones adicionales

- `node --check js/modules/repaso.js` y revisión de `index.html` sin romper el marcado.
- Confirmar que todas las llamadas a `obtenerMaxRepasos` pasan el tipo y que ninguna otra función del motor cambió.
- Confirmar que los valores `value` de importancia en el formulario no cambiaron.

## Out of Scope

- Subir el máximo de repasos por encima de 4 o modificar `CONFIG_REPASOS.intervalos`.
- Agrupar repasos consecutivos en bloques del mismo día (cambio del optimizador).
- Cualquier cambio en el Worker, Notion, CORS o esquema de datos.
- Archivado temporal de sesiones completadas (etapa separada).
- Sincronización entregas ↔ repasos (etapa separada).
- Autocompletado de repasos perdidos (se mantiene el comportamiento actual).
