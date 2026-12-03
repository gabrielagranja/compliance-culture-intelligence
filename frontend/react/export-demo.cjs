// Export only publishable aggregates from the existing deterministic demo.
const model = require("../pulse.js");
const fs = require("node:fs");
const groups = [{ id: "all", label: "Toda la empresa" }, ...model.areas];
const output = groups.map(({ id, label }) => ({
  id,
  label,
  report: model.report(id),
}));
fs.writeFileSync(
  __dirname + "/src/results-demo.json",
  JSON.stringify(output, null, 2) + "\n",
);
