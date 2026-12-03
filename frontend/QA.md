# Revisión del prototipo — 3 de diciembre de 2026

## Ampliación: Pulse y resultados

Rama `feat/pulse-frontend-review`, basada en `dev` en `b8f7d8bab91c0384533373bcf884985dbe732fc5`.

- Sintaxis de `app.js`, `pulse.js` y `pulse-ui.js`: correcta.
- Doce pruebas de frontend con Node: correctas. Cubren navegación, filtros, preguntas, valores válidos, umbral mínimo, supresión complementaria y bases de cálculo separadas.
- Cuatro recorridos de integración en DOM con jsdom 27.0.1: correctos. Cubren el Pulse completo, errores, volver atrás, «No lo sé», texto opcional tratado como valor, borrado al finalizar, enlaces directos, preservación del borrador entre vistas, filtros, estados vacíos, grupos protegidos y ausencia del servicio del asistente.
- El harness bloquea intentos de `fetch`, telemetría con `sendBeacon` y acceso a almacenamiento persistente durante la prueba. No hace peticiones de red para cargar la aplicación: ejecuta sus archivos localmente en el DOM.
- Regresión Python en esta base: 88 pruebas correctas.
- El PNG conserva exactamente el SHA-256 de la versión anterior; se ha trasladado a un asset independiente. El manifiesto registra su procedencia y estado.
- La supresión complementaria del fixture oculta Servicios junto con Dirección para que esta última no se aísle por diferencia. El panel no muestra cifras de los grupos ocultos.
- OpenSpec estricto: cuatro cambios válidos y una prueba de entorno correcta, con telemetría desactivada.

**Límite de revisión:** el navegador remoto no alcanzó el servidor local (`ERR_CONNECTION_REFUSED`). No se han obtenido nuevas capturas ni verificado el renderizado, zoom, teclado en navegador real o lector de pantalla. La revisión visual de abajo continúa pendiente; el DOM simulado no sustituye esas pruebas. El cambio se entrega como propuesta de frontend para revisión.

OpenSpec se ejecuta con `OPENSPEC_TELEMETRY=0`, también configurado en el workflow del repositorio, para evitar su conexión de telemetría durante las comprobaciones.

## Evidencia anterior del shell

## Evidencia disponible

- JavaScript: sintaxis verificada y cinco pruebas de comportamiento correctas con Node 24.22.3.
- Navegación directa, ruta desconocida, filtro por acceso, Escape y foco del enlace de salto verificados mediante DOM mínimo.
- Verificaciones de la base `dev`: OpenSpec estricto correcto, prueba de entorno correcta y 34 pruebas de ingesta correctas con Python 3.12.16.
- Logo original positivo extraído del preview v0.2: PNG 2230 × 415, SHA-256 `0bf523fe399d05ba730b6e8700ed4617ba6e8f8947a6fa746611d1ae25f7b331`. Se conserva incrustado sin transformación y se dimensiona proporcionalmente por CSS.
- Blueprint v0.2 y preview suministrados en conversación. Los PDF originales citados por el blueprint, las fuentes y el arte final vectorial siguen pendientes.

Contraste calculado mediante luminancia relativa sRGB, sin redondear para evaluar el umbral:

| Uso | Texto o componente / fondo | Contraste |
| --- | --- | --- |
| Texto principal | `#10264D` / `#FFFFFF` | 14.93:1 |
| Texto principal en fondo | `#10264D` / `#F7F6F0` | 13.79:1 |
| Texto secundario | `#46566C` / `#FFFFFF` | 7.48:1 |
| Advertencia | `#704800` / `#FFF3D6` | 7.28:1 |
| Información | `#254C83` / `#EAF0FA` | 7.52:1 |
| Neutral y desactivado | `#46566C` / `#E7EBF0` | 6.25:1 |
| Foco | `#2859A1` / `#FFFFFF` | 6.92:1 |
| Borde de control | `#78889A` / `#FFFFFF` | 3.63:1 |
| Borde de control en marfil | `#78889A` / `#F7F6F0` | 3.35:1 |

Estos cálculos no acreditan accesibilidad completa. El verde de marca se usa como recurso gráfico; los estados incluyen texto explícito.

## Pendiente antes de aceptar la revisión visual

El navegador disponible no pudo acceder al servidor local; no se han obtenido capturas ni verificado el renderizado. Revisar en un navegador local:

- A 320, 768, 1024 y 1440 CSS px: ausencia de desplazamiento horizontal, legibilidad del logo y salto de línea de etiquetas.
- Zoom al 200 %: reflujo de cabecera, filtros, tarjetas y formulario.
- Teclado: Tab, Mayús+Tab, Enter, Escape, selector nativo y desplegables. Comprobar foco visible, orden y navegación con menú móvil.
- Lector de pantalla: títulos, navegación activa, anuncio del contador y descripción del asistente desactivado.
- Validación de marca: proporción y reserva del logo; tipografía definitiva cuando se aporten sus archivos autorizados.

## Límites funcionales

No se han definido cuentas ni permisos. Las fuentes son metadatos fechados de candidatos y no se leen desde el disco del usuario. Los indicadores y el asistente muestran estados pendientes. Los estados de carga y error del servicio deberán implementarse junto con el contrato real de integración.
