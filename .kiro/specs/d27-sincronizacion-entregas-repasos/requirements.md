# Requirements Document

## Introduction

Esta etapa (D-27) crea una relación bidireccional entre la sección de entregas (semáforo) y el cronograma de repasos, hoy independientes. Se cubren dos sentidos:

- **Sentido 1 — check en entregas cierra la actividad y sus repasos.** Cuando el usuario marca una entrega como completada (el check de la tabla de entregas), la actividad se archiva en Notion y, además de eliminarse sus repasos pendientes como hoy, la operación se interpreta como "la actividad terminó": sus repasos pendientes dejan de existir porque ya no son necesarios, liberando disponibilidad para otras actividades.
- **Sentido 2 — completar el último repaso archiva la actividad.** Cuando el usuario marca el último repaso pendiente de una actividad y esa actividad ya no generará más repasos según su esquema, el sistema archiva automáticamente la actividad en Notion, como cierre natural de la actividad.

El punto delicado es el Sentido 2: supone una **escritura remota automática** a Notion (archivar la página, que Notion mueve a la papelera) disparada por completar un repaso. Para evitar archivar por error, esa escritura se ejecuta solo tras una **confirmación explícita** del usuario en el momento. El diseño debe hacerlo de forma segura y predecible, reutilizando el flujo de archivado existente (`completarYEliminar` / `archivarEntrega`) y el mecanismo de invalidaciones pendientes (D-21.2) sin duplicar lógica ni crear fuentes de verdad paralelas.

El cambio debe preservar el motor de repasos (estable), la arquitectura Frontend → Worker → Notion, el esquema de datos remoto, y la ausencia de dependencias, módulos o archivos nuevos. Debe evitar consultas a Notion innecesarias y proteger la operación frente a fallos de red y de persistencia local, de forma coherente con las etapas D-21 y D-22.

Esta etapa es **compatible con, pero no dependiente de**, el archivado de repasos completados por marca (D-26: campo `archivada`). D-27 no requiere que D-26 esté implementado: el Sentido 2 solo necesita detectar que se completó el último repaso y disparar el cierre de la actividad. Si D-26 está presente, ambos coexisten sin conflicto (completar el último repaso lo archiva por D-26 y además cierra la actividad por D-27); si D-26 no está presente, D-27 funciona igualmente, respetando el comportamiento vigente de conservación de repasos completados. En cualquier caso, archivar la actividad no debe dejar repasos pendientes huérfanos ni romper el historial de completados.

Por seguridad, el archivado automático del Sentido 2 requiere una confirmación explícita del usuario antes de ejecutar la escritura remota, para evitar archivar por error una actividad al dar un check equivocado.

## Glossary

- **Entrega / actividad**: registro académico con fecha de entrega, mostrado en la tabla de entregas y respaldado por una página de Notion.
- **Check de entrega**: acción del usuario en la tabla de entregas que hoy invoca `completarYEliminar` y archiva la actividad en Notion.
- **Archivar la actividad**: enviar `archived: true` a Notion a través del Worker, lo que mueve la página a la papelera de Notion; el flujo existente es `completarYEliminar` → `archivarEntrega`.
- **Sesión de repaso**: repaso planificado de una actividad, con estado `"pendiente"` o `"completado"`.
- **Motor de repasos**: funciones de `js/modules/repaso.js` que planifican y mantienen las sesiones.
- **Máximo de repasos**: número de repasos que una actividad debe recibir según su esquema, determinado por `obtenerMaxRepasos`.
- **Último repaso de una actividad**: repaso pendiente tras cuyo completado la actividad alcanza su máximo de repasos y no quedan repasos pendientes ni por generar para ella.
- **Invalidación pendiente**: mecanismo D-21.2 (`estadoRepasos.invalidacionesPendientes`) que garantiza la eliminación de sesiones de una actividad archivada aunque falle la persistencia local.
- **Historial archivado**: sesiones completadas marcadas `archivada` (D-26), visibles en la sección de historial.

## Requirements

### Requirement 1: Check en entregas cierra la actividad y sus repasos

**User Story:** Como estudiante, cuando marco una entrega como hecha, quiero que sus repasos pendientes desaparezcan del cronograma, para que no ocupen espacio ni disponibilidad una vez la actividad terminó.

#### Acceptance Criteria

1. WHEN el usuario da el check de una entrega, THE sistema SHALL archivar la actividad en Notion mediante el flujo de archivado existente.
2. WHEN la actividad ha sido archivada en Notion, THE sistema SHALL eliminar del cronograma las sesiones pendientes de esa actividad, conservando el comportamiento actual respecto a las sesiones completadas.
3. WHEN se eliminan las sesiones pendientes de la actividad archivada, THE sistema SHALL liberar su disponibilidad para que el motor pueda reasignar esos bloques a otras actividades en la siguiente planificación.
4. IF la persistencia local de la invalidación falla tras archivar remotamente, THEN THE sistema SHALL registrar la invalidación pendiente y aplicarla en el próximo guardado exitoso, de forma coherente con el mecanismo D-21.2.
5. THE sistema SHALL conservar sin cambios los mensajes y el comportamiento actuales de `completarYEliminar` salvo lo necesario para este sentido.

