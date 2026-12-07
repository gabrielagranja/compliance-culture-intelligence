# Tareas

## 1. Implementado

- [x] 1.1 Registrar arquitectura, vistas y límites de seguridad (`docs/frontend/react-stages-1-3.md`).
- [x] 1.2 Implementar navegación por hash y recorrido local del Pulse (`frontend/react/src/App.tsx`); verificar validación, borrado y texto abierto (`App.test.tsx`).
- [x] 1.3 Mostrar resultados agregados y protegidos desde `shared/pulse/demo-aggregated.json` (`Results.tsx`); verificar grupos protegidos y estado vacío (`App.test.tsx`, `ClientQuestions.test.tsx`).
- [x] 1.4 Mostrar estados de fuente y asistente con descarte de respuestas sin citas (`PublicIndicators.test.tsx`, `Assistant.test.tsx`).
- [x] 1.5 Añadir CI de frontend (`.github/workflows/react-frontend.yml`).

## 2. Pendiente

- [x] 2.1 Añadir pruebas de navegación por hash (`aria-current`, foco en el encabezado, enlace de salto) y de conservación de respuestas al retroceder. Cubierto en `Navigation.test.tsx`.
- [x] 2.2 Corregir las afirmaciones de Inicio que exceden lo verificado (`Home.tsx`, trazabilidad y calidad de la encuesta); verificar con una prueba que cada capacidad marcada «En la demo» tiene respaldo.
  - Se retiró «se reproduce desde cero con los mismos resultados».
  - La calidad de la encuesta se presenta como calculada sobre la fuente de Malasia; el mismo control sobre el Pulse llega con el piloto.
  - Cada capacidad «En la demo» enlaza a su vista, y `ClientQuestions.test.tsx` comprueba que esa vista la muestra.
- [x] 2.3 Desacoplar las pruebas de las cifras del dataset de demostración mediante fixtures (hallazgo H07). Los resultados y la priorización se prueban con `fixtures/campaign-results.json`. Las cifras de las fuentes públicas (OSH Pulse, Malasia) se mantienen: son datos de fuente verificados, no del dataset de demostración.
- [x] 2.4 Revisión en navegador real a 320–1440 px, zoom 200 %, teclado y lector de pantalla; registrar el resultado (antes tareas 1.6 de `add-frontend-shell` y 7 de `add-pulse-frontend`). Resultado en `add-consultancy-mvp/tasks.md`, «Cierre de 8.1 y 8.2». **Excepción:** la prueba con lector de pantalla real no se ha hecho.
