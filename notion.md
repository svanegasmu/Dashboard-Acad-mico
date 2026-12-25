# Academic Hub — Implementación de autenticación multiusuario con Notion OAuth

## 1. Descripción general del proyecto

Se busca transformar Academic Hub, actualmente una aplicación web conectada a un único espacio de trabajo de Notion, en una aplicación multiusuario.

Cada usuario deberá poder iniciar sesión mediante su propia cuenta de Notion, autorizar la conexión con Academic Hub y disponer de una estructura de almacenamiento independiente dentro de su espacio de trabajo.

Notion será el sistema principal de almacenamiento de información académica, mientras que Academic Hub se encargará de proporcionar la interfaz, gestionar las operaciones y ejecutar la lógica de planificación de actividades y repasos.

La arquitectura debe permitir incorporar nuevos usuarios sin utilizar el espacio de trabajo personal del desarrollador como almacenamiento centralizado.

## 2. Objetivos principales

1. Implementar autenticación mediante Notion OAuth 2.0.
2. Permitir que cada usuario conecte su propio espacio de trabajo de Notion.
3. Generar automáticamente la estructura de bases de datos necesaria durante el primer inicio de sesión.
4. Identificar y recuperar las bases de datos correspondientes a cada usuario.
5. Implementar un sistema de seguridad que garantice el aislamiento de información.
6. Mantener la arquitectura actual del frontend y backend siempre que sea técnicamente viable.
7. Adaptar las operaciones actuales de Notion para trabajar con conexiones individuales.
8. Conservar el funcionamiento del algoritmo de planificación de repasos.
9. Permitir cerrar sesión, desconectar Notion y recuperar una conexión anterior.
10. Garantizar que los datos de un usuario nunca sean accesibles desde la sesión de otro.

## 3. Arquitectura tecnológica

Se debe conservar la arquitectura actual:

### Frontend
- HTML.
- CSS.
- JavaScript clásico.
- Sin frameworks.
- Sin módulos ES6.
- Sin procesos de compilación.
- Mantener la carga secuencial actual de los archivos JavaScript.

### Backend
- Cloudflare Workers.
- Notion API.
- OAuth 2.0.
- Cloudflare D1 para almacenar información administrativa de usuarios y conexiones.
- Cloudflare KV para estados temporales y, si resulta conveniente, gestión de sesiones.

### Almacenamiento

Cada usuario tendrá sus propias bases de datos dentro de Notion.

Cloudflare únicamente almacenará la información técnica necesaria para gestionar usuarios, sesiones, conexiones y referencias a las bases de datos.

No se almacenarán las actividades académicas ni las sesiones de repaso de todos los usuarios en una base de datos centralizada de Academic Hub.

## 4. Autenticación mediante Notion OAuth

Implementar un sistema de autenticación mediante OAuth 2.0 utilizando una integración pública de Notion.

Flujo esperado:

1. El usuario ingresa a Academic Hub.
2. Si no tiene una sesión activa, se muestra la pantalla de autenticación.
3. Selecciona "Iniciar sesión con Notion".
4. Academic Hub redirige al usuario al proceso de autorización de Notion.
5. El usuario autoriza los permisos solicitados.
6. Notion devuelve el código de autorización al endpoint de callback del Cloudflare Worker.
7. El Worker valida el estado OAuth y realiza el intercambio del código por el token de acceso.
8. Se recupera la identidad del usuario y la información del espacio de trabajo autorizado.
9. Se registra la conexión de forma segura.
10. Se comprueba si el usuario ya tiene configurado Academic Hub en Notion.
11. Si no existe la estructura, se ejecuta el proceso de inicialización.
12. Si existe, se comprueba su integridad y se recupera la configuración.
13. Se establece la sesión de Academic Hub.

La autenticación debe realizarse exclusivamente mediante Notion. No se contempla inicialmente un sistema independiente de correo electrónico y contraseña.

## 5. Generación automática de la estructura en Notion

Este es uno de los requisitos fundamentales del proyecto.

Cuando un usuario autorice por primera vez la conexión con Notion, Academic Hub deberá generar automáticamente una estructura organizada que permita utilizar todas las funcionalidades de la aplicación.

