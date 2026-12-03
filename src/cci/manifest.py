"""Source manifest: contract plus indicator configuration.

The manifest of an approved source (task 1.3) is one YAML file:

    source_id: example_survey
    contract:            # see cci.contract
      ...
    indicators:
      - id: q1_favorable
        column: Q1
        question: "Q1. My supervisor explains what is expected of me."
        favorable_values: [4, 5]       # shown in the panel as strengths
        non_substantive_values: [9]    # e.g. "don't know": reported, outside the base
        dimension: coherencia_valores  # optional; see cci.indicators.DIMENSIONS
        limitations: [...]             # optional; specific to this indicator
        population:                    # optional; records the indicator is computed on
          - {column: country, values: [ES]}
        population_label: España       # required when population is set
        weight_column: weight          # optional; survey weight for a weighted share
    participation_denominator:   # optional; omit when the source has none
      value: 400                 # questionnaires sent or people invited
      description: cuestionarios enviados
      evidence: Technical report, table 2
      respondents: 250           # optional; people who answered, if the file has only valid records
    limitations:
      - Declared perception of a convenience sample; not representative of any organisation.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import yaml

from cci.contract import ContractError, DataContract
from cci.indicators import IndicatorDefinition, IndicatorError, ParticipationDenominator


@dataclass(frozen=True)
class SourceManifest:
    source_id: str
    contract: DataContract
    indicators: tuple[IndicatorDefinition, ...] = ()
    participation_denominator: ParticipationDenominator | None = None
    limitations: tuple[str, ...] = ()

    def __post_init__(self) -> None:
        if self.contract.source_id != self.source_id:
            raise ContractError("The contract and the manifest declare different sources.")
        columns = {rule.name for rule in self.contract.columns}
        ids = [definition.indicator_id for definition in self.indicators]
        repeated = sorted({value for value in ids if ids.count(value) > 1})
        if repeated:
            raise IndicatorError(f"Duplicated indicator ids: {', '.join(repeated)}")
        for definition in self.indicators:
            for column in definition.referenced_columns:
                if column not in columns:
                    raise IndicatorError(
                        f"Indicator '{definition.indicator_id}' uses column '{column}', "
                        "which the contract does not declare."
                    )

    def indicator(self, indicator_id: str) -> IndicatorDefinition:
        for definition in self.indicators:
            if definition.indicator_id == indicator_id:
                return definition
        raise IndicatorError(f"Unknown indicator '{indicator_id}'.")


def load_manifest(path: Path) -> SourceManifest:
    with Path(path).open(encoding="utf-8") as handle:
        data = yaml.safe_load(handle) or {}
    source_id = str(data.get("source_id") or "")
    contract_data = data.get("contract", data)
    contract = DataContract.from_dict({**contract_data, "source_id": source_id})
    return SourceManifest(
        source_id=source_id,
        contract=contract,
        indicators=tuple(
            IndicatorDefinition.from_dict(source_id, item) for item in data.get("indicators") or ()
        ),
        participation_denominator=ParticipationDenominator.from_dict(data.get("participation_denominator")),
        limitations=tuple(str(item) for item in data.get("limitations") or ()),
    )
