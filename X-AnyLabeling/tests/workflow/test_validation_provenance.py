import sys
from types import SimpleNamespace

import pytest
import yaml

from anylabeling.services.workflow import validate
from anylabeling.services.workflow.project import Project, read_json, write_json


def make_run(project, name, snapshot_name):
    snapshot = project.root / "datasets" / snapshot_name
    (snapshot / "images" / "val").mkdir(parents=True)
    write_json(snapshot / "manifest.json", {
        "project": project.data, "images": [{"split": "val"}],
    })
    (snapshot / "data.yaml").write_text(yaml.safe_dump({
        "path": str(snapshot), "train": "images/train", "val": "images/val",
        "names": dict(enumerate(project.data["classes"])),
    }), encoding="utf-8")
    run = project.root / "runs" / name
    weights = run / "weights" / "best.pt"
    weights.parent.mkdir(parents=True)
    weights.write_bytes(b"checkpoint")
    (run / "args.yaml").write_text(yaml.safe_dump({
        "data": f"Z:\\old-project\\datasets\\{snapshot.name}\\data.yaml", "imgsz": 320, "iou": 0.55,
    }), encoding="utf-8")
    return snapshot, weights


def test_frozen_validation_binds_checkpoint_options_and_output(tmp_path, monkeypatch):
    project = Project.create(tmp_path / "project", "validation", "detect", ["first", "second"])
    snapshot, weights = make_run(project, "train_old", "20260101_000000_old")
    make_run(project, "train_new", "20260102_000000_new")
    (weights.parent.parent / "BoxPR_curve.png").write_bytes(b"old plot")

    class Model:
        task = "detect"
        names = {0: "first", 1: "second"}

        def __init__(self, filename):
            assert filename == str(weights)

        def val(self, **args):
            config = yaml.safe_load(open(args["data"], encoding="utf-8"))
            assert config["path"] == snapshot.as_posix()
            assert (args["imgsz"], args["conf"], args["iou"]) == (320, 0.001, 0.55)
            assert args["split"] == "val"
            return SimpleNamespace(speed={}, save_dir=weights.parent.parent)

    monkeypatch.setitem(sys.modules, "ultralytics", SimpleNamespace(YOLO=Model))
    run_id = "20260103_000000_12345678"
    record = validate.run(project.root, weights, imgsz=640, confidence=0.7, iou=0.8, run_id=run_id)
    assert record == read_json(project.root / "validation" / run_id / "metrics.json")
    assert record["snapshot"] == snapshot.name and record["training_run"] == "train_old"
    assert record["id"] == run_id and record["weights_sha256"]
    assert record["plots"] == []

    Model.names = {0: "second", 1: "first"}
    with pytest.raises(ValueError, match="类别编号"):
        validate.run(project.root, weights)


def test_frozen_run_rejects_missing_or_conflicting_provenance(tmp_path):
    project = Project.create(tmp_path / "project", "validation", "detect", ["first"])
    snapshot, weights = make_run(project, "train_old", "20260101_000000_old")
    request = project.root / "runs" / "train_old.json"
    write_json(request, {"action": "train", "args": {"data": "datasets/another/data.yaml"}})
    with pytest.raises(ValueError, match="彼此不一致"):
        validate.frozen_run(project, weights)

    write_json(request, {"action": "train", "args": {"data": f"datasets/{snapshot.name}/data.yaml", "imgsz": 416}})
    (weights.parent.parent / "args.yaml").unlink()
    assert validate.frozen_run(project, weights)["imgsz"] == 416
    request.unlink()
    with pytest.raises(ValueError, match="训练参数不完整"):
        validate.frozen_run(project, weights)
    with pytest.raises(ValueError, match="本项目训练任务"):
        validate.frozen_run(project, project.root / "models" / "external.pt")


def test_validation_result_is_exact_and_failed_jobs_do_not_inherit_metrics(tmp_path):
    from PyQt6 import QtCore

    from anylabeling.views.workflow.desktop_controller import DesktopController

    class Bridge(QtCore.QObject):
        workflow = SimpleNamespace()

        def publish_state(self):
            pass

    bridge = Bridge()
    controller = DesktopController(bridge)
    prior = {"id": "old", "weights": "old.pt", "snapshot": "old-data", "metrics": {"mAP": 0.99}}
    current = {"id": "this", "weights": "this.pt", "snapshot": "this-data", "metrics": {"mAP": 0.4}}
    write_json(tmp_path / "old" / "metrics.json", prior)
    output = tmp_path / "this"

    def reset():
        controller.validation = {**current, "status": "running", "logs": [], "run": str(output), "metrics": None}

    reset()
    controller.validation_finished(0, None)
    assert controller.validation["status"] == "failed" and controller.validation["metrics"] is None

    write_json(output / "metrics.json", current)
    reset()
    controller.validation_finished(1, None)
    assert controller.validation["status"] == "failed" and controller.validation["metrics"] is None

    reset()
    controller.validation_finished(0, None)
    assert controller.validation["status"] == "completed" and controller.validation["metrics"] == {"mAP": 0.4}

    reset()
    controller.validation["status"] = "stopped"
    controller.validation_error("crashed after kill")
    controller.validation_finished(1, None)
    assert controller.validation["status"] == "stopped" and controller.validation["metrics"] is None


def test_split_settings_rpc_and_training_gate(tmp_path):
    from PyQt6 import QtCore

    from anylabeling.views.workflow.desktop_controller import DesktopController

    project = Project.create(tmp_path / "project", "validation", "detect", ["first"])
    bridge = QtCore.QObject()
    bridge.workflow = SimpleNamespace(project=project)
    controller = DesktopController(bridge)
    assert controller.call("project_split_settings", {}) is None
    persisted = {"mode": "count", "count": 3, "ratio": 20, "seed": 17, "grouped": False}
    write_json(project.root / "splits.json", {"settings": persisted, "assignments": {"photo": "train"}})
    assert controller.call("project_split_settings", {}) == persisted
    write_json(project.root / "splits.json", {"settings": {**persisted, "grouped": "yes"}})
    assert controller.call("project_split_settings", {}) is None

    controller.ensure_switchable = lambda: None
    controller.validation_job = SimpleNamespace(state=lambda: QtCore.QProcess.ProcessState.Running)
    with pytest.raises(ValueError, match="验证正在运行"):
        controller.start_training({})
