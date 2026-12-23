# Requirements Document

## Introduction

Esta etapa (D-25) hace que el esquema de repasos `auto` determine el número de repasos **según el tipo de actividad**, cumpliendo lo que la interfaz ya promete ("Automático — según tipo de evaluación"). Hoy esa promesa no se cumple: `obtenerMaxRepasos` en `js/modules/repaso.js` devuelve siempre el máximo (4) para `auto`, sin mirar el tipo. Además, se limpian las etiquetas del campo de importancia en el formulario de registro, que hoy mezclan importancia con tipo de actividad (p. ej. "Alta (Parciales / Exposiciones)") y generan un sesgo al asociar prioridad con un tipo concreto.

El cambio es acotado y conservador: no modifica la curva del olvido (`CONFIG_REPASOS.intervalos`), no sube el máximo de repasos, no toca el optimizador de planificación ni el Worker ni el esquema de Notion. Mantiene la arquitectura existente (JavaScript clásico, sin módulos, sin dependencias nuevas) y preserva el comportamiento de los esquemas explícitos (`0`, `1`, `2`, `4`).

El mapeo acordado para `auto` es: Parcial → 4, Exposición → 4, Taller → 2, Lectura → 2, y un valor por defecto para cualquier otro tipo (incluido el fallback `"Tarea"` que puede llegar desde Notion).

## Glossary

- **Motor de repasos**: conjunto de funciones de `js/modules/repaso.js` que planifican y mantienen las sesiones de repaso.
- **Esquema de repaso**: valor del campo `esquemaRepaso` de una actividad. Valores posibles: `"auto"`, `"4"`, `"2"`, `"1"`, `"0"` (o ausente, equivalente a `"auto"`).
- **Tipo de actividad**: valor del campo `tipo` de una actividad, proveniente de la propiedad `Tipo` de Notion. Valores de la interfaz: `"Taller"`, `"Parcial"`, `"Lectura"`, `"Exposición"`. Puede llegar `"Tarea"` como valor por defecto desde el servicio de datos, u otro valor no listado.
- **Máximo de repasos**: número entero (0, 1, 2 o 4) que devuelve la función `obtenerMaxRepasos` y que limita cuántas sesiones de repaso genera el motor para una actividad.
- **Mapeo por tipo**: correspondencia entre tipo de actividad y número de repasos, aplicada solo cuando el esquema es `auto`.
- **Valor por defecto del mapeo**: número de repasos que `auto` asigna a un tipo que no está en el mapeo.
- **Campo de importancia**: campo `importancia` del formulario de registro de actividad, con valores `"Alta"`, `"Media"`, `"Baja"`.

## Requirements

### Requirement 1: Mapeo de repasos por tipo en modo automático

**User Story:** Como estudiante que registra una actividad con esquema `auto`, quiero que el número de repasos dependa del tipo de actividad, para que parciales y exposiciones reciban más repasos que talleres y lecturas sin que yo lo configure manualmente.

#### Acceptance Criteria

1. WHERE el esquema de repaso de una actividad es `auto` o está ausente, WHEN el motor de repasos determina el máximo de repasos, THE motor de repasos SHALL devolver 4 si el tipo de actividad es `Parcial`.
2. WHERE el esquema de repaso de una actividad es `auto` o está ausente, WHEN el motor de repasos determina el máximo de repasos, THE motor de repasos SHALL devolver 4 si el tipo de actividad es `Exposición`.
3. WHERE el esquema de repaso de una actividad es `auto` o está ausente, WHEN el motor de repasos determina el máximo de repasos, THE motor de repasos SHALL devolver 2 si el tipo de actividad es `Taller`.
4. WHERE el esquema de repaso de una actividad es `auto` o está ausente, WHEN el motor de repasos determina el máximo de repasos, THE motor de repasos SHALL devolver 2 si el tipo de actividad es `Lectura`.
5. WHERE el esquema de repaso de una actividad es `auto` o está ausente, IF el tipo de actividad no corresponde a `Parcial`, `Exposición`, `Taller` ni `Lectura`, THEN THE motor de repasos SHALL devolver el valor por defecto del mapeo igual a 2.
6. WHERE el esquema de repaso de una actividad es `auto` o está ausente, THE motor de repasos SHALL comparar el tipo de actividad sin distinguir mayúsculas, minúsculas ni espacios iniciales o finales.

