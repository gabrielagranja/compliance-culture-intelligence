# Revisión de dependencias de desarrollo

**Revisado:** 2 de diciembre de 2026<br>
**Base:** `dev` en `3801556ab13d5d7e4f1ec7a2f9b3e496160938ec`<br>
**Alcance:** dependencias de `package-lock.json`; no incluye datos ni código del MVP.

## Actualización del 6 de diciembre de 2026

- **Corrección de la revisión anterior:** decía que el repositorio no tenía código de aplicación ni dependencias de ejecución. Desde entonces hay backend Python (`pyproject.toml`: pandas, scikit-learn, matplotlib, pyreadstat, pyyaml, anthropic y openai) y frontend React (`frontend/react/package.json`).
- **`npm audit`, en la raíz:**
  - todas las dependencias: 3 altas (`@fission-ai/openspec` → `skills` → `tar`) y 0 críticas;
  - solo producción: 0.
- **`npm audit`, en el frontend** (todas las dependencias y solo producción): 0.
- **Exposición real:** solo se alcanza al instalar skills de OpenSpec desde contenido no confiable; ni el CI ni `npm run check` recorren esa ruta.
- **Mitigación sin actualizaciones precipitadas:**
  - no instalar skills de origen externo;
  - mantener el override de `cross-spawn`;
  - reevaluar cuando `skills` admita `tar` 8.
- **Dependencias Python (7-12-2026):** `scripts/audit_python_deps.py` consulta con `pip-audit` 2.9.0 las advisories de PyPI y de OSV para cada versión fijada en `uv.lock`, incluidas las de otras plataformas y versiones de Python (por ejemplo, `scipy` 1.17.1 y 1.18.1). En total son 55 versiones y no hay ninguna vulnerabilidad conocida. Se ejecuta con `uv run --no-project python scripts/audit_python_deps.py` y en el workflow `Python dependency audit`, que se lanza en cada PR que toca dependencias y cada lunes. No es una comprobación obligatoria, para que una advisory nueva no bloquee trabajo ajeno.
  - **Límites de cobertura:**
    - solo detecta vulnerabilidades ya publicadas en esas dos bases;
    - no analiza las bibliotecas nativas incluidas en las ruedas binarias, como OpenBLAS en `numpy` y `scipy`;
    - no revisa el código fuente, la procedencia de los paquetes ni el propio proyecto;
    - no verifica los hashes de las ruedas, que sí comprueba `uv sync --locked`;
    - necesita acceso de red.
- **Dependencias añadidas con el [ADR 0005](adr/0005-stack-de-backend.md)** (6-12-2026, incremento 1 de `add-consultancy-mvp`), resueltas por `uv` para Python 3.11 y fijadas en `uv.lock`: `fastapi` 0.165.2 (con `starlette` 1.10.0 y `pydantic` 2.14.4, que ya llegaba por `anthropic`), `sqlalchemy` 2.1.10 y `uvicorn` 0.55.0; en desarrollo, `httpx` 0.29.0 para el cliente de pruebas. En el frontend, `wouter` 3.13.0 (router mínimo, sin dependencias de ejecución adicionales; `peerDependencies` de React `>=16.8.0`); `npm audit --omit=dev` del frontend: 0 vulnerabilidades. Incremento 2 (7-12-2026): `recharts` 3.11.3 y `react-is` 19.3.1 (dependencia par de Recharts, alineada con React 19.3.1), cargados solo en la vista de evolución; `npm audit --omit=dev`: 0 vulnerabilidades. Las advisories de Python se revisan ahora con el auditor descrito arriba. Incremento 3 (7-12-2026): `scipy` se declara explícitamente (`>=1.11`; fijada en 1.17.1 para Python 3.11 y 1.18.1 para 3.12 o posterior). Ya llegaba por `scikit-learn`; ahora la usa directamente la auditoría por programación lineal de la segmentación protegida (`scipy.optimize.linprog`, método HiGHS).

## Resultado

