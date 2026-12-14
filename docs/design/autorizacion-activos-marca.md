# Autorización y almacenamiento de activos de marca

**Estado:** uso en el piloto autorizado (7-12-2026); publicación fuera del piloto pendiente · **Fecha:** 6-12-2026, actualizado el 7-12-2026

## Situación

**Activos que ya están en Git** (desde los commits `ca64d6c` y `df85e85`), extraídos del material aportado por la usuaria:

| Archivo | SHA-256 (inicio) | Origen |
| --- | --- | --- |
| `frontend/assets/logos/wordmark-positive.png` | `0bf523fe…` | PNG del frontend anterior y vista previa v0.2 |
| `frontend/assets/dot/dot-original.png` | `41000fbd…` | Incrustado en `Ethical_Strategists_UI_preview_v0.2.html` |
| `frontend/assets/dot/dot-acompana.png` | `6cbf11fa…` | Incrustado en la misma vista previa |
| `frontend/assets/photos/cartera.webp` | `08aea7a9…` | Imagen generada con ChatGPT para el piloto (7-12-2026) |
| `frontend/assets/photos/analisis.webp` | `8eb6e2cd…` | Imagen generada con ChatGPT para el piloto (7-12-2026) |
| `frontend/assets/photos/pulse.webp` | `89914b93…` | Imagen generada con ChatGPT para el piloto (7-12-2026) |
| `frontend/assets/photos/inicio-consultoria.webp` | `8a316510…` | Imagen generada con Dot integrado, facilitada por Gabriela (8-12-2026); herramienta pendiente de confirmar |

**Carpeta `blueprint/`** (excluida en `.gitignore` desde el 6-12-2026): blueprint v0.2 en Markdown, vista previa HTML de 2 MB y una imagen. Se considera confidencial de forma provisional. El blueprint cita los manuales originales de identidad y de Dot.

**Repositorio:** la API pública de GitHub devuelve 404 para el repositorio sin autenticación, lo que indica que es privado. No se ha podido confirmar quién tiene acceso.

## Política (aprobada el 6-12-2026)

1. **Sin activos nuevos:** no se añaden activos de marca, HTML del cliente ni documentación de marca sin una autorización escrita registrada en este archivo.
2. **Exclusión:** `blueprint/` está en `.gitignore`. El material de marca original se guarda fuera del repositorio.
3. **Lo que sí se puede versionar sin comprometer al cliente:**
   - tokens de color derivados (`frontend/tokens.css`);
   - reglas de uso;
   - documentación funcional de diseño propia (`docs/design/`).
4. **Activos existentes:** se mantienen hasta la decisión. Si la autorización se deniega, se retiran del árbol en un commit. Reescribir el historial solo con autorización expresa y coordinación con todas las personas con acceso.
5. **`.agents/`:** se versiona solo `.agents/skills/`: skills de OpenSpec generadas, sin secretos (revisado el 6-12-2026). Documentar su regeneración con `openspec update`. No versionar cachés, configuraciones personales ni secretos.

## Registro de autorizaciones

| Fecha | Activo | Autoriza | Alcance (repositorio privado, público, presentación) |
| --- | --- | --- | --- |
| 7-12-2026 | Dirección creativa B, «Human Culture» | Gabriela y Alejandro | Piloto y repositorio privado |
| 7-12-2026 | `photos/cartera.webp`, `photos/analisis.webp`, `photos/pulse.webp` | Gabriela | Piloto y repositorio privado. **No** autoriza el uso público. |
| 8-12-2026 | `photos/inicio-consultoria.webp`, portada de Inicio de Alejandro con Dot en la escena (Figma «01 · Alejandro / Inicio», aprobada) | Gabriela | Piloto y repositorio privado; bienvenida de consultoría. **No** autoriza el uso público. |
| 8-12-2026 | Dot (`dot-acompana.png`, recortado a la cara) en el botón «Copilot IA» del espacio de consultoría, según el Figma aprobado | Gabriela | Piloto y repositorio privado. Modifica la prohibición «nunca como asistente» del manifiesto solo para ese botón; Dot sigue sin aparecer dentro de las respuestas del asistente, en resultados ni en casos sensibles. Conviene que Ethical Strategists, titular de la marca, lo ratifique. |
| 7-12-2026 | Dot original (`dot-original.png`, `dot-acompana.png`) en la bienvenida, la bienvenida de consultoría y el inicio del Pulse | Gabriela | Piloto y repositorio privado. Se mantienen las prohibiciones del manifiesto: nunca en resultados, casos sensibles, acoso, denuncias ni como asistente. |
| 7-12-2026 | Logotipo original (`wordmark-positive.png`) sobre fondo claro | Gabriela | Piloto y repositorio privado. Sin versión en negativo. |
| 14-12-2026 | Versión en blanco del logotipo sobre la cabecera azul de la encuesta y de las páginas públicas, obtenida por CSS (`filter`) del mismo PNG, sin archivo nuevo | Gabriela | Piloto y repositorio privado. El punto verde también queda en blanco; conviene sustituirlo por el arte final en negativo cuando Ethical Strategists lo facilite. |
| 14-12-2026 | Logos de las empresas cliente subidos por la consultora (REQ-29) | Gabriela | Se guardan en la base de datos de la aplicación, nunca en el repositorio. La consultora solo sube logos que la empresa haya autorizado. |

**Procedencia de las fotografías.** Son imágenes fotorrealistas generadas con ChatGPT para el MVP. Muestran escenas ficticias: no son empleados ni instalaciones reales, y no contienen logotipo, Dot, texto ni componentes de interfaz. **No tienen licencia de stock** y no se presentan como fotografía real; el pie de cada imagen dice «Imagen generada con IA» (decisión de Gabriela, 13-12-2026: se retira «escena ficticia» y «para el piloto» del pie, también en el portal del cliente; las fotos que se sustituyan por imágenes reales no llevarán ese pie). Ubicación según el README de los activos: `cartera.webp` en la bienvenida de consultoría, `analisis.webp` como banda de resultados y del portal, y `pulse.webp` en el inicio del Pulse. Ese README y las imágenes llegaron adjuntos en la sesión del 7-12-2026; la carpeta `blueprint/human-culture-assets/` no estaba en el disco, y `blueprint/` sigue excluida de Git. Las huellas SHA-256 completas están en `frontend/assets/manifest.json`.

**Nota del 12-12-2026 (Gabriela):** el banner superior de la bienvenida del Pulse usa `photos/pulse.webp` sin pie de foto y, por ahora, sin Dot. El resto de las fotografías conserva su pie.

**Pendiente:** autorización para cualquier uso fuera del piloto (presentación pública, repositorio público), y el arte final del logotipo y de Dot.

**Nota del 13-12-2026 (#94):** el portal del cliente no usa Dot. Ninguna autorización registrada lo cubre, y el portal muestra resultados, donde el manifiesto lo prohíbe. Pendiente de decidir si Dot puede aparecer, de forma discreta, en la bienvenida o en un estado vacío del portal.
