<div align="center">

# 🎧 DJ SF

**Música de YouTube para escuchar juntos en Discord**

[Invitar a DJ SF](https://discord.com/oauth2/authorize?client_id=1585073380367933460&integration_type=0&scope=bot%20applications.commands&permissions=3148800) · [Comandos](#comandos) · [Cómo funciona](#cómo-funciona) · [Instalación con Docker](#instalación-con-docker)

</div>

DJ SF entra en tu canal de voz y reproduce la canción que pidas por nombre o enlace. Quienes están en el mismo canal pueden añadir temas, consultar la cola y controlar la reproducción.

Puedes usarlo para poner música de fondo durante una partida, compartir descubrimientos con amigos o preparar una sesión de estudio. Cada servidor elige su propia música.

## Primera canción

1. [Invita a DJ SF](https://discord.com/oauth2/authorize?client_id=1585073380367933460&integration_type=0&scope=bot%20applications.commands&permissions=3148800) y elige un servidor que puedas administrar. Si ya está instalado, pasa al siguiente paso.
2. Entra en un **canal de voz normal**. DJ SF necesita permiso para ver el canal, conectarse y hablar.
3. En un canal de texto del mismo servidor, selecciona `/sf-play` y completa el campo `busqueda` con una canción y su artista, o con el enlace de un vídeo de YouTube.

```text
/sf-play busqueda: Bach preludio en do mayor piano
```

Si pides otra canción mientras suena la primera, se añade al final de la cola. Usa `/sf-queue` para ver qué viene después.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `/sf-play` | Busca una pista o abre un enlace. Inicia la reproducción o añade la pista a la cola. |
| `/sf-queue` | Muestra la pista actual, las ocho siguientes y cuántas más quedan. |
| `/sf-pause` | Pausa la reproducción durante un máximo de cinco minutos. |
| `/sf-resume` | Continúa desde el punto en que se pausó la canción. |
| `/sf-skip` | Salta la pista actual, incluso si todavía se está preparando. |
| `/sf-stop` | Vacía la cola del servidor y desconecta a DJ SF del canal de voz. |

> [!NOTE]
> Cada servidor admite **un canal de voz a la vez** y hasta **25 pistas**, incluida la actual. Los comandos se usan desde el mismo canal de voz que el bot. Las respuestas de los comandos son privadas y el audio lo escucha todo el canal.

## Cómo funciona

### De la petición al audio

DJ SF valida la petición y espera a que llegue el turno de la pista antes de descargar el audio. Si YouTube ofrece un flujo WebM con Opus compatible, lo aprovecha directamente. Para otros formatos utiliza FFmpeg.

```mermaid
flowchart TD
    A["/sf-play · nombre o enlace"] --> B{"¿Canal, permisos y petición válidos?"}
    B -- No --> C["Aviso privado"]
    B -- Sí --> D["Cola del servidor"]
    D --> E["Al llegar su turno, yt-dlp obtiene el audio"]
    E --> F{"¿WebM con Opus?"}
    F -- Sí --> G["Extraer paquetes Opus"]
    F -- No --> H["Convertir a Opus con FFmpeg"]
    G --> I["Reproductor de Discord"]
    H --> I
    I --> J["Canal de voz"]
```

El audio se procesa en memoria. Si una pista falla, DJ SF avisa a quien la pidió y continúa con la siguiente. Cuando la cola termina o se va la última persona del canal, el bot se desconecta.

### Dos servidores, dos sesiones

Una instancia de DJ SF recibe los comandos de Discord. El identificador del servidor determina qué sesión debe atender. **Si alguien usa `/sf-stop` en Café, la partida de Arcade sigue con música.**

```mermaid
flowchart TB
    A["Café · /sf-stop"] --> DJ["DJ SF · identifica el servidor"]
    B["Arcade · /sf-play"] --> DJ
    DJ -->|ID de Café| C["Cola y reproductor de Café"]
    DJ -->|ID de Arcade| D["Cola y reproductor de Arcade"]
    C --> E["Cola vacía · voz desconectada"]
    D --> F["Nueva pista · voz conectada"]
```

Las colas se guardan en memoria y se pierden al reiniciar el bot. Los servidores comparten los recursos del contenedor, aunque sus colas y controles sean independientes.

## Límites y problemas frecuentes

- **La pista no se reproduce.** Prueba otro vídeo público de hasta 30 minutos. DJ SF reproduce una pista por petición y excluye directos y listas completas. La disponibilidad depende de YouTube. Utiliza contenido que tengas permiso para reproducir.
- **Los comandos no aparecen.** Comprueba que instalaste la aplicación en el servidor y que tu rol permite usar comandos de aplicaciones en ese canal. Los mensajes directos quedan fuera del ámbito de los comandos.
- **DJ SF no entra.** Comprueba que el canal tenga espacio y que sus permisos permitan al bot verlo, conectarse y hablar. Si está en otra sala del servidor, usa `/sf-stop` desde esa sala antes de cambiar.
- **La pausa terminó sola.** Tras cinco minutos en pausa, DJ SF cierra la sesión. Vuelve a pedir una pista con `/sf-play`.

## Instalación con Docker

Si solo quieres escuchar música, basta con [invitar al bot](https://discord.com/oauth2/authorize?client_id=1585073380367933460&integration_type=0&scope=bot%20applications.commands&permissions=3148800). Sigue estos pasos para alojar **tu propia instancia** con Docker Compose.

1. Crea una aplicación en [Discord Developer Portal](https://discord.com/developers/applications). Configura la instalación en servidores con los ámbitos `bot` y `applications.commands`. Concede **Ver canales**, **Enviar mensajes**, **Conectar** y **Hablar**. Instala tu aplicación en el servidor de destino.
2. Clona el repositorio y entra en la carpeta del proyecto.

   ```sh
   git clone https://github.com/SugarFreeDoNoSo/DJ-SF.git
   cd DJ-SF
   ```

3. Copia [`.env.example`](.env.example) como `.env` y completa `DISCORD_TOKEN` en tu editor local. Deja `DISCORD_GUILD_ID` vacío salvo que necesites retirar comandos antiguos del servidor de pruebas.
4. Arranca el contenedor y comprueba su estado.

   ```sh
   docker compose up -d --build --wait
   docker compose ps
   ```

Al arrancar, el bot intenta adoptar el nombre **DJ SF** y registra los seis comandos globales para servidores. Para detener tu instancia, ejecuta `docker compose stop bot`.

> [!WARNING]
> Mantén el token fuera del repositorio, las imágenes y los registros. Evita ejecutar la misma cuenta de bot simultáneamente en Docker local y Cloudflare.

<details>
<summary><strong>Compilación AOT y pruebas sin credenciales</strong></summary>

El [Dockerfile](Dockerfile) usa el compilador experimental [Bun AOT](https://bun.com/docs/compiler/aot) de Bun 1.5. Compila el programa en una etapa aislada y reutiliza el runtime de Bun. Las bibliotecas nativas de voz se cargan desde las dependencias de producción.

```sh
docker build -t dj-sf:aot .
docker run --rm --network none dj-sf:aot bun --aot-program-file /app/dj-sf.aot diagnose
docker build --target test -t dj-sf:test .
docker run --rm --network none dj-sf:test
```

El diagnóstico comprueba las dependencias de voz y procesa un tono local. Para probar YouTube, omite `--network none` y añade una búsqueda o URL después de `diagnose`. Esta prueba no abre una sesión de Discord.

</details>

<details>
<summary><strong>Despliegue en Cloudflare</strong></summary>

El [Worker](cloudflare/src/index.ts) usa un Durable Object para supervisar una instancia de Cloudflare Containers. Cada dos minutos comprueba si debe iniciarla, mantenerla o sustituirla. El bot se conecta directamente al Gateway de Discord.

Desde la carpeta [cloudflare](cloudflare), instala las dependencias con `bun install --frozen-lockfile`. En Windows, con Docker Desktop activo, ejecuta `.\Publicar.ps1 -SoloValidar` para comprobar la configuración sin publicar.

Para subir la imagen, guarda el ID de cuenta en `cloudflare/.account-id` y ejecuta `.\Publicar.ps1 -TokenOculto` desde la carpeta `cloudflare`. Introduce la credencial de despliegue en el campo oculto. La subida al registro y la activación del Worker son pasos independientes. Comprueba qué imagen y comando de arranque usa la versión que vas a activar.

</details>
