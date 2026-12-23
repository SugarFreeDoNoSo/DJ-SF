# M9 · Bot de música para Discord

## Why

Quien está en un canal de voz quiere pedir música por nombre o enlace de YouTube y controlar la reproducción desde Discord. El operador necesita arrancar el bot con Docker y Bun 1.5 sin instalar herramientas de audio en el equipo.

## What Changes

- Compilar el programa con Bun 1.5 durante la construcción de Docker.

- Incorporar un script de búsqueda y descarga de audio de YouTube.
- Gestionar reproducción, cola y controles por servidor con comandos de barra.
- Empaquetar el bot con Docker Compose y documentar cómo probarlo.
- Preparar un Worker de Cloudflare que gestione una instancia de Containers, con activación explícita por el operador.
- Desplegar en la cuenta elegida y verificar la transición desde Docker local, dejando al operador la introducción de credenciales.
- Identificar el bot como DJ SF y anteponer `sf-` a sus seis comandos.
- Publicar los seis comandos para todas las instalaciones en servidores. Facilitar la invitación directa a DJ SF y verificar el registro desde Cloudflare sin cambiar secretos.

## Capabilities

### New Capabilities

- `reproducir-musica-discord` — Buscar música y reproducirla en canales de voz de Discord.

## Impact

Proyecto independiente con alternativas de ejecución local y en Cloudflare. [Guía de uso](../../../docs/bot-discord.md) · [Diseño](design.md) · [Tareas](tasks.md)