En la base, `npm ci` terminó correctamente y `npm audit --json` informó cuatro paquetes vulnerables a nivel de árbol: dos agregados como críticos y dos como altos. La causa crítica era `cross-spawn@7.0.6`; la ruta de `skills` llevaba a `tar@7.5.24` y a sus advisories altos y moderados.

En la rama de revisión se aplica un override limitado a `@fission-ai/openspec` que fija `cross-spawn@7.1.2`. El advisory se corrige desde `7.1.0`, dentro de la misma versión mayor. Tras el cambio, `npm audit --json` informa cero críticos y tres paquetes agregados como altos (`@fission-ai/openspec`, `skills` y `tar`). `npm audit --omit=dev --json` informa cero vulnerabilidades.

Todos los paquetes afectados son herramientas de desarrollo. El repositorio todavía no contiene dependencias de ejecución ni código de aplicación. La validación normal `openspec validate` no ejecuta los comandos de editor/workset que cargan `cross-spawn`, ni extrae archivos usando `tar`. La función de gestión de skills de OpenSpec sí alcanza `skills.installSkills`; el paquete `skills` utiliza `tar.x` al desplegar contenido de skills. Por ello, los fallos de extracción son relevantes si se instala contenido de skills no confiable, aunque no se activa en `npm run check`.

## Vulnerabilidad de `cross-spawn`

| Advisory | Gravedad | Dependencia y ruta en la base | Impacto y exposición | Solución |
| --- | --- | --- | --- | --- |
| [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) | Crítica | `@fission-ai/openspec@2.2.0` → `cross-spawn@7.0.6` | Inyección de comandos al invocar batch files en Windows con argumentos manipulados. El CI de Ubuntu y `npm run check` no recorren esta ruta; los comandos opcionales de OpenSpec que abren herramientas o actualizan la CLI sí cargan `cross-spawn`. | Corregido con override de `cross-spawn@7.1.2`; el advisory marca `7.1.0` como primera versión corregida. |

## Advisories de `tar`

Todos siguen la ruta `@fission-ai/openspec@2.2.0` → `skills@1.8.1` → `tar@7.5.24`. El audit los clasifica como altos salvo el advisory moderado señalado. Los impactos cubren escapes de extracción mediante enlaces simbólicos, diferencias al interpretar cabeceras PAX/NUL, bloqueo de extracción y agotamiento de recursos.

