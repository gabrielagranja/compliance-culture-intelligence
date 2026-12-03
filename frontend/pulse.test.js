const test = require('node:test');
const assert = require('node:assert/strict');
const pulse = require('./pulse.js');

test('the client draft contains twelve distinct questions across eight dimensions', () => {
  assert.equal(pulse.questions.length, 12);
  assert.equal(new Set(pulse.questions.map(q => q.id)).size, 12);
  assert.equal(new Set(pulse.questions.map(q => q.dimension)).size, 8);
});

test('unknown is a valid response; missing, blank and out-of-range values block progression', () => {
  assert.deepEqual(pulse.missingAnswers({ P01: 'unknown', P02: '5' }, ['P01', 'P02']), []);
  for (const value of [undefined, null, '', 0, '6', 'NaN', ['1'], { value: '1' }]) {
    assert.deepEqual(pulse.missingAnswers({ P01: value }, ['P01']), ['P01']);
  }
  assert.equal(pulse.isValidArea('real-employee-email@example.com'), false);
});

test('a single small area triggers complementary suppression', () => {
  assert.deepEqual(pulse.protectedAreaIds([
    { id: 'large', responses: 18 }, { id: 'medium', responses: 8 }, { id: 'small', responses: 3 },
  ]), ['small', 'medium']);
  assert.deepEqual(pulse.report('direccion'), { status: 'protected' });
  assert.deepEqual(pulse.report('servicios'), { status: 'protected' });
});

test('five responses satisfy the group threshold, and two small groups remain protected', () => {
  assert.deepEqual(pulse.protectedAreaIds([{ id: 'a', responses: 5 }, { id: 'b', responses: 6 }]), []);
  assert.deepEqual(pulse.protectedAreaIds([{ id: 'a', responses: 4 }, { id: 'b', responses: 2 }, { id: 'c', responses: 8 }]), ['a', 'b']);
});

test('the demo dimension uses a mean of question percentages and keeps unknown separate', () => {
  const result = pulse.summarize([{ favorable: 4, valid: 5, unknown: 1 }, { favorable: 2, valid: 10, unknown: 0 }]);
  assert.equal(result.favorable, 50);
  assert.equal(result.valid, 15);
  assert.equal(result.unknown, 6.25);
});

test('a question below the valid-response threshold suppresses its dimension', () => {
  assert.equal(pulse.summarize([{ favorable: 3, valid: 4, unknown: 2 }, { favorable: 8, valid: 10, unknown: 0 }]).favorable, null);
  assert.equal(pulse.summarize([]).favorable, null);
  assert.equal(pulse.summarize([]).unknown, null);
});

test('the company fixture has explicit denominators and never fabricates unknown-area results', () => {
  const company = pulse.report();
  assert.equal(company.responses, 43);
  assert.equal(company.invited, 60);
  assert.equal(company.participation, 43 / 60 * 100);
  assert.equal(company.dimensions.length, 8);
  assert.equal(pulse.report('unrecognized').status, 'unavailable');
  for (const dimension of company.dimensions) {
    assert.ok(dimension.favorable >= 0 && dimension.favorable <= 100);
    assert.ok(dimension.unknown >= 0 && dimension.unknown <= 100);
  }
});
