# DJ-SF
Bot de música para Discord con YouTube, colas independientes por servidor, Bun 1.5, Docker y Cloudflare Containers.

## Uso en Discord

Entra en un canal de voz y ejecuta `/sf-play` con un nombre o un enlace de YouTube. Usa `/sf-queue`, `/sf-pause`, `/sf-resume`, `/sf-skip` y `/sf-stop` desde ese mismo canal. Cada servidor tiene una cola de hasta 25 pistas y una conexión de voz independiente.

## Ejecutar tu propia instancia

1. Crea un bot en [Discord Developer Portal](https://discord.com/developers/applications). Instálalo en el servidor con `bot` y `applications.commands`, y permite ver canales, enviar mensajes, conectarse y hablar.
2. Copia `.env.example` a `.env` y configura `DISCORD_TOKEN` localmente. Deja vacío `DISCORD_GUILD_ID` salvo para migrar comandos antiguos. Al iniciar, el programa intenta cambiar el nombre del bot a DJ SF.
3. Con Docker Desktop activo, ejecuta `docker compose up -d --build --wait`. Para detenerlo usa `docker compose stop bot`.

Usa contenido que tengas permiso para reproducir. Se admiten vídeos públicos de hasta 30 minutos, sin directos.

## Compilación Docker con Bun 1.5

Docker ejecuta [bun compile](https://bun.com/docs/compiler/aot) en una etapa aislada y reutiliza el mismo runtime de Bun para arrancar el programa AOT. El compilador es experimental. Discord.js y los módulos nativos de voz se cargan desde las dependencias de producción. BuildKit reutiliza la caché de paquetes y la compilación cuando no cambian sus entradas.

Para probar sin credenciales de Discord, ejecuta desde la raíz del proyecto

```sh
docker build -t dj-sf:aot .
docker run --rm --network none dj-sf:aot bun --aot-program-file /app/dj-sf.aot diagnose
docker build --target test -t dj-sf:test .
docker run --rm --network none dj-sf:test
```

El diagnóstico admite una búsqueda o enlace como argumento adicional con la red habilitada. Para comparar con el arranque original puedes usar `bun src/main.ts` dentro de la imagen. El Worker de Cloudflare sigue usando su propio programa de arranque.

## Cloudflare

La carpeta `cloudflare` contiene el Worker y la configuración de Containers. Instala sus dependencias con `bun install --frozen-lockfile` dentro de esa carpeta. En Windows puedes validar con `.\Publicar.ps1 -SoloValidar`. Para subir solo la imagen, guarda el ID de tu cuenta en `cloudflare/.account-id` y usa `.\Publicar.ps1 -TokenOculto`. La activación del Worker es independiente. Evita ejecutar simultáneamente la copia local y la remota con el mismo bot.
