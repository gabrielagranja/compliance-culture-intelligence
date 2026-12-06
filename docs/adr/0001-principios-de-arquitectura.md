# ADR 0001: Principios de arquitectura del MVP

**Estado:** aceptada · **Fecha:** 6-12-2026 · **Origen:** requisitos de Ethical Strategists ([acta](../session-notes/2026-12-06-requisitos-mvp-y-decisiones.md))

## Contexto

El MVP pasa a gestionar varias empresas clientes con resultados de cultura de cumplimiento de su plantilla. Un fallo de diseño expondría datos de una empresa a otra o de un grupo pequeño de personas.

## Decisión

1. **Aislamiento entre empresas:** ningún resultado privado se mezcla entre empresas; la autorización se aplica en la API y en el acceso a datos.
2. **Sin entrenamiento con datos de clientes:** los datos de clientes no se usan para entrenar, reentrenar ni ajustar modelos compartidos.
3. **Revisión humana:** ninguna recomendación generada por IA se publica sin la validación del consultor.
4. **Privacidad por diseño:** el anonimato se garantiza con la arquitectura y las reglas de acceso, no con instrucciones a un modelo.

Además: monolito modular, base de datos relacional y sin agentes autónomos en el MVP.

## Consecuencias

Cada capacidad nueva debe demostrar estos principios con pruebas automáticas (aislamiento, privacidad, publicación). Ver `openspec/changes/add-consultancy-mvp`.