No se debe exigir al usuario que cree manualmente las bases de datos, configure propiedades o introduzca identificadores.

### 5.1. Estructura esperada

Crear una página principal denominada:

**Academic Hub**

Dentro de ella se deben generar las siguientes bases de datos:

#### A. Base de datos: Actividades

Almacenará las actividades académicas del usuario.

Propiedades iniciales:

- Nombre: Title.
- Materia: Select.
- Tipo: Select.
- Importancia: Select.
- Fecha de entrega: Date.
- Completada: Checkbox.
- Identificador: Rich text.

Debe conservarse la compatibilidad con las propiedades y valores predeterminados utilizados actualmente por Academic Hub.

#### B. Base de datos: Configuración

Almacenará los parámetros y configuraciones del usuario.

Debe permitir conservar la información relacionada con:

- Bloques de estudio.
- Disponibilidad.
- Excepciones de disponibilidad.
- Preferencias de planificación.
- Parámetros generales de la aplicación.

La estructura definitiva debe diseñarse después de auditar el funcionamiento actual de estas configuraciones.

#### C. Base de datos: Sesiones de repaso

Almacenará las sesiones generadas por el algoritmo de planificación.

Propiedades iniciales:

- Nombre: Title.
- Identificador de actividad: Rich text.
- Fecha programada: Date.
- Estado: Select.
- Número de repaso: Number.

Debe permitir identificar la actividad de origen, diferenciar sesiones pendientes y completadas y conservar el historial correspondiente.

### 5.2. Requisitos de inicialización

El proceso de generación debe cumplir las siguientes condiciones:

1. Ejecutarse automáticamente durante el primer acceso.
2. Crear una página raíz de Academic Hub en la ubicación autorizada por el usuario.
3. Crear las tres bases de datos.
4. Configurar todas las propiedades necesarias.
5. Registrar los identificadores de las bases de datos.
6. Asociar los identificadores con el usuario autenticado.
7. Registrar una versión del esquema de datos.
8. Comprobar que todas las estructuras se crearon correctamente antes de habilitar la aplicación.

### 5.3. Recuperación de inicializaciones incompletas

El proceso debe ser idempotente.

Si ocurre un error durante la creación de las bases de datos, una nueva ejecución debe identificar los elementos que ya existen y continuar desde el último paso válido.

No debe generar bases de datos duplicadas.

También debe existir un mecanismo para comprobar la integridad de las propiedades y detectar cambios en la estructura.

No se debe considerar que una inicialización terminó correctamente hasta verificar todas las estructuras requeridas.

## 6. Sistema de seguridad

Implementar una arquitectura de seguridad basada en el principio de mínimo privilegio y aislamiento de usuarios.

### 6.1. Protección de credenciales

- El Client Secret de Notion debe permanecer exclusivamente en Cloudflare Workers Secrets.
- Los tokens individuales de Notion nunca deben enviarse al frontend.
- No almacenar tokens en localStorage ni sessionStorage.
- Los tokens permanentes deben almacenarse cifrados en D1.
- La clave de cifrado debe permanecer protegida en el backend.
- No registrar tokens, secretos ni credenciales en logs.

### 6.2. Gestión de sesiones

Implementar sesiones seguras mediante cookies HTTP:

- HttpOnly.
- Secure.
- SameSite apropiado para el flujo de autenticación.
- Expiración controlada.
- Invalidación al cerrar sesión.
- Protección frente a CSRF.
- Identificadores de sesión generados criptográficamente.
- Almacenamiento de hashes de sesión cuando corresponda.

El frontend nunca debe poder modificar directamente la identidad del usuario.

### 6.3. Aislamiento de usuarios

El Worker debe determinar la identidad del usuario mediante la sesión autenticada.

No debe confiar en identificadores de usuario, tokens o identificadores de bases de datos enviados libremente por el navegador.

Cada solicitud deberá seguir este procedimiento:

1. Validar la sesión.
2. Identificar al usuario.
3. Recuperar su conexión con Notion.
4. Obtener sus identificadores de bases de datos.
5. Ejecutar la operación autorizada.
6. Devolver exclusivamente la información correspondiente al usuario.

Se deben impedir expresamente los accesos cruzados entre cuentas.

### 6.4. Protección de OAuth

Implementar:

