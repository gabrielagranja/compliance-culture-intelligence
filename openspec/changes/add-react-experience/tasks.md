# Tareas

## 1. Implementado

- [x] 1.1 Registrar arquitectura, vistas y límites de seguridad (`docs/frontend/react-stages-1-3.md`).
- [x] 1.2 Implementar navegación por hash y recorrido local del Pulse (`frontend/react/src/App.tsx`); verificar validación, borrado y texto abierto (`App.test.tsx`).
- [x] 1.3 Mostrar resultados agregados y protegidos desde `shared/pulse/demo-aggregated.json` (`Results.tsx`); verificar grupos protegidos y estado vacío (`App.test.tsx`, `ClientQuestions.test.tsx`).
- [x] 1.4 Mostrar estados de fuente y asistente con descarte de respuestas sin citas (`PublicIndicators.test.tsx`, `Assistant.test.tsx`).
- [x] 1.5 Añadir CI de frontend (`.github/workflows/react-frontend.yml`).

## 2. Pendiente

- [ ] 2.1 Añadir pruebas de navegación por hash (`aria-current`, foco en el encabezado, enlace de salto) y de conservación de respuestas al retroceder.
- [ ] 2.2 Corregir las afirmaciones de Inicio que exceden lo verificado (`Home.tsx`, trazabilidad y calidad de la encuesta); verificar con una prueba que cada capacidad marcada «En la demo» tiene respaldo.
- [ ] 2.3 Desacoplar las pruebas de las cifras del dataset de demostración mediante fixtures (hallazgo H07).
- [ ] 2.4 Revisión en navegador real a 320–1440 px, zoom 200 %, teclado y lector de pantalla; registrar el resultado (antes tareas 1.6 de `add-frontend-shell` y 7 de `add-pulse-frontend`).
