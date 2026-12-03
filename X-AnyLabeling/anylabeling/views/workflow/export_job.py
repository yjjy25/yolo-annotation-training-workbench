"""Process lifecycle for desktop model conversion."""
import json
import os
from pathlib import Path
import sys
import uuid
from PyQt6 import QtCore
from anylabeling.services.workflow.model_export import options
from anylabeling.services.workflow.project import write_json


def output_root(project):
    """Where a conversion's ``exports/`` folder lives.

    A project owns its conversions. Without a project the page still converts a
    user's own ``.pt``; those runs belong to the workbench profile instead of a
    dataset, so they cannot be mistaken for project artifacts.
    """
    if project is not None:
        return Path(project.root), 'project'
    return Path(os.environ.get('XAL_WORKBENCH_HOME') or Path.home()), 'workspace'


class ExportJob(QtCore.QObject):
    def __init__(self, controller):
        super().__init__(controller)
        self.controller = controller
        self.process = None
        self.info = {'status': 'idle', 'logs': []}
        self.buffer = b''

    def active(self):
        return bool(self.process and self.process.state() != QtCore.QProcess.ProcessState.NotRunning)

    def start(self, args):
        owner = self.controller
        owner.ensure_switchable()
        if owner.validation_job and owner.validation_job.state() != QtCore.QProcess.ProcessState.NotRunning:
            raise ValueError('验证仍在运行，请先完成或停止。')
        dialog = owner.workflow.view.training_dialog
        if dialog and dialog.export_manager.is_exporting:
            raise ValueError('高级工具仍在导出，请先完成或停止。')
        config = options(args)
        root, scope = output_root(owner.workflow.project)
        payload = root / 'exports' / ('request-' + uuid.uuid4().hex + '.json')
        payload.parent.mkdir(parents=True, exist_ok=True)
        payload.write_text(json.dumps({**args, 'root': str(root), 'scope': scope}, ensure_ascii=False), encoding='utf-8')
        self.payload = payload
        self.info = {'status': 'starting', 'logs': [], 'project': str(root), 'scope': scope,
                     'format': config['format'], 'precision': config['precision'], 'target': config['target']}
        self.buffer = b''
        process = self.process = QtCore.QProcess(self)
        process.setProcessChannelMode(QtCore.QProcess.ProcessChannelMode.MergedChannels)
        process.setWorkingDirectory(str(root))
        environment = QtCore.QProcessEnvironment.systemEnvironment()
        environment.insert('PYTHONIOENCODING', 'utf-8')
        # Export dependencies are checked explicitly; never let Ultralytics install packages silently.
        environment.insert('YOLO_AUTOINSTALL', 'false')
        process.setProcessEnvironment(environment)
        process.readyReadStandardOutput.connect(self.read)
        process.finished.connect(self.finished)
        process.errorOccurred.connect(lambda error: self.fail(process.errorString()) if error == QtCore.QProcess.ProcessError.FailedToStart else None)
        runner = Path(__file__).resolve().parents[2] / 'services' / 'workflow' / 'model_export.py'
        process.start(sys.executable, ['-u', str(runner), str(payload)])
        owner.bridge.publish_state()
        return {'status': 'starting'}

    def fail(self, message):
        self.info['status'] = 'failed'
        self.info['logs'].append(message)
        self.remove_payload()
        self.controller.bridge.publish_state()

    def read(self, final=False):
        self.buffer += bytes(self.process.readAllStandardOutput())
        if final and self.buffer and not self.buffer.endswith(b'\n'):
            self.buffer += b'\n'
        while b'\n' in self.buffer:
            raw_line, self.buffer = self.buffer.split(b'\n', 1)
            line = raw_line.decode('utf-8', errors='replace')
            if line.startswith('EXPORT_RUN:'):
                self.info['run'] = line[len('EXPORT_RUN:'):].strip()
            elif line.startswith('EXPORT_RESULT:'):
                try:
                    record = json.loads(line[len('EXPORT_RESULT:'):])
                    self.info.update(output=record['output'], run=record['run'], bytes=record['bytes'])
                    # Which MaixHub profile this ONNX was exported for, so the page
                    # can say which model type to pick in the cloud converter.
                    if record.get('maixcam_family'):
                        self.info['family'] = record['maixcam_family']
                        self.info['family_label'] = record.get('maixcam_family_label', record['maixcam_family'])
                except (ValueError, KeyError):
                    self.info['logs'].append('结果记录无法读取。')
            elif line.strip():
                import re
                line = re.sub(r'\x1b\[[0-?]*[ -/]*[@-~]', '', line)
                self.info['logs'].append(line.strip()[-2000:])
        self.info['logs'] = self.info['logs'][-400:]
        if self.info['status'] == 'starting':
            self.info['status'] = 'running'

    def finished(self, code, status):
        self.read(final=True)
        if self.info['status'] != 'stopped':
            output = self.info.get('output')
            complete = code == 0 and output and Path(output).is_file()
            self.info['status'] = 'completed' if complete else 'failed'
            if code == 0 and not complete:
                self.info['logs'].append('转换进程结束，但没有找到已检查的结果文件。')
        if self.info['status'] != 'completed':
            self.info.pop('output', None)
        if self.info.get('run'):
            directory = Path(self.info['run'])
            try:
                (directory / 'export.log').write_text('\n'.join(self.info['logs']), encoding='utf-8')
                if self.info['status'] == 'stopped':
                    record_path = directory / 'export.json'
                    try:
                        record = json.loads(record_path.read_text(encoding='utf-8'))
                    except (OSError, ValueError):
                        record = {}
                    record['status'] = 'stopped'
                    write_json(record_path, record)
            except OSError as error:
                self.info['logs'].append('无法保存日志：' + str(error))
        self.remove_payload()
        self.controller.bridge.publish_state()

    def remove_payload(self):
        try:
            self.payload.unlink(missing_ok=True)
        except OSError as error:
            self.info['logs'].append('无法删除转换请求文件：' + str(error))

    def stop(self):
        if not self.active():
            return
        self.info['status'] = 'stopped'
        if os.name == 'nt':
            import subprocess
            subprocess.run(['taskkill', '/PID', str(int(self.process.processId())), '/T', '/F'], capture_output=True, creationflags=0x08000000)
        else:
            self.process.kill()
        self.process.waitForFinished(3000)
        self.controller.bridge.publish_state()
