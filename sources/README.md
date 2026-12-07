# Fuentes de datos

Cada subcarpeta documenta una fuente con dos archivos versionados:

- `evaluation.yaml`: evaluación de los cinco criterios (relevancia, acceso, licencia, diccionario de variables y calidad), con su evidencia, sus limitaciones y el estado `candidate`, `approved` o `rejected`. Solo una fuente `approved` puede producir indicadores.
- `manifest.yaml`: contrato de columnas, reglas de exclusión, indicadores con sus valores favorables, denominador de participación si existe y limitaciones que acompañan a cada informe.

Los microdatos no se guardan aquí. Se conservan en `raw/`, que está fuera del control de versiones, y la evaluación declara el SHA-256 del archivo revisado en `approved_file_sha256`; la carga falla con cualquier otro archivo.

| Fuente | Estado | Uso |
| --- | --- | --- |
| [`malaysia_sme_ethics`](malaysia_sme_ethics/) | `approved` | Base de los indicadores de cultura ética (bloques B, C y D) según la orientación de Ethical Strategists del 3 de diciembre de 2026. |
| [`osh_pulse_2025`](osh_pulse_2025/) | `approved` | Contexto para España y la UE-27 sobre presión, acoso y voz, con indicadores ponderados, y datos para el modelo. GESIS la publica con disponibilidad 0 (datos y documentos para todo el mundo). |

Los archivos brutos pueden ser CSV o SPSS (`.sav`). En los `.sav` se usan los códigos almacenados, no las etiquetas. La capa validada conserva solo las columnas que declara el contrato.

## Calcular los indicadores de una fuente

Con el CSV original en `raw/`:

```bash
uv run cci indicator \
  --manifest sources/malaysia_sme_ethics/manifest.yaml \
  --data "raw/dataset ethical culture and financial reporting quality.csv" \
  --evaluation sources/malaysia_sme_ethics/evaluation.yaml
```

Los informes se escriben en `data/public/aggregated/malaysia_sme_ethics/<versión>/`, también fuera del control de versiones.
