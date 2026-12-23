## Context

El bot tiene su propio repositorio, paquete y archivo de bloqueo de Bun. Solo necesita conexiones salientes a Discord y YouTube.

## Goals / Non-Goals

Reproducir una canción por petición, conservar el orden de la cola y permitir que las personas del canal la controlen. Quedan fuera listas completas, directos, cuentas de YouTube y persistencia de canciones. El operador se encarga de las credenciales y del arranque local. El despliegue remoto comienza con la instancia en pausa.

## Decisions

- MUS-009 usa una etapa de compilación AOT y la misma versión de Bun en ejecución. Se comparte el runtime con el arranque del Worker. Las bibliotecas de voz permanecen externas para cargar los módulos nativos de la arquitectura de destino.

- Usar Bun 1.5 para TypeScript, procesos, instalación y pruebas. Ejecutar el script de YouTube con argumentos separados, validar el destino y limitar el trabajo. Descargar bajo demanda mediante yt-dlp. El intérprete auxiliar de yt-dlp se elige según su compatibilidad con YouTube.
- Preferir Opus sin recodificación y enviar el audio por tuberías. Los procesos auxiliares no reciben el token. Evitar el almacenamiento permanente de medios y cancelar la descarga al saltar, salir o apagar el bot.
- Usar discord.js y @discordjs/voice con soporte de DAVE. Solicitar únicamente los eventos de servidores y estados de voz. Gestionar una conexión y una cola acotada en memoria por servidor. Rechazar controles desde otro canal y desconectar al terminar.
- Al arrancar, cambiar el nombre de la cuenta del bot a DJ SF si hace falta. Actualizar por ID los comandos propios de la primera versión para añadir `sf-`. Verificar nombre, descripción y opciones antes de migrar. Conservar comandos ajenos al bot.
- Instalar dependencias con el archivo de bloqueo y ejecutar el contenedor sin privilegios. Configurar las credenciales solo en ejecución. Separar una comprobación reproducible sin cuenta de la prueba de escucha real.
- Reutilizar el Dockerfile en Cloudflare Containers. El Worker carece de rutas públicas y usa un Durable Object con nombre fijo para coordinar la instancia de este bot. Comprobar su estado periódicamente, reponer el tiempo de actividad y sustituir la versión anterior antes de iniciar la nueva. Mantener el despliegue inicial en pausa y validar en modo local sin secretos.
- Separar la carga de la imagen de la publicación del Worker. Conservar el espacio de nombres local del Durable Object y los ajustes de registro de la cuenta. Identificar la imagen por su resumen SHA-256 y comprobar la versión activa antes de cambiarla. Ante una discrepancia, cancelar sin forzar ni sustituir secretos.
- Registrar los seis comandos de música en el ámbito global con instalación y uso exclusivos de servidores. Verificar las seis definiciones antes de retirar copias antiguas propias del servidor de prueba. Conservar comandos ajenos. El ID del servidor anterior se utiliza solo para la migración. Cada interacción usa el servidor de Discord que la originó.
- Versionar el programa de Bun junto al Worker. Empaquetar únicamente el código local al compilar y ejecutarlo como argumento fijo de Bun dentro de la imagen por su resumen. No interpolar datos de Discord, variables de entorno ni entradas de usuarios en el programa. Ante cambios de dependencias o herramientas, renovar también la imagen. El operador puede volver a la versión anterior sin cambiar secretos.

## Risks / Trade-offs

La disponibilidad de un vídeo y la respuesta del proveedor pueden cambiar. Ante un fallo, avisar sin exponer datos internos y continuar con la siguiente pista. Un reinicio vacía las colas. Las pruebas locales no demuestran que funcionen UDP y YouTube desde la red de Cloudflare. Antes de migrar hay que detener Docker local. Para volver a la ejecución local, detener primero la instancia remota.
