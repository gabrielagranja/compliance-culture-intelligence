# ADR 0005: Stack de backend y persistencia

**Estado:** propuesta · **Fecha:** 6-12-2026 · **Pendiente de:** aprobación de Gabriela

## Contexto

El servidor actual (`src/cci/server.py`, 129 líneas, biblioteca estándar) sirve un único endpoint sin autenticación ni validación declarativa. El MVP necesita unas 15 rutas con roles, aislamiento entre empresas y contratos, y una base de datos multiempresa. Stack instalado: Python 3.11 con pandas, scikit-learn, matplotlib, pyreadstat, pyyaml, anthropic y openai; React 19, TypeScript, Vite y Vitest.

## Propuesta

| Añadir | Motivo |
| --- | --- |
| FastAPI, Pydantic y uvicorn | Rutas con validación, dependencias de autorización y contratos; el servidor actual se migra conservando su contrato y sus pruebas |
| SQLAlchemy (Core u ORM ligero) con SQLite | Base de datos local y reproducible, migrable a PostgreSQL |
| Recharts | Gráficos de evolución; siempre con tabla equivalente |

| No añadir ahora | Motivo |
| --- | --- |
| Tailwind CSS | Rehacer estilos no aporta funcionalidad; el rediseño puede hacerse con CSS y tokens |
| Alembic | La base de demo se regenera desde la semilla; las migraciones aportan con datos que conservar |
| Faker | No se generan nombres ni identificadores; el generador usa `random.Random` con semilla |
| Seaborn | Matplotlib basta |
| ReportLab | El informe puede ser HTML imprimible |
| Playwright | Coste de navegadores en CI; una prueba local del recorrido principal si hay tiempo |

Alternativa considerada: ampliar el servidor actual. Se descarta por el enrutado manual, la ausencia de validación y el coste de añadir autorización por ruta.

## Consecuencias

Cuatro dependencias de ejecución nuevas, que hay que registrar en `docs/development-dependency-review.md` y auditar.
