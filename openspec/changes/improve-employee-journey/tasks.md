# Tareas

## 1. Recorrido (implementado)

- [x] 1.1 Progreso sobre el total real (base, propias y abierta opcional) y pasos del recorrido con el área como paso previo.
- [x] 1.2 Envío fallido: mensaje sin texto técnico, foco en el aviso, respuestas conservadas y reintento con las mismas respuestas; agradecimiento solo tras la confirmación.
- [x] 1.3 Campaña cerrada durante la respuesta y enlace sin campaña abierta, con qué hacer.
- [x] 1.4 Identidad de la empresa sin logotipo simulado.
- [x] 1.5 Revisión en escritorio y móvil, y con teclado (orden de tabulación, foco en encabezados y avisos, grupos de opciones con leyenda).

## 2. Pendiente de decisión (véase `design.md`)

- [x] 2.1 «Prefiero no indicarlo» en el área. Aprobada por Gabriela el 13-12-2026 con la regla recomendada: una celda «Sin indicar» dentro de la partición de áreas, contada en el total de la empresa y en la supresión complementaria, nunca publicada como grupo. Implementada: la respuesta se guarda con el marcador `sin_indicar` (un registro técnico en `areas`, sin plantilla ni listado) y el cálculo la trata como celda oculta desde el principio, de modo que un grupo pequeño de personas sin área oculta una área más en lugar de poder deducirse por diferencia (también en preguntas y comentarios). Pruebas de propiedades en `tests/test_unspecified_area.py`. Limitación: los cruces demográficos siguen deshabilitados; antes de habilitarlos, el cruce debe incluir esta celda.
- [x] 2.2 Guardar y retomar más tarde. Aprobada el 13-12-2026 la alternativa recomendada, en su versión mínima: las respuestas se guardan en la sesión de la pestaña (`sessionStorage`), solo para el enlace de una campaña, sin identidad, se borran al enviar y desaparecen al cerrar la pestaña; no hay guardado en el servidor. Queda pendiente, y no se implementa, el guardado en el dispositivo con consentimiento y caducidad.
- [ ] 2.3 Condiciones antes de uso real del enlace y del QR.

## 3. Pendiente de verificación

- [ ] 3.1 Prueba con un lector de pantalla real (NVDA o VoiceOver) y en un teléfono real.
- [ ] 3.2 Prueba previa con 5 o 6 personas y ajustes con el cliente (#5).
