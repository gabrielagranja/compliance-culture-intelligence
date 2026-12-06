# Autorización y almacenamiento de activos de marca

**Estado:** autorización pendiente de confirmación · **Fecha:** 6-12-2026

## Situación

**Activos que ya están en Git** (desde los commits `ca64d6c` y `df85e85`), extraídos del material aportado por la usuaria:

| Archivo | SHA-256 (inicio) | Origen |
| --- | --- | --- |
| `frontend/assets/logos/wordmark-positive.png` | `0bf523fe…` | PNG del frontend anterior y vista previa v0.2 |
| `frontend/assets/dot/dot-original.png` | `41000fbd…` | Incrustado en `Ethical_Strategists_UI_preview_v0.2.html` |
| `frontend/assets/dot/dot-acompana.png` | `6cbf11fa…` | Incrustado en la misma vista previa |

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
| — | — | Pendiente | — |
