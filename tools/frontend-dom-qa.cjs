// Optional DOM integration harness. jsdom is installed outside application dependencies.
// CCI_QA_MODULES=/path/to/qa/node_modules node tools/frontend-dom-qa.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require(require.resolve('jsdom', {
  paths: process.env.CCI_QA_MODULES ? [process.env.CCI_QA_MODULES] : [process.cwd()],
}));
const directory = path.resolve(__dirname, '../frontend');

function setup(hash) {
  const dom = new JSDOM(fs.readFileSync(path.join(directory, 'index.html'), 'utf8'), {
    url: `https://example.test/${hash}`, runScripts: 'outside-only', pretendToBeVisual: true,
  });
  const w = dom.window;
  w.fetch = () => { throw new Error('A local Pulse test must not send requests'); };
  w.navigator.sendBeacon = () => { throw new Error('A local Pulse test must not send telemetry'); };
  for (const storage of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(w, storage, { get() { throw new Error('Pulse answers must not persist'); } });
  }
  const errors = [];
  w.addEventListener('error', event => { errors.push(event.error); });
  for (const name of ['pulse.js', 'pulse-ui.js', 'app.js']) w.eval(fs.readFileSync(path.join(directory, name), 'utf8'));
  return {
    dom, w, d: w.document, errors,
    submit() { w.document.getElementById('pulse-form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); },
    change(element, value) { element.value = value; element.dispatchEvent(new w.Event('change', { bubbles: true })); },
    route(hash) { w.location.hash = hash; w.dispatchEvent(new w.Event('hashchange')); },
    finish() { assert.deepEqual(errors, []); dom.window.close(); },
  };
}

{
  const ui = setup('#pulse');
  assert.equal(ui.d.querySelectorAll('.view:not([hidden])').length, 1);
  ui.submit();
  assert.equal(ui.d.activeElement.id, 'pulse-area');
  assert.equal(ui.d.getElementById('error-area').hidden, false);
  ui.change(ui.d.getElementById('pulse-area'), 'operaciones');
  ui.submit();
  ui.submit();
  assert.equal(ui.d.activeElement.id, 'pulse-errors');
  assert.equal(ui.d.querySelectorAll('fieldset[aria-invalid="true"]').length, 4);
  for (let block = 0; block < 3; block += 1) {
    for (const field of ui.d.querySelectorAll('fieldset')) {
      const radio = field.querySelector('input[value="unknown"]');
      radio.checked = true;
      radio.dispatchEvent(new ui.w.Event('change', { bubbles: true }));
    }
    ui.submit();
  }
  assert.equal(ui.d.getElementById('pulse-comment').maxLength, 600);
  ui.d.getElementById('pulse-back').click();
  assert.equal(ui.d.querySelectorAll('input:checked').length, 4);
  for (let block = 0; block < 3; block += 1) ui.submit();
  ui.d.getElementById('pulse-comment').value = '<img src=x onerror=alert(1)>';
  ui.d.getElementById('pulse-comment').dispatchEvent(new ui.w.Event('input', { bubbles: true }));
  assert.equal(ui.d.querySelectorAll('#pulse-content img').length, 0);
  ui.submit();
  assert.match(ui.d.getElementById('pulse-step-heading').textContent, /Gracias/);
  assert.equal(ui.d.querySelectorAll('#pulse-content textarea').length, 0);
  ui.d.getElementById('pulse-restart').click();
  assert.equal(ui.d.getElementById('pulse-area').value, '');
  assert.match(ui.d.getElementById('pulse-progress-label').textContent, /0 de 12/);
  ui.finish();
  console.log('PASS: complete Pulse, errors, back navigation, unknowns, safe optional text and cleared state');
}

{
  const ui = setup('#pulse');
  ui.d.getElementById('fill-example').click();
  assert.ok(ui.d.getElementById('pulse-comment'));
  ui.route('#resultados');
  assert.equal(ui.d.querySelectorAll('.results-table tbody tr').length, 8);
  assert.match(ui.d.getElementById('results-content').textContent, /43 respuestas \/ 60/);
  ui.route('#pulse');
  assert.ok(ui.d.getElementById('pulse-comment'));
  ui.finish();
  console.log('PASS: sample shortcut and route changes preserve the local draft without changing panel data');
}

{
  const ui = setup('#resultados');
  for (const area of ['direccion', 'servicios']) {
    ui.change(ui.d.getElementById('results-area'), area);
    assert.ok(ui.d.querySelector('.protected-state'));
    assert.equal(ui.d.querySelector('.results-table'), null);
    assert.equal(ui.d.querySelector('.metrics-strip'), null);
  }
  ui.change(ui.d.getElementById('results-area'), 'comercial');
  assert.equal(ui.d.querySelectorAll('.results-table tbody tr').length, 8);
  ui.change(ui.d.getElementById('results-mode'), 'empty');
  assert.equal(ui.d.querySelector('.results-table'), null);
  assert.match(ui.d.getElementById('results-content').textContent, /Aún no hay resultados/);
  ui.finish();
  console.log('PASS: primary/complementary protection, area filter and empty results');
}

{
  const ui = setup('#resultados');
  const ids = [...ui.d.querySelectorAll('[id]')].map(element => element.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const link of ui.d.querySelectorAll('nav a')) assert.ok(ui.d.querySelector(link.hash));
  for (const input of ui.d.querySelectorAll('select')) assert.ok(ui.d.querySelector(`label[for="${input.id}"]`));
  assert.ok(ui.d.getElementById('question').disabled);
  ui.finish();
  console.log('PASS: unique IDs, navigation targets, filter labels and unavailable assistant');
}
