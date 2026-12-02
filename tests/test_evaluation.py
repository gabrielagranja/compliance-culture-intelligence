import pytest

from cci.evaluation import (
    CRITERIA,
    CandidateEvaluation,
    CriterionAssessment,
    EvaluationError,
    Status,
    load_evaluation,
    save_evaluation,
)


def _evaluation(criteria=None, status=Status.CANDIDATE):
    return CandidateEvaluation(
        source_id="example",
        name="Example survey",
        access_reference="https://example.org/dataset",
        consulted_on="2026-12-02",
        criteria=criteria or {},
        status=status,
    )


def _all_met():
    return {name: CriterionAssessment(met=True, evidence=f"{name} checked") for name in CRITERIA}


def test_new_candidate_is_not_usable_for_indicators():
    evaluation = _evaluation()
    assert evaluation.status is Status.CANDIDATE
    assert evaluation.unassessed_criteria() == list(CRITERIA)
    assert not evaluation.usable_for_indicators


def test_incomplete_evaluation_cannot_be_approved():
    criteria = _all_met()
    del criteria["license"]
    with pytest.raises(EvaluationError, match="license"):
        _evaluation(criteria).approve()


def test_criterion_without_evidence_counts_as_unassessed():
    criteria = _all_met()
    criteria["quality"] = CriterionAssessment(met=True, evidence="   ")
    evaluation = _evaluation(criteria)
    assert evaluation.unassessed_criteria() == ["quality"]
    assert not evaluation.can_be_approved()


def test_unmet_criterion_blocks_approval_but_allows_documented_rejection():
    criteria = _all_met()
    criteria["relevance"] = CriterionAssessment(
        met=False, evidence="Measures communication, not compliance."
    )
    evaluation = _evaluation(criteria)
    with pytest.raises(EvaluationError, match="relevance"):
        evaluation.approve()
    rejected = evaluation.reject("Not a compliance culture measure.")
    assert rejected.status is Status.REJECTED
    assert not rejected.usable_for_indicators


def test_rejection_requires_all_criteria_assessed_and_a_reason():
    with pytest.raises(EvaluationError, match="before assessing"):
        _evaluation({"license": CriterionAssessment(met=False, evidence="No license.")}).reject(
            "No license."
        )
    with pytest.raises(EvaluationError, match="reason"):
        _evaluation(_all_met()).reject("  ")


def test_complete_evaluation_can_be_approved_and_used():
    approved = _evaluation(_all_met()).approve("All criteria met.")
    assert approved.status is Status.APPROVED
    assert approved.usable_for_indicators


def test_approved_status_with_missing_evidence_is_rejected_on_load():
    with pytest.raises(EvaluationError, match="marked approved"):
        _evaluation({"license": CriterionAssessment(met=True, evidence="CC BY")}, Status.APPROVED)


def test_unknown_criterion_is_rejected():
    with pytest.raises(EvaluationError, match="Unknown criteria"):
        _evaluation({"popularity": CriterionAssessment(met=True, evidence="many downloads")})


def test_round_trip_through_yaml(tmp_path):
    path = tmp_path / "evaluation" / "example.yaml"
    original = _evaluation(_all_met()).approve("ok")
    save_evaluation(original, path)
    assert load_evaluation(path) == original


def test_yaml_with_missing_identity_fields_fails(tmp_path):
    path = tmp_path / "broken.yaml"
    path.write_text("name: Example\n", encoding="utf-8")
    with pytest.raises(EvaluationError, match="source_id"):
        load_evaluation(path)
