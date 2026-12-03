(function () {
  'use strict';
  const model = window.PulseDemo;
  const root = document.getElementById('pulse-content');
  const state = { step: 0, area: '', answers: {}, comment: '' };
  const labels = ['Totalmente en desacuerdo', 'En desacuerdo', 'Ni de acuerdo ni en desacuerdo', 'De acuerdo', 'Totalmente de acuerdo'];
  const blocks = ['Valores que se ven.', 'Condiciones para actuar.', 'Espacio para hablar.'];
  const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const percent = value => value === null ? 'No disponible' : `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(value)} %`;

  function go(step) {
    state.step = step;
    render();
    document.getElementById('pulse-step-heading').focus();
  }

  function renderQuestion(question) {
    const options = labels.map((label, index) => `<label class="scale-option"><input type="radio" name="${question.id}" value="${index + 1}" ${String(state.answers[question.id]) === String(index + 1) ? 'checked' : ''}><span class="scale-value">${index + 1}</span><span>${label}</span></label>`).join('');
    return `<fieldset class="pulse-question" id="field-${question.id}" aria-describedby="error-${question.id}"><legend><span class="question-id">${question.id} · ${escape(model.dimensions[question.dimension])}</span>${escape(question.text)}</legend><div class="answer-scale">${options}<label class="scale-option unknown-option"><input type="radio" name="${question.id}" value="unknown" ${state.answers[question.id] === 'unknown' ? 'checked' : ''}><span>No lo sé</span></label></div><p class="field-error" id="error-${question.id}" hidden>Selecciona una respuesta o «No lo sé».</p></fieldset>`;
  }

  function render() {
    const answered = model.questions.length - model.missingAnswers(state.answers).length;
    let body;
    if (state.step === 0) {
      body = `<div class="pulse-intro"><p class="eyebrow">Antes de empezar</p><h2 id="pulse-step-heading" tabindex="-1">Tu perspectiva importa.</h2><p>Recorre las preguntas sobre el día a día de una empresa ficticia. Aquí estamos probando la experiencia, no recogiendo respuestas reales.</p><ul class="plain-facts"><li><strong>12 afirmaciones</strong><span>Responde de 1 a 5 o elige «No lo sé».</span></li><li><strong>Solo tu área</strong><span>Sin nombre, correo ni identificador personal.</span></li><li><strong>Una prueba local</strong><span>Las respuestas permanecen en esta pestaña y se borran al recargar.</span></li></ul><div class="form-field"><label for="pulse-area">Área de ejemplo</label><select id="pulse-area" aria-describedby="area-hint error-area"><option value="">Selecciona un área ficticia</option>${model.areas.map(area => `<option value="${area.id}" ${state.area === area.id ? 'selected' : ''}>${escape(area.label)}</option>`).join('')}</select><p class="hint" id="area-hint">Las áreas son ficticias y sirven para revisar el recorrido.</p><p id="error-area" class="field-error" hidden>Selecciona un área de ejemplo para continuar.</p></div><div class="form-actions"><button class="button primary" type="submit">Empezar la prueba <span aria-hidden="true">→</span></button><button class="button secondary" id="fill-example" type="button">Cargar un ejemplo</button></div></div>`;
    } else if (state.step <= 3) {
      const questions = model.questions.slice((state.step - 1) * 4, state.step * 4);
      body = `<div class="step-heading"><p class="eyebrow">Bloque ${state.step} de 3</p><h2 id="pulse-step-heading" tabindex="-1">${blocks[state.step - 1]}</h2><p>Piensa en una situación ficticia. Todas las afirmaciones tienen la opción «No lo sé».</p></div>${questions.map(renderQuestion).join('')}<div class="form-actions"><button class="button secondary" type="button" id="pulse-back">Anterior</button><button class="button primary" type="submit">${state.step === 3 ? 'Revisar la prueba' : 'Continuar'} <span aria-hidden="true">→</span></button></div>`;
    } else if (state.step === 4) {
      const area = model.areas.find(area => area.id === state.area);
      body = `<div class="pulse-intro"><p class="eyebrow">Último paso</p><h2 id="pulse-step-heading" tabindex="-1">Una idea para avanzar.</h2><p>Has respondido las 12 afirmaciones del borrador en el área ficticia de ${escape(area?.label ?? '')}.</p><div class="form-field"><label for="pulse-comment">¿Qué te ayudaría a hacer lo correcto con más facilidad en tu día a día? <span class="optional">Opcional</span></label><textarea id="pulse-comment" rows="4" maxlength="600" aria-describedby="comment-hint channel-hint"></textarea><p class="hint" id="comment-hint">Usa un ejemplo inventado. Evita nombres y detalles que identifiquen a alguien. Máximo 600 caracteres.</p></div><aside class="channel-notice" id="channel-hint"><strong>El Pulse no es un canal de denuncias.</strong><p>Para comunicar una irregularidad concreta, utiliza el canal ético de tu organización. Esta demostración no dispone de un canal conectado.</p></aside><p class="hint">Al finalizar verás una confirmación local. No se envían respuestas ni se incorporan a los resultados de ejemplo.</p><div class="form-actions"><button class="button secondary" id="pulse-back" type="button">Revisar respuestas</button><button class="button primary" type="submit">Finalizar la prueba</button></div></div>`;
    } else {
      body = `<div class="pulse-intro completion"><span class="completion-mark" aria-hidden="true">✓</span><p class="eyebrow">Recorrido completado</p><h2 id="pulse-step-heading" tabindex="-1">Gracias por probar el Pulse.</h2><p>Has completado la demostración. Las respuestas de prueba se han borrado y no se ha enviado información.</p><p>En el panel puedes explorar otro conjunto de datos ficticios para revisar cómo se presentarían los resultados agregados.</p><div class="form-actions"><a class="button primary" href="#resultados">Explorar los resultados <span aria-hidden="true">→</span></a><button class="button secondary" type="button" id="pulse-restart">Volver a probar</button></div></div>`;
    }
    root.innerHTML = `<div class="pulse-progress"><span id="pulse-progress-label">${state.step === 5 ? 'Prueba completada' : `${answered} de 12 afirmaciones respondidas`}</span><progress max="12" value="${state.step === 5 ? 12 : answered}" aria-labelledby="pulse-progress-label"></progress></div><form id="pulse-form" novalidate><div id="pulse-errors" class="form-errors" role="alert" tabindex="-1" hidden></div>${body}</form>`;
    const comment = document.getElementById('pulse-comment');
    if (comment) comment.value = state.comment;
    document.getElementById('pulse-area')?.addEventListener('change', event => { state.area = event.target.value; });
    for (const radio of root.querySelectorAll('input[type="radio"]')) radio.addEventListener('change', event => {
      state.answers[event.target.name] = event.target.value;
      const total = model.questions.length - model.missingAnswers(state.answers).length;
      document.getElementById('pulse-progress-label').textContent = `${total} de 12 afirmaciones respondidas`;
      root.querySelector('progress').value = total;
      document.getElementById(`error-${event.target.name}`).hidden = true;
      document.getElementById(`field-${event.target.name}`).removeAttribute('aria-invalid');
    });
    comment?.addEventListener('input', event => { state.comment = event.target.value; });
    document.getElementById('fill-example')?.addEventListener('click', () => {
      state.area = 'operaciones';
      state.answers = Object.fromEntries(model.questions.map((question, index) => [question.id, index === 9 ? 'unknown' : String(index % 3 + 3)]));
      go(4);
    });
    document.getElementById('pulse-back')?.addEventListener('click', () => go(state.step === 4 ? 1 : state.step - 1));
    document.getElementById('pulse-restart')?.addEventListener('click', () => go(0));
    document.getElementById('pulse-form').addEventListener('submit', event => {
      event.preventDefault();
      if (state.step === 0 && !model.isValidArea(state.area)) {
        document.getElementById('error-area').hidden = false;
        document.getElementById('pulse-area').setAttribute('aria-invalid', 'true');
        document.getElementById('pulse-area').focus();
        return;
      }
      const ids = state.step >= 1 && state.step <= 3
        ? model.questions.slice((state.step - 1) * 4, state.step * 4).map(question => question.id)
        : state.step === 4 ? model.questions.map(question => question.id) : [];
      const missing = model.missingAnswers(state.answers, ids);
      if (missing.length) {
        for (const id of missing) {
          const field = document.getElementById(`field-${id}`);
          if (field) { field.setAttribute('aria-invalid', 'true'); document.getElementById(`error-${id}`).hidden = false; }
        }
        const error = document.getElementById('pulse-errors');
        error.hidden = false;
        error.textContent = `Faltan ${missing.length} ${missing.length === 1 ? 'respuesta' : 'respuestas'}. Selecciona una opción o «No lo sé» para continuar.`;
        error.focus();
        return;
      }
      if (state.step === 4) { state.area = ''; state.answers = {}; state.comment = ''; }
      go(state.step + 1);
    });
  }

  function renderResults() {
    const areaId = document.getElementById('results-area').value;
    const mode = document.getElementById('results-mode').value;
    const target = document.getElementById('results-content');
    if (mode === 'empty') {
      target.innerHTML = `<div class="panel empty-state"><div class="focus-mark" aria-hidden="true"><i></i></div><h2>Aún no hay resultados para mostrar.</h2><p>Cuando exista un conjunto de respuestas válido, aparecerán aquí los indicadores y sus bases de cálculo.</p><a class="button secondary" href="#pulse">Revisar el recorrido del Pulse</a></div>`;
      return;
    }
    const data = model.report(areaId);
    if (data.status !== 'ready') {
      target.innerHTML = `<div class="panel empty-state protected-state"><p class="eyebrow">Protección de grupos</p><h2>Este desglose se mantiene oculto.</h2><p>Se requiere un mínimo de cinco respuestas. También puede ocultarse un área adicional para evitar que un grupo pequeño se deduzca por diferencia.</p><p>Selecciona «Toda la empresa» u otra área para continuar con el ejemplo.</p></div>`;
      return;
    }
    const company = model.report();
    const rows = data.dimensions.map((dimension, index) => `<tr><th scope="row">${escape(dimension.label)}</th><td><span class="metric-number">${percent(dimension.favorable)}</span><span class="result-track" aria-hidden="true"><span style="width:${dimension.favorable ?? 0}%"></span></span></td>${areaId === 'all' ? '' : `<td>${percent(company.dimensions[index].favorable)}</td>`}<td>${percent(dimension.unknown)}</td></tr>`).join('');
    target.innerHTML = `<div class="metrics-strip" aria-label="Contexto del conjunto de demostración"><div><p class="eyebrow">Respuestas de ejemplo</p><p class="metric-value">${data.responses}</p><p>Registros ficticios</p></div><div><p class="eyebrow">Participación</p><p class="metric-value">${percent(data.participation)}</p><p>${data.responses} respuestas / ${data.invited} personas ficticias</p></div><div><p class="eyebrow">Dimensiones</p><p class="metric-value">8</p><p>Preguntas propias inspiradas en Kaptein</p></div></div><article class="panel"><div class="panel-heading"><div><p class="eyebrow">Lectura por dimensión</p><h2>Lo que muestra la escucha</h2></div><span class="status info">Datos simulados</span></div><div class="table-scroll" tabindex="0" role="region" aria-label="Indicadores por dimensión; tabla desplazable"><table class="results-table"><caption>Porcentajes favorables del ejemplo · ${escape(areaId === 'all' ? 'Toda la empresa' : model.areas.find(area => area.id === areaId).label)}</caption><thead><tr><th scope="col">Dimensión</th><th scope="col">${areaId === 'all' ? 'Favorable' : 'Área'}</th>${areaId === 'all' ? '' : '<th scope="col">Empresa</th>'}<th scope="col">No lo sé</th></tr></thead><tbody>${rows}</tbody></table></div><div class="data-footer"><span>Origen<strong>Simulado · fixture de interfaz</strong></span><span>Periodo<strong>Sin periodo real</strong></span><span>Cuestionario<strong>Borrador · 03/12/2026</strong></span></div></article><details class="methodology"><summary>Cómo leer este ejemplo</summary><p>Criterios provisionales para revisión: 4 y 5 como respuestas favorables; «No lo sé» fuera de la base favorable y mostrado aparte; media de los porcentajes de las preguntas de cada dimensión. Participación: respuestas recibidas sobre la plantilla ficticia. Las cifras no son resultados de una empresa real ni de un modelo entrenado.</p><p>El panel no combina las respuestas de prueba que introduzcas con los datos públicos. La supresión mostrada aquí es una demostración con datos ficticios; las garantías del servicio real deben verificarse antes de un piloto.</p></details><div class="closing-grid"><article class="closing-note"><p class="eyebrow">Devolver la escucha</p><h2>Lo que hemos escuchado.<br>Lo que vamos a hacer.</h2><p>Un espacio para acordar acciones, explicar prioridades y comunicar a la plantilla cómo se dará seguimiento. Contenido pendiente de definir con el cliente.</p></article><article class="closing-note"><p class="eyebrow">Pregunta abierta</p><h2>Temas que orientan la acción</h2><span class="status neutral">Modelo pendiente</span><p>Los temas agregados aparecerán cuando estén acordadas las etiquetas y el clasificador esté entrenado y evaluado. No se muestran respuestas individuales.</p></article></div>`;
  }

  document.getElementById('results-area').innerHTML = `<option value="all">Toda la empresa</option>${model.areas.map(area => `<option value="${area.id}">${escape(area.label)}</option>`).join('')}`;
  for (const id of ['results-area', 'results-mode']) document.getElementById(id).addEventListener('change', renderResults);
  render();
  renderResults();
})();