- Validación del parámetro state.
- Prevención de ataques CSRF.
- Validación del callback.
- Intercambio del código OAuth exclusivamente desde el backend.
- Validación de la identidad y del espacio de trabajo.
- Control de reutilización de códigos de autorización.
- Gestión de errores y revocación de permisos.

### 6.5. Desconexión y revocación

Cuando un usuario cierre sesión:

- Invalidar su sesión de Academic Hub.
- No eliminar sus bases de datos de Notion.
- No eliminar sus actividades ni sus sesiones de repaso.

Cuando un usuario desconecte Notion:

- Invalidar su conexión.
- Eliminar o inutilizar el token almacenado de acuerdo con el procedimiento de revocación.
- Impedir nuevas operaciones contra Notion.
- Permitir una nueva autorización.

La desconexión no debe interpretarse como una solicitud de eliminación de la información académica del usuario.

## 7. Adaptación de la arquitectura actual

Antes de modificar archivos, realizar una auditoría completa de las dependencias actuales.

Archivos relevantes:

- js/backend/worker.js
- js/services/api.js
- js/utils/config.js
- js/modules/repaso.js
- js/modules/entregas.js
- js/modules/disponibilidad.js
- js/modules/disponibilidad-ui.js
- js/modules/horario.js
- js/app.js
- index.html

Se deberá incorporar un nuevo módulo:

**js/auth.js**

Responsabilidades:

- Comprobar el estado de autenticación.
- Iniciar el proceso OAuth.
- Consultar la sesión.
- Cerrar sesión.
- Gestionar la navegación entre autenticación y aplicación.

Adaptar api.js para que todas las operaciones pasen por el Cloudflare Worker y utilicen la conexión correspondiente al usuario autenticado.

No se debe modificar innecesariamente la lógica de negocio de los módulos existentes.

## 8. Conservación del sistema de repasos

La implementación multiusuario no debe alterar el comportamiento del algoritmo actual.

Se deben conservar:

- Planificación global de repasos.
- Intervalos de repaso configurados.
- Gestión de sesiones pendientes.
- Sincronización de actividades.
- Identificación de sesiones asociadas a actividades.
- Tratamiento de fechas locales.
- Prevención de duplicados.
- Recuperación ante errores de persistencia.
- Determinismo del algoritmo.

Se debe auditar la persistencia actual en localStorage y establecer qué información continuará siendo local y cuál se almacenará en Notion.

La información de cada usuario debe permanecer independiente.

## 9. Estrategia de implementación

Desarrollar el proyecto mediante fases independientes.

### Fase 0. Auditoría

Comprender completamente la arquitectura existente, las operaciones de Notion, los esquemas de datos y las dependencias del algoritmo de repasos.

No realizar modificaciones durante esta fase.

### Fase 1. Configuración OAuth

Crear y configurar la integración pública de Notion.

Implementar el flujo OAuth en Cloudflare Workers.

### Fase 2. Seguridad y usuarios

Implementar D1, gestión de conexiones, almacenamiento cifrado de tokens, sesiones y aislamiento de usuarios.

### Fase 3. Inicialización automática

Implementar la creación de la página raíz y las tres bases de datos de Notion.

Incorporar mecanismos de validación, recuperación e idempotencia.

### Fase 4. Adaptación de la API

Modificar el servicio de comunicación para trabajar con usuarios autenticados y conexiones individuales.

### Fase 5. Integración de módulos

Adaptar los módulos de entregas, disponibilidad, horario y repasos.

Conservar las funcionalidades actuales.

### Fase 6. Pruebas

Realizar pruebas con diferentes cuentas y espacios de trabajo de Notion.

Validar seguridad, aislamiento, persistencia y recuperación de errores.

### Fase 7. Despliegue

Configurar las variables de entorno, secretos, recursos de Cloudflare y URL de callback de producción.

Desplegar después de superar las pruebas.

## 10. Pruebas y criterios de aceptación

La implementación se considerará satisfactoria cuando se cumplan las siguientes condiciones:

