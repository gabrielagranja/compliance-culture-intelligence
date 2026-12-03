# Tareas

## 1. Configuración y datos

- [ ] 1.1 Añadir `scikit-learn` con uv y crear `models/harassment-v1.yaml` con población, variable objetivo, variables de entrada, variables solo de evaluación, partición, semillas, rejillas y margen de equidad; verificar con una prueba que la configuración carga y que una variable prohibida como variable de entrada hace fallar la carga.
- [ ] 1.2 Implementar la preparación del conjunto desde la capa validada de una fuente aprobada (asalariados, `b1_3` sí o no, «No sabe» excluido) y la codificación *one-hot* con «No sabe» y «Rechazo» como categorías; verificar con datos sintéticos el número de casos, la prevalencia y que una fuente no aprobada no se entrena.
- [ ] 1.3 Implementar la partición 70/15/15 estratificada por variable objetivo y país, con semilla; verificar que se reproduce, que los conjuntos no comparten `uniqid` y que la prevalencia es similar en los tres.

## 2. Entrenamiento

- [ ] 2.1 Implementar la línea base, la regresión logística, el *random forest* y el *gradient boosting* en `Pipeline` ajustados solo con entrenamiento y validación cruzada estratificada por PR-AUC; verificar con datos sintéticos con señal conocida que los modelos superan a la línea base.
- [ ] 2.2 Implementar la selección del modelo por PR-AUC en validación y el umbral que maximiza el F1 en validación; verificar que el conjunto de prueba no se usa en ningún ajuste (prueba con un conjunto de prueba alterado que no cambia la selección).

## 3. Evaluación

- [ ] 3.1 Implementar las métricas de prueba (PR-AUC con intervalo *bootstrap*, ROC-AUC, Brier, calibración, precisión, *recall*, F1 y matriz de confusión) y los mismos resultados para España; verificar los cálculos con casos controlados.
- [ ] 3.2 Implementar el análisis de errores por país, sector y tamaño y la comparación de equidad por sexo y edad con el margen configurado; verificar que una diferencia mayor que el margen se señala.
- [ ] 3.3 Implementar la importancia por permutación, las razones de probabilidades de la regresión logística y la ablación sin `b1_2`; verificar con datos sintéticos que la variable con señal aparece como la más importante.

## 4. Artefactos y documentación

- [ ] 4.1 Escribir en `data/models/<identificador>/` la configuración resuelta, las métricas, el informe con figuras, la ficha del modelo y el modelo serializado, y una salida agregada para el panel sin predicciones individuales; verificar con una prueba que la salida no contiene identificadores ni predicciones por caso.
- [ ] 4.2 Añadir el comando `cci train` y documentarlo en `README.md`; verificar que repetir la ejecución con la misma configuración y datos reproduce las métricas.
- [ ] 4.3 Ejecutar el experimento con los datos reales de OSH Pulse y revisar el informe y la ficha; verificar que recogen las métricas, España, la equidad, la ablación y las limitaciones.

## 5. Integración

- [ ] 5.1 Ejecutar la verificación documentada en `README.md` (OpenSpec estricto, pruebas Python y del frontend); verificar que todo pasa.

## Seguimiento del flujo

- Confirmar con Factoría F5 el encaje de la tarea y de las métricas con la rúbrica.
- La presentación de los factores asociados en el panel se tratará en el cambio de integración del frontend.
- Archivar el cambio cuando se cumplan los requisitos de revisión del proyecto.
