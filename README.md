# compliance-culture-intelligence
Academic prototype for exploring aggregate indicators of compliance culture and asking questions about sample policies using an AI assistant that cites its sources.

Consulta [docs/governance.md](docs/governance.md) como fuente de verdad para el propósito, el público, el alcance y las responsabilidades del proyecto.

## Verificación local

La verificación reproducible del repositorio valida todos los cambios OpenSpec presentes en modo estricto. Requiere Node.js `22.20.0` o posterior y la CLI OpenSpec `2.2.0`:

```bash
npm install --global @fission-ai/openspec@2.2.0
openspec validate --changes --strict
```

En Windows PowerShell, si la política de ejecución bloquea el lanzador `.ps1`, usa `openspec.cmd validate --changes --strict`. Esta comprobación solo inspecciona documentación y especificaciones; no requiere secretos, APIs de IA ni descargas de microdatos. Las pruebas de ingesta quedan como tareas verificables de `add-survey-ingestion` hasta que exista código Python.
