# Demo local con Docker Compose

Requiere Docker Desktop con el motor Linux activo. La interfaz se sirve en <http://127.0.0.1:8080/>; las dos API solo son accesibles desde la red interna de Compose a través del proxy de la interfaz. Usa exclusivamente el escenario sintético versionado y las políticas ficticias. La identidad `X-Demo-User` es de demostración, no autenticación.

## Arrancar y detener

Desde la raíz del repositorio:

```powershell
docker compose up --build -d
docker compose ps
```

El primer arranque crea `pilot.sqlite` en el volumen `cci-demo_pilot_data`. Los siguientes arranques conservan campañas, respuestas, revisiones y publicaciones: el script de entrada ejecuta `cci pilot` **solo si falta el archivo**. Si la base existe pero está dañada o tiene un esquema incompatible, la API falla; no la sustituye.

```powershell
docker compose stop       # conserva contenedores y volumen
docker compose start      # arranca sin reconstruir
docker compose down       # elimina contenedores y red, conserva el volumen
```

No uses `docker compose down -v` si quieres conservar la base. Tampoco ejecutes `cci pilot --db /app/data/pilot.sqlite` sobre una base existente: ese comando la borra y la regenera.

## Actualizar y respaldar

Antes de actualizar, detén la API y copia la base a una ubicación fuera del repositorio:

```powershell
docker compose stop api
docker compose cp api:/app/data/pilot.sqlite C:\ruta\segura\pilot-backup.sqlite
docker compose start api
```

Después de incorporar los cambios de código en tu rama, reconstruye y recrea los servicios:

```powershell
docker compose up --build -d
docker compose ps
```

El volumen persiste entre reconstrucciones y recreaciones. La aplicación aún no dispone de migraciones de esquema: si una versión futura cambia la base, revisa la compatibilidad antes de arrancarla con el volumen anterior. Para restaurar una copia, detén la API, copia el respaldo al contenedor con `docker compose cp C:\ruta\segura\pilot-backup.sqlite api:/app/data/pilot.sqlite` y vuelve a arrancar la API. Conserva el respaldo hasta comprobar la restauración.

## Ollama opcional en Windows

El modo predeterminado es `extractive` tanto para el Copilot como para el asistente documental; no necesita Ollama. Para probar el modelo local, instala Ollama en Windows y descarga `qwen2.5:7b-instruct`:

```powershell
ollama pull qwen2.5:7b-instruct
$env:CCI_COPILOT_GENERATOR = 'ollama'
$env:CCI_ASSISTANT_GENERATOR = 'ollama'
$env:CCI_HYPOTHESES_GENERATOR = 'ollama'
docker compose up -d --force-recreate api assistant
```

`CCI_COPILOT_GENERATOR` activa el Copilot, `CCI_ASSISTANT_GENERATOR` el asistente documental y `CCI_HYPOTHESES_GENERATOR` las «Ideas para investigar» de los hallazgos (BETA; pueden tardar varios minutos). Puedes activar cada uno por separado. El contenedor llega a Ollama en Windows mediante `http://host.docker.internal:11434`; no publica el puerto de Ollama ni añade otro contenedor. Comprueba que Ollama responde antes de activarlo: la API de consultoría recupera el modo extractivo si no conecta, pero el servicio documental no arranca con `ollama` si el modelo no está disponible. Para volver al modo predeterminado en la misma terminal:

```powershell
Remove-Item Env:CCI_COPILOT_GENERATOR, Env:CCI_ASSISTANT_GENERATOR, Env:CCI_HYPOTHESES_GENERATOR -ErrorAction SilentlyContinue
docker compose up -d --force-recreate api assistant
```

## Comprobaciones rápidas

```powershell
Invoke-RestMethod http://127.0.0.1:8080/api/v1/health
Invoke-RestMethod http://127.0.0.1:8080/api/v1/demo-users
Invoke-RestMethod -Method Post http://127.0.0.1:8080/api/policy-assistant -ContentType 'application/json' -Body (@{question='¿Dónde registro un obsequio?'} | ConvertTo-Json -Compress)
```

La primera ruta confirma que la API lee la base; la segunda prueba el proxy y las identidades sintéticas; la tercera prueba el asistente. Ninguna API tiene un puerto publicado directamente. Para consultar el estado interno, usa `docker compose ps` y `docker compose logs api assistant frontend`.

## Límite para producción

Esta configuración es solo una demo local. No hay autenticación real; cualquier cliente del puerto local puede elegir una identidad ficticia. SQLite y el generador de datos no tienen migraciones ni estrategia de concurrencia o copia de seguridad de producción. Nginx y los servidores internos carecen de TLS, gestión de secretos, observabilidad, endurecimiento y despliegue multiinstancia. Antes de usar datos reales se requieren decisiones de arquitectura y privacidad, autenticación, migraciones y una base de datos adecuada; no se debe exponer esta demo en una red pública.