| Advisory | Gravedad | Impacto reportado |
| --- | --- | --- |
| [GHSA-25mm-r35j-6hgm](https://github.com/advisories/GHSA-25mm-r35j-6hgm) | Alta | La extracción síncrona puede no completar el estado de una entrada que falla. |
| [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4) | Alta | Escape de contención por enlace simbólico anidado seguido de `..`. |
| [GHSA-jmj2-9c5q-vw73](https://github.com/advisories/GHSA-jmj2-9c5q-vw73) | Alta | Bypass de contención de enlaces con rutas de entrada que terminan en `/.`. |
| [GHSA-hqgx-p3r3-2cfg](https://github.com/advisories/GHSA-hqgx-p3r3-2cfg) | Alta | Diferencia de separadores de ruta permite escapar del directorio al extraer enlaces simbólicos. |
| [GHSA-gvrf-jx37-rjv5](https://github.com/advisories/GHSA-gvrf-jx37-rjv5) | Alta | La validación léxica de enlaces no sigue enlaces internos antes de resolver `..`. |
| [GHSA-6wwr-g865-f46r](https://github.com/advisories/GHSA-6wwr-g865-f46r) | Alta | Un destino de enlace anidado puede salir de la raíz de extracción. |
| [GHSA-4pf9-5fpx-xmr6](https://github.com/advisories/GHSA-4pf9-5fpx-xmr6) | Alta | Una cadena de enlaces dentro del archivo puede escapar del directorio. |
| [GHSA-3wwj-8j6r-q339](https://github.com/advisories/GHSA-3wwj-8j6r-q339) | Alta | Enlaces encadenados pueden crear destinos fuera del directorio. |
| [GHSA-98v3-7xjr-fg83](https://github.com/advisories/GHSA-98v3-7xjr-fg83) | Alta | La extracción asíncrona puede quedar bloqueada por una ruta de enlace relativa jerárquica. |
| [GHSA-wpwg-r92p-fjjh](https://github.com/advisories/GHSA-wpwg-r92p-fjjh) | Alta | Truncamiento NUL incompleto produce nombres distintos y fallos asíncronos. |
| [GHSA-rgjp-p5j7-w36x](https://github.com/advisories/GHSA-rgjp-p5j7-w36x) | Alta | El análisis por líneas de cabeceras PAX permite descartar o falsificar campos. |
| [GHSA-qv2w-fc3h-pm27](https://github.com/advisories/GHSA-qv2w-fc3h-pm27) | Alta | Diferencias de encuadre y precedencia de tamaños en cabeceras PAX/GNU. |
| [GHSA-p96f-8xj2-g85p](https://github.com/advisories/GHSA-p96f-8xj2-g85p) | Moderada | Reaplicación de tamaños PAX permite introducir contenido de metadatos como archivo. |
| [GHSA-mpg7-vg3p-wc3m](https://github.com/advisories/GHSA-mpg7-vg3p-wc3m) | Alta | Inyección de nueva línea en PAX puede falsificar atributos y sobrescribir rutas. |
| [GHSA-ffhw-4r4q-5cwv](https://github.com/advisories/GHSA-ffhw-4r4q-5cwv) | Alta | Una cabecera PAX global puede introducir `linkpath` y eludir validaciones estrictas. |
| [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp) | Alta | Reserva de rutas puede agotar CPU o memoria con un archivo pequeño. |
| [GHSA-72fp-85cc-g945](https://github.com/advisories/GHSA-72fp-85cc-g945) | Alta | Una cabecera zstd no soportada puede terminar el proceso con una excepción no capturada. |
| [GHSA-xm6h-2993-3ch9](https://github.com/advisories/GHSA-xm6h-2993-3ch9) | Alta | La profundidad de `linkpath` puede causar amplificación cuadrática de memoria. |
| [GHSA-9hmx-4f52-v64x](https://github.com/advisories/GHSA-9hmx-4f52-v64x) | Alta | El búfer de descompresión y las entradas vacías sin límite pueden agotar memoria. |

## Alternativas pendientes para `tar`

- El audit requiere al menos `tar@8.0.2` para cubrir todos los advisories del lockfile; el registro publica `tar@8.1.0`. El lock actual contiene `7.5.24`, y todas las versiones publicadas de la rama 7.x que declara `skills` permanecen afectadas.
- `skills@1.10.0`, la versión publicada más reciente consultada, todavía declara `tar: ^7.5.22`; actualizar `skills` dentro de la versión mayor 1.x no elimina el problema.
- Un override de `tar` a `8.1.0` cambia la versión mayor requerida por `skills`. Requiere probar las rutas de instalación y retirada de skills de OpenSpec en Windows y Linux antes de considerarlo compatible.
- npm propone como arreglo de árbol `@fission-ai/openspec@2.0.0`, que no depende de `skills`. Es una versión anterior a la fijada `2.2.0` y elimina funciones recientes de integración de skills; requiere confirmar el alcance de CLI que se quiere conservar.
- No se ejecutó `npm audit fix --force` ni se aplicó ninguno de esos cambios de versión mayor. El pendiente se cierra cuando upstream publique una combinación compatible, o tras revisar y aceptar una de las alternativas anteriores con pruebas de la funcionalidad afectada.

## Verificaciones de esta revisión

- `npm ci`: correcto con el lockfile actualizado.
- `npm run check`: correcto; OpenSpec estricto 1/1 y prueba mínima 1/1.
- `npm ls --all cross-spawn skills tar`: muestra `cross-spawn@7.1.2`, `skills@1.8.1` y `tar@7.5.24`.
- `npm audit --json`: tres agregados altos, cero críticos; el comando devuelve código 1 por los advisories pendientes de `tar`.
- `npm audit --omit=dev --json`: cero vulnerabilidades.
