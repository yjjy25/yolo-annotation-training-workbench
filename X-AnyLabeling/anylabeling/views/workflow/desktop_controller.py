"""Integrated editor RPC and local jobs, reusing X-AnyLabeling's YOLO worker."""
import json
import os
from pathlib import Path
import sys
import time

from PyQt6 import QtCore
from anylabeling.services.workflow import desktop as storage
from anylabeling.services.workflow.project import Project, read_json, write_json, template_hash


class DesktopController(QtCore.QObject):
    def __init__(self, bridge):
        super().__init__(bridge)
        self.bridge=bridge
        self.workflow=bridge.workflow
        self.job=None
        self.buffer=""
        self.training={"status":"idle","logs":[],"run":None}
        self.validation={"status":"idle","logs":[],"run":None,"metrics":None}
        self.validation_job=None
        self.validation_buffer=""
        from .export_job import ExportJob
        self.export_job=ExportJob(self)
        from .model_design_job import ModelDesignJob
        self.model_design_job=ModelDesignJob(self)
        self.video_job=None
        self.video_payload=None
        self.video_kind="import"

    def project(self):
        if not self.workflow.project:
            raise ValueError("请先新建或打开项目。")
        return self.workflow.project

    def call(self,method,args):
        if method in {"load_annotation", "save_annotation", "accept", "remove_image"}:
            expected_root = args.get("project_root")
            if expected_root is not None and (
                not isinstance(expected_root, str)
                or Path(expected_root).resolve() != self.project().root.resolve()
            ):
                raise ValueError("项目已切换，请在当前项目中重试。")
        if method=="training_model_catalog":
            from anylabeling.services.workflow.training_weights import training_catalog
            project=self.project()
            return training_catalog(project.root,project.data["task"])
        if method=="model_design_catalog":
            from anylabeling.services.workflow.model_design.core import catalog
            return catalog()
        if method=="model_design_revisions":
            root=self.project().root/"model_designs/revisions"
            return [{"id": p.parent.name} for p in sorted(root.glob("rev_*/report.json"),key=lambda p:p.stat().st_mtime,reverse=True)][:100]
        if method=="model_design_read":
            import re
            from anylabeling.services.workflow.project import read_json, digest
            revision=args.get("revision", "")
            if not isinstance(revision,str) or not re.fullmatch(r"rev_[a-f0-9]{32}",revision):
                raise ValueError("无效的设计修订。")
            folder=self.project().root/"model_designs/revisions"/revision
            report=read_json(folder/"report.json")
            if report.get("model_sha256")!=digest(folder/"model.yaml"):
                raise ValueError("设计配置已被修改，请重新检查。")
            report["model_path"]=str(folder/"model.yaml")
            return report
        if method=="model_design_start":
            self.ensure_switchable()
            return self.model_design_job.start(self.project(),args)
        if method=="model_design_status":
            return self.model_design_job.status(self.project())
        if method=="model_design_stop":
            self.model_design_job.stop()
            return True
        if method=="prepare_exit":
            self.model_design_job.stop()
            self.export_job.stop()
            self.stop_video()
            if self.video_job and not self.video_job.waitForFinished(2000):
                self.video_job.kill()
                self.video_job.waitForFinished(1000)
            self.stop_training()
            self.stop_validation()
            self.workflow.stop_predict()
            view=self.workflow.view
            if view.training_dialog:
                view.training_dialog.training_manager.stop_training(wait=True)
                manager=getattr(view.training_dialog,"export_manager",None)
                if manager:manager.stop_export(wait=True)
                view.training_dialog.environment_manager.cancel()
            if view.dirty and view.image_path:
                recovery=Path(os.environ["XAL_WORKBENCH_HOME"])/"recovery"
                flags={view.flag_widget.item(i).text():view.flag_widget.item(i).checkState()==QtCore.Qt.CheckState.Checked for i in range(view.flag_widget.count())}
                write_json(recovery/("advanced_"+str(time.time_ns())+".json"),{"imagePath":view.image_path,"shapes":[s.to_dict() for s in view.canvas.shapes],"flags":flags,"description":view.other_data.get("description","")})
            self.bridge.closing_requested=True
            # Exit only after drafts and owned jobs are handled above. Do not
            # re-enter modal close/save questions in the hidden Qt event loop.
            QtCore.QTimer.singleShot(150,lambda:QtCore.QCoreApplication.exit(0))
            return True
        if method=="create_project":
            self.ensure_switchable()
            project=storage.create_project(args)
            self.workflow.load_project(project.root)
            return {"root":str(project.root)}
        if method=="open_project":
            self.ensure_switchable()
            self.workflow.load_project(Path(args["path"]).parent)
            return True
        if method in {"export_project", "import_project"}:
            self.ensure_switchable()
            if self.validation_job and self.validation_job.state()!=QtCore.QProcess.ProcessState.NotRunning:
                raise ValueError("验证正在运行，请完成或停止后再迁移项目。")
            from anylabeling.services.workflow.project_transfer import export_project, import_project
            if method=="export_project":
                return export_project(self.project(),args)
            result=import_project(args)
            # The Electron canvas owns initial loading. Avoid hidden native label
            # dialogs stalling an otherwise completed import.
            self.workflow.load_project(Path(result["root"]), load_image=False)
            return result
        if method=="load_annotation":
            return storage.load_annotation(self.project(),args["name"])
        if method=="import_video":
            return self.start_video(args)
        if method=="video_status":
            return self.video_status()
        if method=="stop_video":
            self.stop_video()
            return True
        if method=="video_sequences":
            from anylabeling.services.workflow.video import sequences
            return sequences(self.project())
        if method=="create_tracking":
            self.ensure_switchable()
            from anylabeling.services.workflow.tracking import create_session
            result=create_session(self.project(),args)
            self.workflow.last_count=None
            return result
        if method=="import_images":
            self.ensure_switchable()
            from anylabeling.services.workflow.import_data import import_images
            result=import_images(self.project(),args)
            self.workflow.last_count=None
            return result
        if method=="start_tracking":
            return self.start_tracking(args)
        if method=="seek_tracking":
            self.stop_video()
            if self.video_job and self.video_job.state()!=QtCore.QProcess.ProcessState.NotRunning:
                if not self.video_job.waitForFinished(4000):raise ValueError("正在暂停追踪，请稍后再次定位。")
            self.ensure_switchable()
            from anylabeling.services.workflow.video_workspace import seek_frame
            return seek_frame(self.project(),args)
        if method=="remove_tracking_drafts":
            self.ensure_switchable()
            from anylabeling.services.workflow.video_workspace import remove_drafts
            return remove_drafts(self.project(),args)
        if method=="queue_tracking_review":
            self.ensure_switchable()
            from anylabeling.services.workflow.video_workspace import queue_review
            return queue_review(self.project(),args)
        if method=="accept_tracking_frame":
            self.ensure_switchable()
            from anylabeling.services.workflow.video_workspace import accept_frame
            result=accept_frame(self.project(),args)
            self.workflow.last_count=None
            return result
        if method=="advance_tracking":
            self.ensure_switchable()
            from anylabeling.services.workflow.tracking import advance_session
            result=advance_session(self.project(),args)
            self.workflow.last_count=None
            return result
        if method=="tracking_status":
            return self.video_status() if self.video_kind=="tracking" else {"status":"idle"}
        if method in {"tracking_preview","ack_tracking_preview"}:
            from anylabeling.services.workflow.project import read_json
            if self.video_kind!="tracking" or not self.video_payload:
                return None
            payload=read_json(self.video_payload)
            if Path(payload["root"]).resolve()!=self.project().root:
                return None
            frame=args.get("frame")
            if type(frame) is not int or frame<0:return None
            path=self.video_payload.with_name(f"preview-{frame}.json")
            if not path.exists():return None
            value=read_json(path)
            if method=="tracking_preview":return value
            if type(args.get("frame")) is not int or args["frame"]!=value["frame"]:
                raise ValueError("预览帧已变化，请重新播放当前帧。")
            self.video_payload.with_name(f"preview-ack-{frame}").touch()
            return True
        if method=="save_annotation":
            self.ensure_video_idle()
            result=storage.save_annotation(self.project(),args["name"],args["annotation"],args.get("base_hash"),args.get("checked",False))
            self.workflow.last_count=None
            # Keep the original advanced editor in sync with the same files.
            if self.workflow.view.image_path and Path(self.workflow.view.image_path).name==args["name"]:
                if not self.workflow.view.dirty:
                    self.workflow.view.load_file(self.workflow.view.image_path)
            return result
        if method in {"project_storage","image_removal_plan"}:
            from anylabeling.services.workflow.project_storage import inventory, image_plan
            return inventory(self.project()) if method=="project_storage" else image_plan(self.project(),args)
        if method in {"cleanup_project","restore_recycle"}:
            self.ensure_switchable()
            if self.validation_job and self.validation_job.state()!=QtCore.QProcess.ProcessState.NotRunning:
                raise ValueError("验证正在运行，请完成或停止后再清理。")
            from anylabeling.services.workflow.project_storage import cleanup
            if method=="restore_recycle":
                from anylabeling.services.workflow.recycle import restore
                result=restore(self.project(),args)
                self.workflow.last_count=None
                return result
            return cleanup(self.project(),args)
        if method=="artifact_inventory":
            from anylabeling.services.workflow.artifacts import inventory
            return inventory(self.project(),args["kind"])
        if method=="archive_artifacts":
            self.ensure_switchable()
            if self.validation_job and self.validation_job.state()!=QtCore.QProcess.ProcessState.NotRunning:
                raise ValueError("验证正在运行，请完成或停止后再删除。")
            from anylabeling.services.workflow.artifacts import archive
            result=archive(self.project(),args)
            if args.get("kind")=="validation" and result["count"]:
                self.validation={"status":"idle","logs":[],"run":None,"metrics":None}
            return result
        if method=="remove_images":
            self.ensure_switchable()
            result=storage.remove_images(self.project(),args)
            self.workflow.last_count=None
            view=self.workflow.view
            if view.image_path and Path(view.image_path).name in result["names"]:
                view.image_path=None
                view.reset_state()
            return result
        if method=="remove_image":
            self.ensure_video_idle()
            result=storage.remove_image(self.project(),args["name"],args.get("purge",False))
            self.workflow.last_count=None
            # The advanced editor must let go of the file it was showing, otherwise
            # its next save would write the label back for a picture that is gone.
            if self.workflow.view.image_path and Path(self.workflow.view.image_path).name==args["name"]:
                self.workflow.view.image_path=None
                self.workflow.view.reset_state()
            return result
        if method=="add_class":
            classes=storage.append_class(self.project(),args["name"])
            self.workflow.view.load_labels(classes)
            self.workflow.class_box.clear()
            self.workflow.class_box.addItems(classes)
            return classes
        if method=="mode":
            self.workflow.set_mode(args["mode"])
            return True
        if method=="start_training":
            return self.start_training(args)
        if method=="stop_training":
            self.stop_training()
            return True
        if method=="predict":
            if self.export_job.active():
                raise ValueError("模型转换正在运行，请先完成或停止。")
            if self.validation_active():
                raise ValueError("模型验证正在运行，请先完成或停止验证再预标注。")
            self.select_weights(args["weights"])
            self.workflow.device.setCurrentText(str(args.get("device","cpu")))
            self.workflow.confidence.setValue(float(args.get("confidence",.25)))
            self.workflow.aliases.setText(str(args.get("aliases","")))
            self.workflow.predict()
            return True
        if method=="stop_predict":
            self.workflow.stop_predict()
            return True
        if method=="accept":
            self.ensure_video_idle()
            result=storage.accept_candidate(self.project(),args["name"])
            self.workflow.last_count=None
            return result
        if method=="advanced":
            if args.get("panel")=="training":
                if self.job and self.job.state()!=QtCore.QProcess.ProcessState.NotRunning:
                    raise ValueError("训练已在集成训练页运行，请在该页查看日志或停止。")
                if self.validation_active():
                    raise ValueError("模型验证正在运行，请先完成或停止验证再训练。")
            if hasattr(self.bridge,"inline"):
                self.bridge.inline.show(True,args.get("width",1000),args.get("height",650))
            else:
                self.bridge.show_workspace(True)
            self.workflow.dock.hide()
            if args.get("name"):
                image=storage.image_path(self.project(),args["name"])
                if str(image)!=self.workflow.view.image_path and self.workflow.view.may_continue():
                    self.workflow.view.load_file(str(image))
            if args.get("panel")=="smart":
                self.workflow.view.auto_labeling_widget.show()
            elif args.get("panel")=="pose":
                self.workflow.tabs.setCurrentIndex(1)
            elif args.get("panel")=="training":
                self.workflow.view.start_training("ultralytics")
            if not hasattr(self.bridge,"inline"):
                self.bridge.window.raise_()
                self.bridge.window.activateWindow()
            return True
        if method=="save_advanced":
            if hasattr(self.bridge,"inline"):
                from PyQt6.QtWidgets import QApplication
                if QApplication.activeModalWidget():
                    raise ValueError("请先完成当前对话框，或点击‘关闭当前面板’取消后再返回。")
            view=self.workflow.view
            if view.dirty:
                view.save_file()
                if view.dirty:raise ValueError("高级标注尚未保存，请完成保存后返回。")
            return True
        if method=="dismiss_advanced" and hasattr(self.bridge,"inline"):
            return self.bridge.inline.dismiss()
        if method=="start_validation":
            return self.start_validation(args)
        if method=="start_export":
            return self.export_job.start(args)
        if method=="stop_export":
            self.export_job.stop()
            return True
        if method=="stop_validation":
            self.stop_validation()
            return True
        if method=="model_classes":
            return self.model_classes(args.get("weights",""))
        if method=="model_info":
            from anylabeling.services.workflow.model_export import inspect_weights
            return inspect_weights(args.get("weights", ""))
        if method=="split_preview":
            return self.project().split_preview(args)
        if method=="project_split_settings":
            return self.project_split_settings()
        raise ValueError("不支持的操作。")

    def project_split_settings(self):
        project = self.project()
        try:
            record = read_json(project.root / "splits.json")
        except (OSError, ValueError):
            return None
        settings = record.get("settings") if isinstance(record, dict) else None
        if not isinstance(settings, dict):
            return None
        ratio, count, seed = (settings.get(key) for key in ("ratio", "count", "seed"))
        grouped = settings.get("grouped", True)
        if (settings.get("mode") not in ("ratio", "count")
                or type(ratio) not in (int, float) or not 5 <= ratio <= 50
                or type(count) is not int or count < 1
                or type(seed) is not int or type(grouped) is not bool):
            return None
        return project.split_settings(settings)

    def model_classes(self,value):
        """Class names a weight file knows, so the alias box can suggest a mapping."""
        value=str(value).strip()
        if not value:
            raise ValueError("请先选择模型。")
        cache=Path(os.environ.get("XAL_WORKBENCH_HOME",""))/"pretrained"/value
        path=Path(value)
        if path.name==value:
            if not cache.is_file():cache=Path(os.environ.get("XAL_PRETRAINED_HOME",str(cache.parent)))/value
            path=cache
        if not path.is_file():
            raise ValueError(f"找不到权重文件：{value}")
        try:
            import torch
            checkpoint=torch.load(str(path),map_location="cpu",weights_only=False)
        except Exception as error:
            raise ValueError(f"无法读取模型类别：{error}")
        names=None
        if isinstance(checkpoint,dict):
            names=checkpoint.get("names")
            model=checkpoint.get("model")
            if names is None and model is not None:
                names=getattr(model,"names",None)
        if isinstance(names,dict):
            names=[names[key] for key in sorted(names,key=lambda item:int(item))]
        if not isinstance(names,(list,tuple)) or not names:
            raise ValueError("这个权重文件没有内置类别名，请在训练结果中选择本项目模型。")
        return [str(name) for name in names]

    def ensure_switchable(self):
        if self.export_job.active():
            raise ValueError("模型转换正在运行，请先完成或停止。")
        self.ensure_video_idle()
        if self.workflow.view.dirty:
            raise ValueError("高级标注有未保存的修改，请先保存后再操作。")
        dialog=self.workflow.view.training_dialog
        if dialog and dialog.training_manager.is_training:
            raise ValueError("高级工具仍在训练，请完成或停止后再操作。")
        if self.workflow.process and self.workflow.process.state()!=QtCore.QProcess.ProcessState.NotRunning:
            raise ValueError("预标注正在运行，请完成或停止后再切换项目。")
        if self.job and self.job.state()!=QtCore.QProcess.ProcessState.NotRunning:
            raise ValueError("训练正在运行，请完成或停止后再切换项目。")

    def ensure_video_idle(self):
        if self.video_job and self.video_job.state()!=QtCore.QProcess.ProcessState.NotRunning:
            raise ValueError("视频任务正在运行，请先暂停，再编辑标注、切换项目或启动训练。")

    def start_tracking(self,args):
        from anylabeling.services.workflow.tracking import session, seed_data
        import uuid
        self.ensure_switchable()
        mode=args.get("mode","direct")
        if mode not in {"play","direct"}:raise ValueError("请选择有效的运行方式。")
        project=self.project()
        record=session(project,args["id"])
        _,seed_hash=seed_data(project,record,args["name"])
        folder=project.root/"videos"/("tracking_job_"+uuid.uuid4().hex)
        self.video_kind="tracking"
        self.video_payload=folder/"payload.json"
        write_json(self.video_payload,{"root":str(project.root),"id":record["id"],"name":args["name"],"seed_hash":seed_hash,"mode":mode})
        write_json(folder/"progress.json",{"status":"running","id":record["id"],"name":args["name"],"generated":0,"mode":mode,"message":"正在定位起始帧…"})
        self.video_job=QtCore.QProcess(self)
        self.video_job.setWorkingDirectory(str(Path(__file__).resolve().parents[3]))
        self.video_job.finished.connect(lambda *_:setattr(self.workflow,"last_count",None))
        self.video_job.start(sys.executable,["-u","-m","anylabeling.services.workflow.tracking",str(self.video_payload)])
        return {"status":"running","id":record["id"],"mode":mode}

    def start_video(self,args):
        from anylabeling.services.workflow.video import options
        import uuid
        self.ensure_switchable()
        if self.workflow.process and self.workflow.process.state()!=QtCore.QProcess.ProcessState.NotRunning:
            raise ValueError("预标注运行中，请稍后导入视频。")
        options(args)
        project=self.project()
        self.video_kind="import"
        folder=project.root/"videos"/("job_"+uuid.uuid4().hex)
        self.video_payload=folder/"payload.json"
        write_json(self.video_payload,{**args,"root":str(project.root)})
        write_json(folder/"progress.json",{"status":"running","count":0})
        self.video_job=QtCore.QProcess(self)
        self.video_job.setWorkingDirectory(str(Path(__file__).resolve().parents[3]))
        self.video_job.finished.connect(lambda *_:setattr(self.workflow,"last_count",None))
        self.video_job.start(sys.executable,["-u","-m","anylabeling.services.workflow.video",str(self.video_payload)])
        return {"status":"running"}

    def video_status(self):
        from anylabeling.services.workflow.project import read_json
        if not self.video_payload:return {"status":"idle"}
        result=read_json(self.video_payload.with_name("progress.json"))
        active=self.video_job.state()!=QtCore.QProcess.ProcessState.NotRunning
        # The worker publishes its result before decoder cleanup and interpreter
        # shutdown. Keep the import lock visible until QProcess actually exits,
        # otherwise the next item in a batch races ensure_video_idle().
        if self.video_kind=="import" and active and result.get("status") in {"completed","failed","stopped"}:
            return {**result,"status":"running","finishing":True,"message":"正在释放视频资源，请稍候…"}
        if result.get("status")=="running" and not active:
            result={"status":"failed","error":"视频任务进程意外退出，请检查格式后重试。"}
        return result

    def stop_video(self):
        if self.video_payload and self.video_job and self.video_job.state()!=QtCore.QProcess.ProcessState.NotRunning:
            self.video_payload.with_name("cancel").touch()

    def select_weights(self,value):
        if self.job and self.job.state()!=QtCore.QProcess.ProcessState.NotRunning:
            raise ValueError("训练仍在运行，请完成或停止后再进行预标注。")
        project=self.project()
        value=str(value).strip()
        if not value:
            raise ValueError("请选择模型。")
        if Path(value).name==value:
            cache=Path(os.environ["XAL_WORKBENCH_HOME"])/"pretrained"/value
            if not cache.is_file():cache=Path(os.environ.get("XAL_PRETRAINED_HOME",str(cache.parent)))/value
            target=project.root/"models"/value
            if cache.is_file() and not target.exists():
                import shutil
                shutil.copy2(cache,target)
            value=str(target)
        if Path(value).is_file() and project.data["task"]=="pose":
            from anylabeling.services.workflow.project import read_json
            import yaml
            args_path=Path(value).parent.parent/"args.yaml"
            if args_path.exists():
                config=yaml.safe_load(args_path.read_text(encoding="utf-8")) or {}
                source=Path(config.get("data",""))
                manifest=source.parent/"manifest.json"
                if not manifest.exists():
                    manifest=project.root/"datasets"/source.parent.name/"manifest.json"
                if manifest.exists():
                    metadata=read_json(manifest)["project"]
                    if metadata.get("template")==project.data.get("template") and metadata["classes"]==project.data["classes"]:
                        write_json(Path(value).with_suffix(".workflow.json"),{"template_hash":template_hash(metadata["template"]),"classes":metadata["classes"]})
        self.workflow.weights.setText(value)

    def start_training(self,args):
        self.ensure_switchable()
        if self.validation_active():
            raise ValueError("模型验证正在运行，请完成或停止验证后再训练。")
        project=self.project()
        model=str(args.get("model", "yolov8n.pt")).strip()
        values={"epochs":(1,10000,100),"batch":(1,512,4),"imgsz":(32,4096,640),"workers":(0,16,0),"patience":(0,10000,50)}
        options={}
        for key,(low,high,default) in values.items():
            value=args.get(key,default)
            if type(value) is not int or not low<=value<=high:
                raise ValueError(f"训练参数 {key} 必须为 {low}～{high} 的整数。")
            options[key]=value
        device=str(args.get("device","cpu"))
        if device not in {"cpu","0","0,1"}:
            raise ValueError("设备无效。")
        lr=float(args.get("lr0",.01))
        if not 0<lr<=1:
            raise ValueError("初始学习率应大于 0 且不超过 1。")
        # Augmentation and optimiser knobs follow Ultralytics names and ranges, and
        # every key here goes straight into ``model.train()``.
        fractions={"lrf":(0.0001,1,.01),"weight_decay":(0,0.01,.0005),"momentum":(0,1,.937),
                   "mosaic":(0,1,1.),"mixup":(0,1,0.),"scale":(0,1,.5),"translate":(0,1,.1),
                   "fliplr":(0,1,.5),"hsv_h":(0,1,.015),"hsv_s":(0,1,.7),"hsv_v":(0,1,.4)}
        for key,(low,high,default) in fractions.items():
            value=args.get(key,default)
            try:
                number=float(value)
            except (TypeError,ValueError):
                raise ValueError(f"训练参数 {key} 必须是数字。")
            if not low<=number<=high:
                raise ValueError(f"训练参数 {key} 必须在 {low}～{high} 之间。")
            options[key]=number
        # Validate the obsolete parameters if an older desktop sends them.
        # Prediction thresholds are configured on the validation page.
        for key, (low, high) in {"iou": (0.1, 0.95), "conf": (0.01, 0.99)}.items():
            if key not in args:
                continue
            try:
                number=float(args[key])
            except (TypeError,ValueError):
                raise ValueError(f"训练参数 {key} 必须是数字。")
            if not low<=number<=high:
                raise ValueError(f"训练参数 {key} 必须在 {low}～{high} 之间。")
        optimizer=str(args.get("optimizer","SGD")).strip() or "SGD"
        if optimizer not in {"SGD","Adam","AdamW","NAdam","RAdam","RMSProp","auto"}:
            raise ValueError("优化器无效。")
        options["optimizer"]=optimizer
        from anylabeling.services.workflow.training_weights import resolve_training_weight
        initialization=args.get("initialization","pretrained")
        requested_model = Path(model)
        checked_design = requested_model.is_absolute() and requested_model.suffix.lower() in {".yaml", ".yml"}
        resolve_mode = "pretrained" if checked_design and initialization == "scratch" else initialization
        model=resolve_training_weight(model,project.root,args.get("allow_download",True) is True,resolve_mode)
        design_report=None
        if Path(model).is_absolute() and Path(model).suffix.lower() in {".yaml", ".yml"}:
            if project.data["task"]!="detect":
                raise ValueError("设计模型当前仅支持目标检测项目。")
            from anylabeling.services.workflow.model_design.core import checked_configuration
            design_report=checked_configuration(model,project.root,len(project.data["classes"]),options["imgsz"])
        dataset=project.build_dataset(args, require_train_labels=True)
        snapshot=dataset if dataset.is_dir() else dataset.parent
        frozen_images=json.loads((snapshot/"manifest.json").read_text(encoding="utf-8"))["images"]
        dataset_counts={part:sum(image["split"]==part for image in frozen_images) for part in ("train","val","test")}
        self.training_settings={"split_mode":args.get("split_mode"),"split_ratio":args.get("split_ratio"),"split_count":args.get("split_count"),"split_seed":args.get("split_seed")}
        name="train_"+time.strftime("%Y%m%d_%H%M%S")
        run=project.root/"runs"/name
        options.update(model=model,data=str(dataset),project=str(project.root/"runs"),name=name,device=device,lr0=lr,amp=bool(args.get("amp",False)),plots=True,cache=False,save=True,val=True)
        if initialization=="scratch":options["pretrained"]=False
        if project.data["task"]=="pose" and not project.data["template"].get("pairs"):
            options.update(fliplr=0.,flipud=0.)
        if design_report:
            import shutil
            snapshot_dir=run/"design_snapshot"
            snapshot_dir.mkdir(parents=True)
            for filename in ("model.yaml","graph.json","report.json"):
                shutil.copy2(Path(model).with_name(filename),snapshot_dir/filename)
            from anylabeling.services.workflow.project import digest
            if digest(snapshot_dir/"model.yaml")!=design_report["model_sha256"]:
                shutil.rmtree(run)
                raise ValueError("设计文件在冻结期间发生变化，请重新检查。")
            source_snapshot=Path(model).parent/"sources"
            if source_snapshot.is_dir():shutil.copytree(source_snapshot,snapshot_dir/"sources")
            options.update(model=str(snapshot_dir/"model.yaml"),exist_ok=True,seed=design_report["design"]["seed"],deterministic=True,pretrained=False)
        payload=project.root/"runs"/(name+".json")
        write_json(payload,{"version":1,"action":"train","args":options,"paths":{"weights_directory":str(project.root/"models")},"options":{"auto_install_packages":False,"expected_task":project.data["task"]}})
        self.training={"status":"starting","logs":[],"run":str(run),"project":str(project.root),"epochs":options["epochs"],"batch":options["batch"],"dataset_counts":dataset_counts,"dataset":str(snapshot),"started_at":time.time()}
        self.job=QtCore.QProcess(self)
        self.job.setProcessChannelMode(QtCore.QProcess.ProcessChannelMode.MergedChannels)
        self.job.setWorkingDirectory(str(project.root/"models"))
        environment=QtCore.QProcessEnvironment.systemEnvironment()
        environment.insert("PYTHONIOENCODING","utf-8")
        environment.insert("YOLO_AUTOINSTALL","false")
        for key in ("YOLO_CONFIG_DIR","XAL_FONT_FILE"):
            if key in os.environ:environment.insert(key,os.environ[key])
        self.job.setProcessEnvironment(environment)
        self.job.readyReadStandardOutput.connect(self.read_training)
        self.job.finished.connect(self.training_finished)
        self.job.errorOccurred.connect(lambda error:self.job_error(str(self.job.errorString())))
        worker=Path(__file__).resolve().parents[2]/"services"/"auto_training"/"ultralytics"/"worker.py"
        self.training_template=project.data.get("template")
        self.training_classes=project.data["classes"][:]
        self.buffer=""
        self.job.start(sys.executable,["-u",str(worker),str(payload)])
        return {"run":str(run)}

    def job_error(self,message):
        self.training.update(status="failed",error=message,finished_at=time.time())
        self.bridge.publish_state()

    def read_training(self):
        import re
        entries=[]
        self.buffer+=bytes(self.job.readAllStandardOutput()).decode("utf-8",errors="replace")
        while "\n" in self.buffer:
            line,self.buffer=self.buffer.split("\n",1)
            prefix="__XANYLABELING_WORKER_EVENT__="
            if line.startswith(prefix):
                try:
                    event=json.loads(line[len(prefix):])
                except ValueError:
                    continue
                if event["event"]=="training_progress":
                    self.training["progress"]={key:value for key,value in event.items() if key not in ("event","version")}
                    self.bridge.publish_state()
                    continue
                if event["event"]=="training_initializing":
                    self.training["initialization_message"]=event.get("message","正在初始化…")
                    line=self.training["initialization_message"]
                    self.bridge.publish_state()
                if event["event"]=="training_started":self.training["status"]="training"
                if event["event"]=="training_error":self.training.update(status="failed",error=event.get("error"))
                if event["event"] in {"training_log","training_initializing"}:line=event.get("message","")
                else:line=event.get("error",event["event"])
            line=re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]","",line).replace("\r","")
            entries.append(line)
            self.training["logs"].append(line[-2000:])
            self.training["logs"]=self.training["logs"][-150:]
        log_path=Path(self.training["run"]).with_suffix(".log")
        if entries:
            with log_path.open("a",encoding="utf-8") as stream:
                stream.write("\n".join(entries)+"\n")

    def training_finished(self,code,status):
        self.read_training()
        if self.training["status"]!="stopped":
            self.training["status"]="completed" if code==0 else "failed"
        self.training["finished_at"]=time.time()
        weights=Path(self.training["run"])/"weights"/"best.pt"
        if weights.exists() and self.training_template:
            write_json(weights.with_suffix(".workflow.json"),{"template_hash":template_hash(self.training_template),"classes":self.training_classes})
        self.bridge.publish_state()

    def stop_training(self):
        if self.job and self.job.state()!=QtCore.QProcess.ProcessState.NotRunning:
            self.training["status"]="stopped"
            self.training["finished_at"]=time.time()
            if os.name=="nt":
                import subprocess
                subprocess.run(["taskkill","/PID",str(int(self.job.processId())),"/T","/F"],capture_output=True,creationflags=0x08000000)
            else:
                self.job.kill()

    def validation_active(self):
        return self.validation_job is not None and self.validation_job.state() != QtCore.QProcess.ProcessState.NotRunning

    def start_validation(self,args):
        """Evaluate a trained weight on its frozen split or on new media."""
        from anylabeling.services.workflow.validate import frozen_run, new_run_id

        if self.export_job.active():
            raise ValueError("模型转换正在运行，请先完成或停止。")
        if self.job and self.job.state()!=QtCore.QProcess.ProcessState.NotRunning:
            raise ValueError("训练正在运行，请先完成或停止训练再验证。")
        if self.validation_active():
            raise ValueError("已有验证在运行。")
        if self.workflow.process and self.workflow.process.state()!=QtCore.QProcess.ProcessState.NotRunning:
            raise ValueError("预标注正在运行，请先停止再验证。")
        dialog=self.workflow.view.training_dialog
        if dialog and (dialog.training_manager.is_training or dialog.export_manager.is_exporting):
            raise ValueError("高级工具正在训练或导出模型，请先完成或停止后再验证。")
        project=self.project()
        weights=str(args.get("weights","")).strip()
        if not weights:
            raise ValueError("请选择要验证的模型。")
        if Path(weights).name==weights:
            from anylabeling.services.workflow.training_weights import local_weight
            weights=local_weight(weights,project.root) or weights
        weights=Path(weights).resolve()
        if not weights.is_file():
            raise ValueError(f"找不到权重文件：{weights}")
        device=str(args.get("device","cpu"))
        if device not in {"cpu","0","0,1"}:
            raise ValueError("设备无效。")
        batch=args.get("batch",4)
        if type(batch) is not int or not 1<=batch<=64:
            raise ValueError("验证参数 batch 必须为 1～64 的整数。")
        source=str(args.get("source","frozen"))
        custom=str(args.get("custom_path","") or "")
        if source not in {"frozen", "folder", "image", "video"}:
            raise ValueError("验证对象无效。")
        if source=="folder" and (not custom or not Path(custom).is_dir()):
            raise ValueError("请选择包含图片的文件夹。")
        if source in {"image","video"} and not Path(custom).is_file():
            raise ValueError("请选择要验证的图片或视频文件。")
        frozen=frozen_run(project,weights) if source=="frozen" else None
        if frozen:
            imgsz,confidence,iou=frozen["imgsz"],frozen["confidence"],frozen["iou"]
        else:
            imgsz=args.get("imgsz",640)
            if type(imgsz) is not int or not 32<=imgsz<=4096:
                raise ValueError("验证参数 imgsz 必须为 32～4096 的整数。")
            confidence=float(args.get("confidence",.25))
            if not 0<confidence<1:
                raise ValueError("置信度阈值应在 0 与 1 之间。")
            iou=float(args.get("iou",.7))
            if not 0.1<=iou<=0.95:
                raise ValueError("IoU 阈值应在 0.1 与 0.95 之间。")
        video_step=float(args.get("video_step",1)) if source=="video" else 1.0
        if not 0<=video_step<=60:
            raise ValueError("视频截图间隔应在 0 与 60 秒之间。")
        run_id=new_run_id()
        runner=Path(__file__).resolve().parents[2]/"services"/"workflow"/"validate_worker.py"
        settings={"imgsz":imgsz,"batch":batch,"confidence":confidence,"iou":iou}
        payload={"id":run_id,"root":str(project.root),"weights":str(weights),"device":device,
                 **settings,"plots":bool(args.get("plots",True)),"source":source,"custom_path":custom,"video_step":video_step}
        self.validation={"id":run_id,"status":"starting","logs":[],"run":str(project.root/"validation"/run_id),
                         "project":str(project.root),"weights":str(weights),"metrics":None,"source":source,
                         "snapshot":frozen["snapshot"].name if frozen else None,
                         "training_run":frozen["training_run"] if frozen else None,**settings}
        self.validation_job=QtCore.QProcess(self)
        self.validation_job.setProcessChannelMode(QtCore.QProcess.ProcessChannelMode.MergedChannels)
        self.validation_job.setWorkingDirectory(str(project.root))
        environment=QtCore.QProcessEnvironment.systemEnvironment()
        environment.insert("PYTHONIOENCODING","utf-8")
        for key in ("YOLO_CONFIG_DIR","XAL_FONT_FILE"):
            if key in os.environ:environment.insert(key,os.environ[key])
        self.validation_job.setProcessEnvironment(environment)
        self.validation_job.readyReadStandardOutput.connect(self.read_validation)
        self.validation_job.finished.connect(self.validation_finished)
        self.validation_job.errorOccurred.connect(lambda error:self.validation_error(str(self.validation_job.errorString())))
        self.validation_buffer=""
        self.validation_job.start(sys.executable,["-u",str(runner),json.dumps(payload,ensure_ascii=False)])
        return {"id":run_id,"run":self.validation["run"]}

    def read_validation(self):
        if not self.validation_job:return
        import re
        self.validation_buffer+=bytes(self.validation_job.readAllStandardOutput()).decode("utf-8",errors="replace")
        while "\n" in self.validation_buffer:
            line,self.validation_buffer=self.validation_buffer.split("\n",1)
            # Ultralytics prints progress bars with ANSI escapes; keep them out of
            # the rendered log.
            line=re.sub(r"\x1b\[[0-?]*[ -/]*[@-~]","",line).replace("\r","").strip()
            if not line:continue
            self.validation["logs"].append(line[-2000:])
        self.validation["logs"]=self.validation["logs"][-400:]
        if self.validation["status"]=="starting":self.validation["status"]="running"

    def validation_finished(self,code,status):
        self.read_validation()
        if self.validation["status"] not in {"stopped", "failed"}:
            record=self.read_validation_record() if code==0 else None
            self.validation["status"]="completed" if record else "failed"
            self.validation["metrics"]=record["metrics"] if record else None
            if code==0 and not record:
                self.validation["logs"].append("验证进程结束，但没有找到本次任务的结果文件。")
        log_path=Path(self.validation["run"])/"validation.log"
        try:
            log_path.parent.mkdir(parents=True,exist_ok=True)
            log_path.write_text("\n".join(self.validation["logs"]),encoding="utf-8")
        except OSError:
            pass
        self.bridge.publish_state()

    def validation_error(self,message):
        if self.validation["status"] != "stopped":
            self.validation.update(status="failed", metrics=None)
            self.validation["logs"].append(message)
            self.bridge.publish_state()

    def read_validation_record(self):
        try:
            record=json.loads((Path(self.validation["run"]) / "metrics.json").read_text(encoding="utf-8"))
            if (isinstance(record, dict) and record.get("id") == self.validation.get("id")
                    and record.get("weights") == self.validation.get("weights")
                    and record.get("snapshot") == self.validation.get("snapshot")
                    and isinstance(record.get("metrics"), dict)):
                return record
        except (OSError,ValueError):
            pass
        return None

    def stop_validation(self):
        if self.validation_active():
            self.validation["status"]="stopped"
            if os.name=="nt":
                import subprocess
                subprocess.run(["taskkill","/PID",str(int(self.validation_job.processId())),"/T","/F"],capture_output=True,creationflags=0x08000000)
            else:
                self.validation_job.kill()
