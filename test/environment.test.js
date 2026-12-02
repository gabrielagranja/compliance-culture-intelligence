const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const repositoryRoot = path.resolve(__dirname, '..');

test('the project foundation contains its required governance and OpenSpec files', () => {
  const requiredFiles = [
    'AGENTS.md',
    'README.md',
    'docs/governance.md',
    'openspec/config.yaml',
    'openspec/changes/add-survey-ingestion/proposal.md',
    'openspec/changes/add-survey-ingestion/specs/public-survey-ingestion/spec.md',
    '.github/workflows/ci.yml',
  ];

  for (const relativePath of requiredFiles) {
    assert.equal(
      fs.existsSync(path.join(repositoryRoot, relativePath)),
      true,
      `Missing required project file: ${relativePath}`,
    );
  }
});
