## 1. Bot de música para Discord

- [ ] 1.1 MUS-001 Buscar y descargar audio de YouTube
- [ ] 1.2 MUS-002 Reproducir y controlar la cola por servidor
- [ ] 1.3 MUS-003 Ejecutar en Docker con Bun 1.5
- [ ] 1.4 MUS-004 Verificar la escucha en Discord
- [ ] 1.5 MUS-005 Preparar el Worker y Cloudflare Containers sin publicar ni transferir credenciales
- [ ] 1.6 MUS-006 Desplegar el bot de música en la cuenta elegida por el operador
- [ ] 1.7 MUS-007 Renombrar el bot a DJ SF y migrar los comandos al prefijo sf-
- [ ] 1.8 MUS-008 Habilitar los seis comandos en cualquier servidor, publicar la invitación y comprobar el aislamiento
- [x] 1.9 MUS-009 Compilar el bot con Bun AOT en Docker y validar el audio sin credenciales
  - Docker Linux x64, Bun 1.5.0. Diagnóstico AOT sin red con 26 paquetes Opus, inicio sin token con salida 1 y 15 pruebas correctas en la etapa test. La reconstrucción reutilizó la compilación.
  - Búsqueda de YouTube con 494 paquetes Opus. El enlace directo al vídeo de prueba no estaba disponible en la comprobación inicial. Imagen de 832 152 234 bytes frente a 824 418 119 de la referencia anterior.
