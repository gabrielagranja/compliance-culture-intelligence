# compliance-culture-intelligence
Academic prototype for exploring aggregate indicators of compliance culture and asking questions about sample policies using an AI assistant that cites its sources.

Consulta [docs/governance.md](docs/governance.md) como fuente de verdad para el propósito, el público, el alcance y las responsabilidades del proyecto.

## Verificación local

La verificación reproducible del repositorio tiene dos partes. Ninguna requiere secretos, APIs de IA ni descargas de microdatos.

**Especificaciones (Node.js `22.20.0` o posterior).** Instala las dependencias fijadas, valida todos los cambios OpenSpec en modo estricto y ejecuta una prueba mínima del entorno:

```bash
npm ci
npm run check
```

Los comandos individuales son `npm run lint` para validar OpenSpec con la CLI `2.2.0` y `npm test` para la prueba mínima.

**Código de ingesta (Python `3.11` o posterior, gestionado con [uv](https://docs.astral.sh/uv/)).** Instala las dependencias fijadas en `uv.lock` y ejecuta las pruebas, que usan solo datos sintéticos:

```bash
uv sync --locked
uv run pytest
```

## Validar un dataset local

Los microdatos se guardan fuera del control de versiones, en `raw/` o en `data/`, ambas ignoradas por Git. Para validar un CSV contra el contrato de su fuente:

```bash
uv run cci validate --contract <manifiesto.yaml> --data raw/<archivo>.csv --output data/public/validated/<fuente>/validation.json
```

El comando termina con código `0` si la validación pasa y con `1` si es bloqueante. El JSON recoge las filas recibidas, válidas e inválidas, las columnas ausentes y la fila, el identificador, la columna y el motivo de cada valor inválido. El formato del contrato está documentado en [src/cci/contract.py](src/cci/contract.py).

El detalle del audit de desarrollo y las alternativas pendientes para `tar` está en [la revisión de dependencias](docs/development-dependency-review.md).
