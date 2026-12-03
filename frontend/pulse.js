(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PulseDemo = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  // Client draft, 2026-12-03. These labels and demo rules are versioned separately.
  const questionnaireVersion = 'client-draft-2026-12-03';
  const dimensions = [
    'Claridad', 'Congruencia de la dirección', 'Congruencia del mando directo',
    'Viabilidad', 'Apoyo', 'Transparencia', 'Capacidad de discusión', 'Sancionabilidad',
  ];
  const questions = [
    ['P01', 0, 'Sé cómo actuar cuando me surge una situación dudosa en el trabajo, como un regalo o un conflicto de interés.'],
    ['P02', 1, 'La dirección de la empresa actúa de acuerdo con los valores que comunica.'],
    ['P03', 2, 'Mi responsable directo hace lo mismo que pide a los demás.'],
    ['P04', 2, 'Cuando aprieta la presión por resultados, mi responsable sigue respetando las normas.'],
    ['P05', 3, 'Puedo alcanzar mis objetivos sin tener que saltarme normas ni procedimientos.'],
    ['P06', 3, 'Tengo el tiempo y los medios necesarios para hacer mi trabajo correctamente.'],
    ['P07', 4, 'Si dudo sobre qué es lo correcto, sé a quién preguntar y me siento cómodo/a haciéndolo.'],
    ['P08', 5, 'Si alguien de mi entorno hiciera algo incorrecto, probablemente se acabaría sabiendo.'],
    ['P09', 6, 'En mi equipo se puede hablar abiertamente de errores y dilemas.'],
    ['P10', 6, 'Podría plantear una preocupación sin temor a que me perjudique.'],
    ['P11', 7, 'Cuando alguien actúa de forma poco ética, hay consecuencias, sea quien sea.'],
    ['P12', 7, 'Aquí se reconoce a quien hace lo correcto, aunque le cueste.'],
  ].map(([id, dimension, text]) => Object.freeze({ id, dimension, text }));
  const areas = [
    { id: 'operaciones', label: 'Operaciones', responses: 18, invited: 24 },
    { id: 'comercial', label: 'Comercial', responses: 14, invited: 20 },
    { id: 'servicios', label: 'Servicios', responses: 8, invited: 12 },
    { id: 'direccion', label: 'Dirección', responses: 3, invited: 4 },
  ];
  const minimumGroupSize = 5;
  const validAnswer = value => (typeof value === 'string' || typeof value === 'number')
    && ['1', '2', '3', '4', '5', 'unknown'].includes(String(value));

  function missingAnswers(answers, ids = questions.map(q => q.id)) {
    return ids.filter(id => !validAnswer(answers[id]));
  }

  function isValidArea(id) { return areas.some(area => area.id === id); }

  // Presentation of a synthetic fixture only. Real suppression belongs on the server.
  // Hide an additional group when a single hidden group could be isolated by subtraction.
  function protectedAreaIds(groups, minimum = minimumGroupSize) {
    const hidden = groups.filter(group => group.responses < minimum).map(group => group.id);
    if (hidden.length === 1) {
      const additional = groups.filter(group => !hidden.includes(group.id))
        .sort((a, b) => a.responses - b.responses || a.id.localeCompare(b.id))[0];
      if (additional) hidden.push(additional.id);
    }
    return hidden;
  }

  function summarize(counts) {
    const valid = counts.reduce((total, item) => total + item.valid, 0);
    const unknown = counts.reduce((total, item) => total + item.unknown, 0);
    const usable = counts.filter(item => item.valid >= minimumGroupSize);
    return {
      favorable: usable.length === counts.length && usable.length > 0
        ? usable.reduce((total, item) => total + item.favorable / item.valid * 100, 0) / usable.length
        : null,
      unknown: valid + unknown > 0 ? unknown / (valid + unknown) * 100 : null,
      valid,
    };
  }

  function fixtureCounts(area, questionIndex) {
    const rates = [0.83, 0.74, 0.79, 0.68, 0.64, 0.57, 0.79, 0.71, 0.72, 0.58, 0.65, 0.77];
    const offset = { operaciones: 0.02, comercial: -0.06, servicios: 0.04, direccion: 0.01 }[area.id];
    const unknown = questionIndex % 3 === 0 ? Math.floor(area.responses / 7) : 0;
    const valid = area.responses - unknown;
    return { valid, unknown, favorable: Math.max(0, Math.min(valid, Math.round(valid * (rates[questionIndex] + offset)))) };
  }

  function report(areaId = 'all') {
    if (areaId !== 'all' && !isValidArea(areaId)) return { status: 'unavailable' };
    if (protectedAreaIds(areas).includes(areaId)) return { status: 'protected' };
    const selected = areaId === 'all' ? areas : areas.filter(area => area.id === areaId);
    const counts = questions.map((question, index) => selected.reduce((sum, area) => {
      const item = fixtureCounts(area, index);
      return { valid: sum.valid + item.valid, unknown: sum.unknown + item.unknown, favorable: sum.favorable + item.favorable };
    }, { valid: 0, unknown: 0, favorable: 0 }));
    const responses = selected.reduce((sum, area) => sum + area.responses, 0);
    const invited = selected.reduce((sum, area) => sum + area.invited, 0);
    return {
      status: 'ready', responses, invited,
      participation: invited > 0 ? responses / invited * 100 : null,
      dimensions: dimensions.map((label, dimension) => ({
        label,
        items: questions.flatMap((q,i) => q.dimension === dimension && counts[i].valid >= minimumGroupSize ? [{ id:q.id, ...counts[i] }] : []),
        ...summarize(counts.filter((_, index) => questions[index].dimension === dimension)),
      })),
    };
  }

  return { questionnaireVersion, questions, dimensions, areas, minimumGroupSize, validAnswer, missingAnswers, isValidArea, protectedAreaIds, summarize, report };
});