- Un usuario puede autorizar Academic Hub mediante Notion.
- Un usuario nuevo obtiene automáticamente su estructura de bases de datos.
- Un usuario existente puede recuperar su estructura sin duplicarla.
- Dos usuarios pueden trabajar simultáneamente.
- Las actividades de cada usuario se almacenan exclusivamente en su Notion.
- Las sesiones de repaso se mantienen independientes.
- Los tokens no son accesibles desde el navegador.
- El acceso a información de otro usuario es rechazado.
- Las sesiones pueden cerrarse e invalidarse.
- La revocación de Notion se gestiona correctamente.
- Las inicializaciones incompletas pueden recuperarse.
- El algoritmo de repasos conserva su comportamiento.
- Los errores de persistencia no provocan pérdidas silenciosas de información.

## 11. Restricciones de desarrollo

Se deben respetar las siguientes reglas durante toda la implementación:

1. Entender primero, modificar después.
2. No reconstruir la aplicación desde cero.
3. No introducir frameworks ni dependencias innecesarias.
4. No utilizar módulos ES6.
5. Mantener la carga secuencial actual de JavaScript.
6. No modificar la lógica de repasos sin justificación técnica.
7. No eliminar funcionalidades existentes.
8. Realizar modificaciones pequeñas y verificables.
9. Ejecutar pruebas después de cada fase.
10. Documentar las modificaciones y decisiones arquitectónicas.
11. No desplegar ni publicar cambios sin autorización.
12. No modificar los datos del espacio de trabajo actual del desarrollador.

## 12. Primera instrucción para Kiro

**No comiences a programar inmediatamente.**

Primero realiza una auditoría técnica del proyecto actual.

Identifica:

- Arquitectura existente.
- Dependencias entre archivos.
- Operaciones actuales de Notion.
- Token y configuración de autenticación existentes.
- Estructura de las bases de datos actuales.
- Operaciones CRUD.
- Persistencia local.
- Funcionamiento del sistema de repasos.
- Riesgos de seguridad.
- Modificaciones necesarias para soportar múltiples usuarios.

Después de la auditoría, entrega:

1. Diagnóstico de la arquitectura actual.
2. Arquitectura objetivo propuesta.
3. Lista de archivos que deben modificarse.
4. Lista de archivos nuevos necesarios.
5. Riesgos técnicos identificados.
6. Plan de implementación ordenado.
7. Estrategia de pruebas.

Espera la aprobación antes de comenzar las modificaciones.

---

**Resultado esperado:** Academic Hub debe convertirse en una aplicación web multiusuario en la que cada estudiante pueda iniciar sesión mediante Notion, generar automáticamente su propia estructura de almacenamiento y gestionar sus actividades, disponibilidad y repasos de forma independiente, segura y persistente.

## 13. Control de versiones y estrategia de desarrollo

La implementación de la arquitectura multiusuario debe realizarse en una rama independiente de Git.

### Rama estable

`main`

Debe conservar la versión funcional actual de Academic Hub. No se deben realizar modificaciones experimentales directamente sobre esta rama.

### Rama de desarrollo

`feature/notion-oauth`

Toda la implementación de autenticación, seguridad, gestión de usuarios, generación automática de bases de datos y adaptación de los módulos debe realizarse en esta rama.

### Reglas obligatorias

1. Antes de comenzar, verificar el estado del repositorio y el último commit estable.
2. No modificar ni eliminar el historial de `main`.
3. No realizar despliegues automáticos desde la rama de desarrollo.
4. Organizar los cambios en commits pequeños y coherentes.
5. No mezclar funcionalidades no relacionadas en un mismo commit.
6. Ejecutar las pruebas correspondientes antes de aprobar cada fase.
7. No realizar commits, push, merge ni despliegues sin autorización explícita.
8. Mantener la posibilidad de revertir individualmente cada fase.
9. Documentar cualquier modificación de infraestructura que no pueda revertirse mediante Git.

### Integración final

Una vez completadas todas las fases:

- Ejecutar las pruebas funcionales.
- Validar el aislamiento de usuarios.
- Validar la seguridad de las sesiones y tokens.
- Verificar la creación y recuperación de bases de datos.
- Confirmar que el sistema de repasos conserva su comportamiento.
- Revisar los cambios entre `main` y `feature/notion-oauth`.

El merge a `main` requiere aprobación explícita.

La implementación debe conservar un historial claro y permitir regresar a la versión estable anterior sin perder trazabilidad.