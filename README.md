# compliance-culture-intelligence
Academic prototype for exploring aggregate indicators of compliance culture and asking questions about sample policies using an AI assistant that cites its sources.

Consulta [docs/governance.md](docs/governance.md) como fuente de verdad para el propósito, el público, el alcance y las responsabilidades del proyecto.

## Verificación local

La verificación reproducible del repositorio instala las dependencias fijadas, valida todos los cambios OpenSpec presentes en modo estricto y ejecuta una prueba mínima del entorno. Requiere Node.js `22.20.0` o posterior:

```bash
npm ci
npm run check
```

Los comandos individuales son `npm run lint` para validar OpenSpec con la CLI `2.2.0` y `npm test` para la prueba mínima. Esta comprobación solo inspecciona documentación y especificaciones; no requiere secretos, APIs de IA ni descargas de microdatos. Las pruebas de ingesta quedan como tareas verificables de `add-survey-ingestion` hasta que exista código de aplicación.

El detalle del audit de desarrollo y las alternativas pendientes para `tar` está en [la revisión de dependencias](docs/development-dependency-review.md).