### Requirement 2: Respeto de los esquemas explícitos

**User Story:** Como estudiante que elige un esquema explícito, quiero que mi elección se respete tal cual, para mantener el control cuando no uso el modo automático.

#### Acceptance Criteria

1. WHEN el esquema de repaso de una actividad es `"4"`, THE motor de repasos SHALL devolver 4 independientemente del tipo de actividad.
2. WHEN el esquema de repaso de una actividad es `"2"`, THE motor de repasos SHALL devolver 2 independientemente del tipo de actividad.
3. WHEN el esquema de repaso de una actividad es `"1"`, THE motor de repasos SHALL devolver 1 independientemente del tipo de actividad.
4. WHEN el esquema de repaso de una actividad es `"0"`, THE motor de repasos SHALL devolver 0 independientemente del tipo de actividad.
5. IF el esquema de repaso es un valor no reconocido distinto de `auto`, de vacío y de los valores explícitos `0`, `1`, `2`, `4`, THEN THE motor de repasos SHALL aplicar el mismo comportamiento que para `auto`.

### Requirement 3: Compatibilidad de la firma de determinación de repasos

**User Story:** Como desarrollador que mantiene el motor, quiero que la determinación del máximo de repasos reciba el tipo de actividad sin romper las llamadas existentes, para que el cambio sea compatible con el código actual.

#### Acceptance Criteria

1. THE motor de repasos SHALL determinar el máximo de repasos a partir del esquema de repaso y del tipo de actividad de la misma actividad.
2. IF el tipo de actividad no se proporciona al determinar el máximo de repasos, THEN THE motor de repasos SHALL tratar el esquema `auto` con el valor por defecto del mapeo igual a 2.
3. WHEN se determina el máximo de repasos para cualquier actividad, THE motor de repasos SHALL seguir devolviendo únicamente uno de los valores 0, 1, 2 o 4.
4. THE motor de repasos SHALL conservar sin cambios la curva del olvido definida en la configuración de intervalos y el valor del máximo global de repasos.

### Requirement 4: Etiquetas de importancia sin sesgo de tipo

**User Story:** Como estudiante que registra una actividad, quiero que las etiquetas de importancia describan solo importancia y no tipos de actividad, para elegir la prioridad sin sesgos.

#### Acceptance Criteria

1. THE formulario de registro de actividad SHALL presentar la opción de importancia `Alta` sin asociarla a ningún tipo de actividad en su etiqueta.
2. THE formulario de registro de actividad SHALL presentar la opción de importancia `Media` sin asociarla a ningún tipo de actividad en su etiqueta.
3. THE formulario de registro de actividad SHALL presentar la opción de importancia `Baja` sin asociarla a ningún tipo de actividad en su etiqueta.
4. THE formulario de registro de actividad SHALL conservar los valores enviados `Alta`, `Media` y `Baja` sin cambios, de modo que el cálculo de prioridad existente siga funcionando igual.

### Requirement 5: Ausencia de regresiones

**User Story:** Como estudiante, quiero que el ajuste del modo automático no cambie el comportamiento del resto del sistema, para evitar regresiones.

#### Acceptance Criteria

1. THE motor de repasos SHALL conservar sin cambios el comportamiento del esquema `"0"` como actividad sin repasos.
2. WHEN una actividad ya tiene sesiones de repaso generadas, THE motor de repasos SHALL seguir aplicando las reglas existentes de planificación, fusión, limpieza y conservación del historial completado sin alteraciones derivadas de este cambio.
3. THE sistema SHALL mantener la representación y el almacenamiento de las actividades y sesiones sin introducir campos nuevos ni cambiar el esquema de datos de Notion.
4. THE sistema SHALL mantener la arquitectura existente sin incorporar dependencias, módulos ni archivos nuevos para este cambio.
