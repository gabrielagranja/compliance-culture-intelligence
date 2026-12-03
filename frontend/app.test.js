const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function element(id = '') {
  const attributes = new Map();
  const classes = new Set();
  return {
    id, hidden: false, focused: false, dataset: {}, listeners: {},
    addEventListener(name, callback) { this.listeners[name] = callback; },
    setAttribute(name, value) { attributes.set(name, value); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    removeAttribute(name) { attributes.delete(name); },
    focus() { this.focused = true; },
    classList: {
      contains: name => classes.has(name),
      remove: name => classes.delete(name),
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); },
    },
  };
}

function setup(hash = '') {
  const views = ['resumen', 'pulse', 'resultados', 'fuentes', 'asistente'].map(element);
  const links = views.map(view => Object.assign(element(), { hash: `#${view.id}` }));
  const ids = Object.fromEntries(['navigation', 'source-filter', 'filter-result', 'workspace', ...views.map(v => `${v.id}-heading`)].map(id => [id, element(id)]));
  ids.navigation.querySelectorAll = () => links;
  const selectors = Object.fromEntries(['.menu-toggle', '.skip-link', '.composer'].map(s => [s, element()]));
  const sources = ['available', 'available', 'pending'].map(access => Object.assign(element(), { dataset: { access } }));
  const document = {
    querySelectorAll: selector => selector === '.view' ? views : sources,
    querySelector: selector => selectors[selector],
    getElementById: id => ids[id],
  };
  const events = {};
  const window = { location: { hash }, addEventListener: (name, callback) => { events[name] = callback; } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8'), { document, window });
  return { views, links, ids, selectors, sources, document, window, events };
}

test('a direct link opens its view, updates title and sets one active navigation link', () => {
  const ui = setup('#fuentes');
  assert.deepEqual(ui.views.map(v => !v.hidden), [false, false, false, true, false]);
  assert.equal(ui.document.title, 'Fuentes de datos · Compliance Culture Intelligence');
  assert.equal(ui.links.filter(l => l.getAttribute('aria-current') === 'page').length, 1);
  ui.window.location.hash = '#asistente';
  ui.events.hashchange();
  assert.equal(ui.ids['asistente-heading'].focused, true);
  assert.deepEqual(ui.views.map(v => !v.hidden), [false, false, false, false, true]);
});

test('unknown routes recover to the overview', () => {
  assert.deepEqual(setup('#unknown').views.map(v => !v.hidden), [true, false, false, false, false]);
});

test('source access filters display the matching sources and accessible count', () => {
  const ui = setup('#fuentes');
  for (const [value, expected, label] of [['pending', [false, false, true], '1 fuente'], ['available', [true, true, false], '2 fuentes'], ['all', [true, true, true], '3 fuentes']]) {
    ui.ids['source-filter'].listeners.change({ target: { value } });
    assert.deepEqual(ui.sources.map(s => !s.hidden), expected);
    assert.equal(ui.ids['filter-result'].textContent, label);
  }
});

test('Escape closes the expanded menu and returns focus to its toggle', () => {
  const ui = setup();
  const toggle = ui.selectors['.menu-toggle'];
  toggle.listeners.click();
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  ui.ids.navigation.listeners.keydown({ key: 'Escape' });
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(ui.ids.navigation.classList.contains('open'), false);
  assert.equal(toggle.focused, true);
});

test('skip link preserves the selected view and focuses the workspace', () => {
  const ui = setup('#asistente');
  let prevented = false;
  ui.selectors['.skip-link'].listeners.click({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(ui.ids.workspace.focused, true);
  assert.equal(ui.views[4].hidden, false);
});
