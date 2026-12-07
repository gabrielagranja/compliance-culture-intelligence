# Instrucciones para agentes y colaboradores

Este archivo es la fuente única de instrucciones para agentes de IA. `CLAUDE.md` solo lo referencia; no dupliques su contenido en otras configuraciones.

## Flujo de contribución

- Desarrolla cada cambio en una rama propia creada desde `dev`. Si depende de una PR sin integrar, apila la rama sobre ella y dilo en la PR.
- Dirige las pull requests de trabajo hacia `dev`. No integres sin la autorización de Gabriela.
- Mantén los microdatos, las credenciales, los secretos, los archivos temporales y los activos de marca no autorizados fuera del repositorio y de los commits (`docs/design/autorizacion-activos-marca.md`).
- Antes de abrir una pull request, ejecuta las verificaciones documentadas en `README.md` y revisa el estado de Git.

## Jerarquía documental

1. `docs/governance.md`: propósito, alcance, responsabilidades y decisiones pendientes.
2. `docs/product/requisitos-mvp.md`: requisitos del cliente, su estado y su trazabilidad.
3. `docs/adr/`: decisiones de arquitectura.
4. `openspec/specs/` (vigente) y `openspec/changes/` (en curso): comportamiento verificable. La validación de OpenSpec solo comprueba el formato; el cumplimiento se demuestra con código y pruebas.
5. `docs/session-notes/`: actas históricas. No se reescriben; se añaden notas de resolución.

## Colaboración con criterio experto

- Actúa como colaborador sénior de ingeniería, no como ejecutor. Cuestiona propuestas de arquitectura, stack, metodología o prioridades cuando haya motivo, aunque las plantee el equipo o el cliente.
- Para cada hallazgo relevante indica la evidencia, la criticidad, el impacto, las alternativas y la recomendación justificada.
- Somete a revisión cualquier cambio sustancial de requisitos del cliente o de decisiones aprobadas. No modifiques umbrales metodológicos ni recortes alcance por tu cuenta: la congelación del alcance la decide Gabriela.
- Cierra cada fase con un apartado «Revisión crítica y recomendaciones».

## Eficiencia

- Reutiliza la documentación versionada como memoria del proyecto; no repitas auditorías ni análisis de áreas sin cambios (usa `git status` y el diff).
- Lee solo los archivos relevantes. No uses subagentes ni revisiones paralelas sin una necesidad justificada.
- Resuelve de forma autónoma las decisiones menores, reversibles y dentro del alcance autorizado; detén solo el trabajo afectado por un riesgo crítico o una decisión humana.
- Verificación proporcional: pruebas del componente durante el desarrollo y verificación completa en integración y cierre. Nunca reduzcas las de seguridad, privacidad, aislamiento entre empresas o integridad estadística.
- Informa solo de lo útil para decidir: resultado, archivos, verificaciones, evidencias, riesgos, decisiones pendientes y siguiente tarea.

## Herramientas

Las skills de OpenSpec viven versionadas en `.agents/skills/` y se regeneran con `openspec update`. No crees copias en otras carpetas de configuración ni versiones cachés, configuraciones personales o secretos.
