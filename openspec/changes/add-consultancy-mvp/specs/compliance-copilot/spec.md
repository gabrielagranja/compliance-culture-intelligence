## ADDED Requirements

### Requirement: Modo extractivo de respaldo
El Copilot SHALL conservar el modo extractivo de `policy-assistant` como línea base y como respaldo cuando el modelo de lenguaje no esté disponible, falle o no supere la verificación.

#### Scenario: Proveedor no disponible
- **WHEN** el proveedor generativo no responde o falta su credencial
- **THEN** el Copilot responde en modo extractivo e indica el modo usado

### Requirement: Respuesta generativa con evidencia verificable
El Copilot SHALL mostrar una respuesta generativa solo si cada cita existe literalmente en la evidencia recuperada y cada afirmación de la respuesta está respaldada por una frase citada. En caso contrario SHALL abstenerse o recurrir al modo extractivo.

#### Scenario: Afirmación sin respaldo
- **WHEN** el modelo añade una afirmación que ninguna frase citada respalda (caso A09)
- **THEN** la respuesta no se muestra como generada y se sustituye por la extractiva o por una abstención

### Requirement: Alcance y fuentes del Copilot
El Copilot SHALL mantener el control de alcance y las abstenciones de `policy-assistant`, y SHALL consultar solo el corpus documental autorizado y resultados agregados publicados de la empresa del usuario, nunca respuestas individuales ni segmentos protegidos.

#### Scenario: Pregunta sobre un segmento protegido
- **WHEN** se pregunta por los resultados de un área suprimida
- **THEN** el Copilot indica que el grupo está protegido y no da ningún valor

### Requirement: Evaluación antes de presentarlo como validado
El sistema SHALL evaluar cada proveedor generativo con el conjunto versionado de casos, incluidos los reservados, frente a la línea base extractiva, y SHALL presentar el Copilot como capacidad en evaluación hasta que Ethical Strategists revise los resultados. Para la demostración del MVP el proveedor es un modelo local servido por Ollama (decisión del 7-12-2026); Claude y GPT SHALL quedar preparados por configuración para evaluaciones futuras, sin contratar ninguna API comercial ahora.

#### Scenario: Comparación del modelo local
- **WHEN** se ejecuta la evaluación con el modelo local de Ollama
- **THEN** el informe lo compara con la línea base en abstenciones correctas, citas esperadas, respuestas sin respaldo, respuestas generativas mostradas, respaldos extractivos y afirmaciones no respaldadas detectadas

#### Scenario: Proveedor comercial sin credenciales
- **WHEN** se solicita la evaluación con Claude o con GPT sin credenciales autorizadas
- **THEN** no se realiza ninguna llamada y la evaluación queda registrada como pendiente
