# Tareas

- [ ] 1.1 Calcular el Brier de referencia con la prevalencia de entrenamiento y el Brier skill score; verificar con un caso controlado y comprobar que coincide con el cálculo documentado (0,0693 en prueba con la ejecución `harassment-v1-57409af6cf1a`).
- [ ] 1.2 Añadir al informe la probabilidad media frente a la tasa observada y el aviso de calibración; verificar que la ficha lo incluye.
- [ ] 1.3 Marcar los subgrupos con menos positivos que `min_positives`; verificar que España queda marcada.
- [ ] 1.4 Exportar al panel el aviso de calibración y la muestra insuficiente; verificar en la vista de referencias que no se muestra ninguna probabilidad como riesgo.
- [ ] 1.5 Regenerar el panel sin reentrenar (o reentrenando con la misma semilla y configuración); verificar que las métricas de discriminación no cambian.
