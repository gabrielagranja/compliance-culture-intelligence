import pytest

from cci.storage import DataLayout, LayoutError, Origin, PublicStage


def test_ensure_creates_every_stage_and_pulse_directory(tmp_path):
    layout = DataLayout(tmp_path).ensure()
    for path in layout.all_dirs().values():
        assert path.is_dir()
    assert layout.pulse_dir == tmp_path / "pulse_simulated"
    assert layout.public_stage_dir(PublicStage.RAW, "survey") == tmp_path / "public" / "raw" / "survey"


def test_public_and_pulse_directories_do_not_overlap(tmp_path):
    layout = DataLayout(tmp_path)
    layout.check_no_overlap()
    pulse = layout.pulse_dir.resolve()
    for stage in PublicStage:
        public = layout.public_stage_dir(stage, "survey").resolve()
        assert not public.is_relative_to(pulse)
        assert not pulse.is_relative_to(public)


def test_every_directory_belongs_to_exactly_one_origin(tmp_path):
    layout = DataLayout(tmp_path)
    public_root = layout.origin_dir(Origin.PUBLIC)
    for name, path in layout.all_dirs().items():
        inside_public = path.is_relative_to(public_root)
        inside_pulse = path.is_relative_to(layout.pulse_dir)
        assert inside_public != inside_pulse, name


@pytest.mark.parametrize("source_id", ["", "..", "a/b", "a\\b"])
def test_source_id_cannot_escape_its_stage(tmp_path, source_id):
    with pytest.raises(LayoutError):
        DataLayout(tmp_path).public_stage_dir(PublicStage.RAW, source_id)
