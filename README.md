# DJ-SF
Bot de música para Discord con YouTube, colas independientes por servidor, Bun 1.5, Docker y Cloudflare Containers.

## Uso en Discord

Entra en un canal de voz y ejecuta `/sf-play` con un nombre o un enlace de YouTube. Usa `/sf-queue`, `/sf-pause`, `/sf-resume`, `/sf-skip` y `/sf-stop` desde ese mismo canal. Cada servidor tiene una cola de hasta 25 pistas y una conexión de voz independiente.

## Ejecutar tu propia instancia

1. Crea un bot en [Discord Developer Portal](https://discord.com/developers/applications). Instálalo en el servidor con `bot` y `applications.commands`, y permite ver canales, enviar mensajes, conectarse y hablar.
2. Copia `.env.example` a `.env` y configura `DISCORD_TOKEN` localmente. Deja vacío `DISCORD_GUILD_ID` salvo para migrar comandos antiguos. Al iniciar, el programa intenta cambiar el nombre del bot a DJ SF.
3. Con Docker Desktop activo, ejecuta `docker compose up -d --build --wait`. Para detenerlo usa `docker compose stop bot`.

Usa contenido que tengas permiso para reproducir. Se admiten vídeos públicos de hasta 30 minutos, sin directos.

## Cloudflare

La carpeta `cloudflare` contiene el Worker y la configuración de Containers. Instala sus dependencias con `bun install --frozen-lockfile` dentro de esa carpeta. En Windows puedes validar con `.\Publicar.ps1 -SoloValidar`. Para subir solo la imagen, guarda el ID de tu cuenta en `cloudflare/.account-id` y usa `.\Publicar.ps1 -TokenOculto`. La activación del Worker es independiente. Evita ejecutar simultáneamente la copia local y la remota con el mismo bot.