### Requirement 2: Completar el último repaso archiva la actividad

**User Story:** Como estudiante, cuando completo el último repaso de una actividad, quiero que la actividad se archive sola, para cerrarla sin tener que ir a marcarla a mano en entregas.

#### Acceptance Criteria

1. WHEN el usuario marca un repaso como completado, THE sistema SHALL determinar si tras ese completado la actividad alcanzó su máximo de repasos y no le quedan repasos pendientes ni por generar.
2. WHERE la actividad alcanzó su máximo de repasos y no le quedan repasos pendientes ni por generar, WHEN se completó ese último repaso, THE sistema SHALL solicitar al usuario una confirmación explícita antes de archivar la actividad.
3. WHERE el usuario confirma el archivado automático, THE sistema SHALL archivar la actividad en Notion mediante el flujo de archivado existente.
4. IF el usuario rechaza la confirmación del archivado automático, THEN THE sistema SHALL conservar el repaso completado y no archivar la actividad, dejándola disponible para archivarse manualmente más tarde.
5. IF la actividad todavía tiene repasos pendientes o por generar, THEN THE sistema SHALL no solicitar confirmación ni archivar la actividad, y conservar el comportamiento actual de completar un repaso.
6. WHEN el máximo de repasos de la actividad es cero, THE sistema SHALL no disparar el archivado automático por este sentido, porque la actividad no genera repasos.
7. WHEN la actividad se archiva automáticamente por completar su último repaso, THE sistema SHALL conservar el historial de repasos completados de esa actividad según el comportamiento de conservación de completados vigente.

### Requirement 3: Seguridad de la escritura remota automática

**User Story:** Como estudiante, quiero que el archivado automático sea seguro y no me sorprenda con errores, para confiar en que mis datos no se corrompen.

#### Acceptance Criteria

1. IF el archivado remoto automático falla, THEN THE sistema SHALL informar al usuario que el repaso se completó pero la actividad no pudo archivarse, sin perder el repaso completado.
2. WHEN el archivado remoto automático falla, THE sistema SHALL dejar la actividad en un estado consistente que permita reintentar el archivado manualmente desde entregas sin efectos duplicados.
3. THE sistema SHALL no archivar automáticamente la misma actividad más de una vez por un mismo evento de completar su último repaso.
4. THE sistema SHALL no emitir consultas a Notion adicionales a las del flujo de archivado existente cuando dispara el archivado automático.
5. WHILE una regeneración del cronograma está en curso, THE sistema SHALL respetar la protección existente frente a regeneraciones concurrentes al disparar el archivado automático.

### Requirement 4: Coherencia con el archivado de repasos completados

**User Story:** Como estudiante, quiero que cerrar una actividad no deje repasos sueltos ni rompa el historial, para que el sistema quede limpio y consistente.

#### Acceptance Criteria

1. WHEN una actividad se archiva por cualquiera de los dos sentidos, THE sistema SHALL no dejar sesiones pendientes de esa actividad en el cronograma.
2. WHEN una actividad se archiva por cualquiera de los dos sentidos, THE sistema SHALL conservar las sesiones completadas de esa actividad según el comportamiento de conservación de completados vigente, incluido el historial archivado de D-26 cuando esté presente.
3. WHERE el archivado de repasos completados por marca (D-26) está presente, WHEN se completa el último repaso que dispara el archivado automático, THE sistema SHALL archivar ese repaso como completado y, de forma coherente, archivar la actividad, sin que ambas operaciones dejen el estado inconsistente.
4. THE sistema SHALL mantener una única fuente de verdad para las sesiones, sin crear estructuras paralelas para esta sincronización.

### Requirement 5: Ausencia de regresiones y límites de alcance

**User Story:** Como estudiante, quiero que esta sincronización no rompa el resto del sistema, para seguir usando entregas, disponibilidad, reprogramación y planificación con normalidad.

#### Acceptance Criteria

1. THE sistema SHALL conservar sin cambios la reprogramación de actividades, la planificación, la fusión, la limpieza de sesiones inválidas y la protección frente a regeneraciones concurrentes, salvo lo estrictamente necesario para esta sincronización.
2. THE sistema SHALL mantener intacto el comportamiento de la disponibilidad y del registro de actividad.
3. THE sistema SHALL mantener la arquitectura Frontend → Worker → Notion y el esquema de datos remoto sin cambios.
4. THE sistema SHALL reutilizar el flujo de archivado existente y el mecanismo de invalidaciones pendientes, sin duplicar su lógica.
5. THE sistema SHALL no introducir dependencias, módulos ni archivos nuevos para esta etapa.
6. THE sistema SHALL preservar los intervalos de la curva del olvido y el máximo global de repasos sin cambios.
