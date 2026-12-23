# Requirements Document

## Introduction

Esta etapa (D-26) introduce un ciclo de vida para las sesiones de repaso completadas. Hoy, al marcar un repaso como completado, la sesión permanece indefinidamente en el cronograma de repasos y en `localStorage`, acumulándose sin límite y ensuciando la vista. D-26 hace que una sesión, al recibir el check de completada, se **archive de inmediato** en un almacén separado y salga del cronograma activo. El historial archivado es accesible en una sección aparte, de solo lectura, con la posibilidad de **restaurar** una sesión que se marcó por error, y con **eliminación automática** de las sesiones archivadas transcurrido un periodo fijo.

El propósito de la restauración es revertir un error del usuario: una sesión restaurada vuelve al cronograma como **pendiente** (no como completada), reubicada preferentemente en su bloque original si este sigue libre y vigente; si no, el motor la reasigna con su lógica normal.

El diseño debe preservar el motor de repasos, marcado como funcionalmente estable: la prioridad de repasos, el orden Repaso 1 → 2 → 3 → 4, la reasignación segura de bloques, la protección frente a regeneraciones concurrentes y, de forma destacada, el cálculo de la fecha ideal del siguiente repaso a partir del repaso anterior completado. Al sacar la sesión completada del estado activo del motor, este documento exige que la referencia temporal que el motor usa para espaciar el siguiente repaso de la misma actividad no se pierda.

El cambio no modifica el Worker, Notion, el esquema de datos remoto, ni introduce dependencias, módulos o frameworks. Puede introducir un almacén local adicional en `localStorage` dedicado al historial archivado, justificado porque es un almacén de solo lectura y restauración, separado de la fuente de verdad de planificación.

## Glossary

- **Motor de repasos**: funciones de `js/modules/repaso.js` que planifican y mantienen las sesiones de repaso.
- **Sesión de repaso**: registro de un repaso con, al menos, identificador, actividad asociada, número de repaso, estado, fechas de bloque (`fechaProgramada`, `fechaFin`), identificador de bloque (`bloqueId`) y, cuando aplica, `completadoEn`.
- **Sesión activa**: sesión presente en `estadoRepasos.sesiones`, visible en el cronograma y considerada por el motor.
- **Sesión completada**: sesión cuyo estado es `"completado"`, con marca temporal `completadoEn`.
- **Historial archivado**: almacén separado en `localStorage` que contiene las sesiones completadas que fueron archivadas y retiradas del estado activo.
- **Archivar una sesión**: mover una sesión completada desde el estado activo al historial archivado, de modo que deje de aparecer en el cronograma activo.
- **Restaurar una sesión**: devolver una sesión desde el historial archivado al estado activo como sesión pendiente, reubicándola.
- **Reubicación**: proceso por el que una sesión restaurada recupera su bloque original si sigue libre y vigente, o es reasignada por la lógica normal del motor en caso contrario.
- **Referencia de espaciado**: marca temporal del último repaso completado de una actividad que el motor usa para calcular la fecha ideal del siguiente repaso (curva del olvido).
- **Periodo de retención**: número de días tras el cual una sesión archivada se elimina definitivamente del historial archivado. Valor acordado: 15 días.
- **Bloque vigente**: bloque cuya franja temporal aún no ha pasado respecto al momento actual.

## Requirements

### Requirement 1: Archivado inmediato al completar

**User Story:** Como estudiante, quiero que un repaso desaparezca del cronograma en cuanto lo marco como completado, para mantener la vista limpia sin una lista creciente de completados.

#### Acceptance Criteria

1. WHEN el usuario marca una sesión como completada, THE motor de repasos SHALL registrar la marca temporal de completado y mover esa sesión al historial archivado.
2. WHEN una sesión es archivada, THE motor de repasos SHALL retirarla del estado activo de sesiones de modo que no aparezca en el cronograma de repasos.
3. WHEN una sesión es archivada, THE historial archivado SHALL conservar todos los datos de la sesión necesarios para restaurarla, incluidos actividad asociada, número de repaso, `bloqueId`, `fechaProgramada`, `fechaFin` y la marca temporal de completado.
4. IF la persistencia del archivado no puede completarse, THEN THE motor de repasos SHALL conservar el estado anterior sin perder la sesión ni dejarla en un estado inconsistente, de forma coherente con las protecciones de persistencia existentes.

### Requirement 2: Preservación de la referencia de espaciado

**User Story:** Como estudiante, quiero que el siguiente repaso de una actividad se siga calculando correctamente aunque el repaso anterior ya se haya archivado, para que la curva del olvido no se rompa.

#### Acceptance Criteria

