# Comprobar la integridad del archivo evaluado

## Why

La evaluación de cada fuente registra el SHA-256 del archivo revisado, pero ningún código comprueba que el archivo que se carga sea ese (hallazgo H18; `src/cci/ingest.py`, `sources/README.md:8`). Un archivo distinto cargado con un manifiesto y una evaluación aprobados produciría indicadores «aprobados». Decisión aprobada el 6-12-2026.

## What Changes

- La evaluación declara el SHA-256 del archivo aprobado en un campo legible por máquina.
- La carga y el cálculo de indicadores fallan si el hash del archivo no coincide.

## Capabilities

### Modified Capabilities

- `public-survey-ingestion`: se añade el requisito de integridad del archivo evaluado.

## Impact

`src/cci/evaluation.py`, `src/cci/ingest.py` o `src/cci/transform.py`, `sources/*/evaluation.yaml` y sus pruebas. Cambiar `evaluation.yaml` no altera la versión de datos, que depende del archivo y del manifiesto.
