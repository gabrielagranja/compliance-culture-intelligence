#!/bin/sh
set -eu

if [ ! -e "$CCI_DB_PATH" ]; then
  echo "Creating synthetic pilot database at $CCI_DB_PATH"
  cci pilot --db "$CCI_DB_PATH"
else
  echo "Using existing pilot database at $CCI_DB_PATH"
fi

exec cci api --db "$CCI_DB_PATH" --host 0.0.0.0 --port 8788 \
  --copilot-generator "$CCI_COPILOT_GENERATOR" --copilot-model "$CCI_OLLAMA_MODEL" \
  --hypotheses-generator "$CCI_HYPOTHESES_GENERATOR" --hypotheses-model "$CCI_OLLAMA_MODEL"
