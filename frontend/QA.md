# Revisión del prototipo — 3 de diciembre de 2026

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
