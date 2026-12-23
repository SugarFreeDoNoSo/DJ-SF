## ADDED Requirements

### Requirement: MUS-009 Compilación AOT en Docker

La imagen SHALL ejecutar el programa compilado por Bun 1.5 sin duplicar el runtime.

#### Scenario: Diagnóstico aislado
- **WHEN** se ejecuta la imagen con el argumento diagnose
- **THEN** se comprueban las dependencias de voz y el procesamiento Opus sin abrir una sesión en Discord.

#### Scenario: Inicio sin configuración
- **WHEN** la imagen arranca sin credenciales
- **THEN** el programa compilado informa de la falta de token y termina con código 1.

### Requirement: MUS-001 Buscar y descargar audio de YouTube

El script SHALL aceptar texto o un enlace de vídeo de YouTube, seleccionar un solo resultado y entregar audio por flujo sin archivos persistentes.

#### Scenario: Búsqueda y enlace
- **WHEN** se proporciona un nombre o una URL de vídeo admitida
- **THEN** se busca un resultado o se extrae su identificador, y solo se pide el audio de ese vídeo.

#### Scenario: Entrada no admitida
- **WHEN** la entrada está vacía, excede el límite o apunta a otro sitio
- **THEN** se rechaza antes de ejecutar procesos externos.

#### Scenario: Descarga interrumpida
- **WHEN** se cancela una pista o el proveedor falla
- **THEN** se liberan sus procesos y flujos sin revelar credenciales ni direcciones temporales.

### Requirement: MUS-002 Reproducir y controlar la cola por servidor

El bot SHALL ofrecer comandos de barra para reproducir, ver la cola, pausar, reanudar, saltar y detener desde el canal de voz correspondiente.

#### Scenario: Reproducción ordenada
- **WHEN** se solicitan dos pistas en el mismo servidor
- **THEN** se reproduce una a la vez y al terminar o saltar la primera comienza la segunda, incluso tras una pausa.

#### Scenario: Permisos y aislamiento
- **WHEN** alguien está fuera de voz, en otro canal o el bot carece de permisos
- **THEN** se informa del problema sin modificar la cola ni interferir con otro servidor.

#### Scenario: Fallo y cierre
- **WHEN** falla una pista, se detiene la sesión, se pierde la conexión o se agota la cola
- **THEN** se avanza una sola vez si corresponde o se libera la sesión sin dejar descargas activas.

### Requirement: MUS-003 Ejecutar en Docker con Bun 1.5

La distribución SHALL incluir el runtime Bun 1.5, dependencias bloqueadas, herramientas de audio y una configuración independiente de Docker Compose.

#### Scenario: Comprobación sin credenciales
- **WHEN** se construye la imagen y se ejecuta su diagnóstico
- **THEN** se verifican las herramientas y el flujo de audio sin conectar con Discord ni incluir secretos en la imagen.

#### Scenario: Inicio sin token
- **WHEN** se inicia el bot sin token
- **THEN** se explica la configuración que falta y el proceso termina antes de conectar.

### Requirement: MUS-004 Verificar la escucha en Discord

El operador SHALL verificar la integración real con un bot autorizado y un canal de voz de prueba.

#### Scenario: Escucha con música autorizada
- **WHEN** se pide una canción por nombre y otra por enlace en Discord
- **THEN** se oye el audio y se comprueban los controles, el orden y la salida del canal.

### Requirement: MUS-005 Preparar el Worker y Cloudflare Containers sin publicar ni transferir credenciales

El proyecto SHALL incluir una configuración validable sin conexión a una cuenta, permitir la activación explícita por el operador y documentar los permisos mínimos.

#### Scenario: Preparación local sin secretos
- **WHEN** se valida el Worker en modo de simulación
- **THEN** el código y la configuración se compilan sin publicar, incorporar el archivo local de credenciales ni crear tokens.

#### Scenario: Control de instancia
- **WHEN** el Worker recibe dos ejecuciones seguidas con la misma versión y la configuración activada
- **THEN** utiliza la misma instancia del bot, sin crear una conexión adicional.

#### Scenario: Pausa o cambio de versión
- **WHEN** se desactiva el despliegue o cambia la versión
- **THEN** se detiene la instancia previa antes de decidir si corresponde abrir otra.

### Requirement: MUS-006 Desplegar el bot de música en la cuenta elegida por el operador

El despliegue SHALL utilizar el Worker y su aplicación de Containers sin divulgar claves ni interrumpir el bot local durante la preparación.

#### Scenario: Activación por el operador
- **WHEN** se han publicado el Worker y la imagen y el operador ha introducido los secretos y detenido la copia local
- **THEN** se verifica una sola instancia remota, la conexión a Discord y la reproducción desde YouTube.

#### Scenario: Reintento después de una modificación en el panel
- **WHEN** Cloudflare interrumpe la publicación por diferencias en la configuración
- **THEN** la subida de la imagen por separado conserva los secretos y la versión en servicio. La activación comprueba la versión de partida, el espacio de nombres y la identidad de la imagen sin forzar la sustitución de la configuración.

#### Scenario: Autorización local de una sola subida
- **WHEN** el operador elige introducir el token de cuenta en PowerShell
- **THEN** el campo oculto se abre al finalizar las comprobaciones locales. Solo la orden de subida recibe la autorización. El script no guarda el token en archivos, argumentos ni en la sesión de PowerShell. La validación por sí sola nunca pide el token.

### Requirement: MUS-007 Renombrar el bot a DJ SF y migrar los comandos al prefijo sf-

El bot SHALL presentarse como DJ SF y responder exclusivamente a los seis comandos de música con prefijo `sf-`.

#### Scenario: Migración del servidor de pruebas
- **WHEN** el servidor ya tiene los seis comandos de la versión original
- **THEN** se renombran por ID sin sustituir otros comandos, y repetir el inicio conserva el nombre y evita ediciones innecesarias.

#### Scenario: Comando sin relación con el bot
- **WHEN** hay un comando antiguo de nombre coincidente pero con otra descripción u opciones
- **THEN** la migración lo conserva y el bot solo atiende al comando con prefijo.

### Requirement: MUS-008 Autorizar DJ SF en varios servidores

DJ SF SHALL ofrecer sus seis comandos a cada servidor en el que se instale desde su enlace público, sin modificar los secretos ni aceptar controles por mensaje directo.

#### Scenario: Instalación nueva
- **WHEN** una persona con permiso para administrar un servidor instala el bot
- **THEN** aparecen los seis comandos globales de servidor sin tener que configurar el ID del servidor ni reiniciar el bot.

#### Scenario: Migración segura
- **WHEN** Discord confirma los seis comandos globales y hay copias propias en el servidor original
- **THEN** solo se retiran esas copias. Un fallo al registrar los comandos conserva las copias locales. Se mantienen las definiciones de otras funciones.

#### Scenario: Servidores independientes
- **WHEN** dos servidores reproducen pistas al mismo tiempo
- **THEN** los controles y la desconexión de un servidor no afectan al otro.

#### Scenario: Verificación del despliegue
- **WHEN** el bot confirma la conexión a Discord y consulta las definiciones que ha registrado
- **THEN** se puede verificar el nombre, el identificador público de aplicación y la disponibilidad de los comandos sin mostrar credenciales, personas, canales ni identificadores de servidor.