1. WHEN el motor calcula la fecha ideal del siguiente repaso de una actividad, THE motor de repasos SHALL usar como referencia de espaciado la marca temporal del último repaso completado de esa actividad aunque dicho repaso esté archivado.
2. THE motor de repasos SHALL conservar la referencia de espaciado por actividad sin depender de que la sesión completada permanezca visible en el estado activo.
3. WHILE una actividad tiene al menos un repaso archivado, THE motor de repasos SHALL seguir generando los repasos restantes respetando el orden Repaso 1 → Repaso 2 → Repaso 3 → Repaso 4 y el máximo de repasos de la actividad.
4. THE motor de repasos SHALL conservar sin cambios los intervalos de la curva del olvido y el máximo global de repasos.

### Requirement 3: Sección de historial archivado

**User Story:** Como estudiante, quiero una sección donde ver mis repasos archivados, para consultarlos y, si fue un error, restaurarlos.

#### Acceptance Criteria

1. THE sistema SHALL presentar una sección de historial archivado que liste las sesiones archivadas con su actividad, número de repaso y fecha de completado.
2. THE sección de historial archivado SHALL ser de solo lectura respecto al contenido, salvo la acción explícita de restaurar.
3. WHEN no existen sesiones archivadas, THE sección de historial archivado SHALL mostrar un mensaje de estado vacío sin error.
4. WHERE la interfaz genera elementos del historial dinámicamente, THE sistema SHALL registrar sus eventos con `addEventListener`, sin atributos de evento en el HTML generado.

### Requirement 4: Restauración como pendiente con reubicación

**User Story:** Como estudiante que marcó un repaso por error, quiero restaurarlo para que vuelva al cronograma como pendiente en su horario, para corregir la equivocación.

#### Acceptance Criteria

1. WHEN el usuario restaura una sesión archivada, THE motor de repasos SHALL devolverla al estado activo con estado `"pendiente"` y sin marca temporal de completado.
2. WHEN se restaura una sesión, IF su bloque original sigue libre y vigente, THEN THE motor de repasos SHALL reubicarla en ese bloque conservando su `fechaProgramada` y `fechaFin` originales.
3. WHEN se restaura una sesión, IF su bloque original ya pasó o está ocupado, THEN THE motor de repasos SHALL reasignarla mediante su lógica normal de búsqueda de bloque.
4. WHEN una sesión es restaurada, THE sistema SHALL retirarla del historial archivado.
5. WHEN una sesión es restaurada, THE motor de repasos SHALL evitar duplicados: no debe coexistir la sesión restaurada con otra sesión del mismo número de repaso de la misma actividad.
6. IF la restauración no puede persistirse, THEN THE sistema SHALL conservar la sesión en el historial archivado y no dejarla perdida entre ambos almacenes.

### Requirement 5: Eliminación tras el periodo de retención

**User Story:** Como estudiante, quiero que los repasos archivados se borren solos después de un tiempo, para que el historial no crezca para siempre.

#### Acceptance Criteria

1. WHEN la aplicación se inicia, THE sistema SHALL eliminar del historial archivado las sesiones cuya marca temporal de completado tenga una antigüedad mayor o igual al periodo de retención de 15 días.
2. THE sistema SHALL calcular la antigüedad usando días de calendario local, de forma consistente con el manejo de fechas existente.
3. WHILE una sesión archivada no ha alcanzado el periodo de retención, THE sistema SHALL conservarla en el historial archivado y disponible para restauración.
4. IF la eliminación de sesiones vencidas no puede persistirse, THEN THE sistema SHALL conservar el contenido del historial archivado intacto sin corromperlo.

### Requirement 6: Ausencia de regresiones y límites de alcance

**User Story:** Como estudiante, quiero que este cambio no rompa el resto del sistema, para seguir usando entregas, disponibilidad y planificación con normalidad.

#### Acceptance Criteria

1. THE motor de repasos SHALL conservar sin cambios la planificación, la fusión, la limpieza de sesiones inválidas, la prevención de duplicados y la protección frente a regeneraciones concurrentes existentes, salvo lo estrictamente necesario para archivar, restaurar y preservar la referencia de espaciado.
2. THE sistema SHALL mantener intacto el comportamiento de las secciones de entregas, semáforo, disponibilidad y registro de actividad.
3. THE sistema SHALL mantener el esquema de datos de Notion y el Worker sin cambios.
4. THE sistema SHALL no introducir dependencias, módulos ni frameworks nuevos.
5. WHERE sea necesario un almacén adicional para el historial archivado, THE sistema SHALL mantenerlo separado de la clave de almacenamiento de las sesiones activas, sin mezclar ambas fuentes.
6. IF el historial archivado almacenado está dañado o no puede leerse, THEN THE sistema SHALL tratarlo como vacío para la visualización sin bloquear el resto de la aplicación y sin sobrescribir datos que todavía podrían recuperarse.
