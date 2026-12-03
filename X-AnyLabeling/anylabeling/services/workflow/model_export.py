"""Isolated YOLO export with reproducible calibration and immutable source weights."""
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import sys
import uuid
from datetime import datetime

IMAGES = {'.jpg', '.jpeg', '.png', '.bmp', '.webp', '.tif', '.tiff'}


def inspect_weights(value):
    """Report actual floating tensor types; the .pt suffix alone says no precision."""
    import torch
    weights = Path(str(value)).resolve()
    if not weights.is_file() or weights.suffix.lower() != '.pt':
        raise ValueError('请选择存在的本地 PT 权重。')
    checkpoint = torch.load(str(weights), map_location='cpu', weights_only=False)
    model = checkpoint.get('ema') if isinstance(checkpoint, dict) else None
    if model is None:
        model = checkpoint.get('model') if isinstance(checkpoint, dict) else checkpoint
    if hasattr(model, 'parameters'):
        import itertools
        tensors = itertools.chain(model.parameters(), model.buffers())
    elif isinstance(model, dict):
        tensors = model.values()
    elif isinstance(checkpoint, dict):
        state = checkpoint.get('state_dict', checkpoint)
        tensors = state.values() if isinstance(state, dict) else []
    else:
        tensors = []
    types = sorted({str(t.dtype).removeprefix('torch.') for t in tensors
                    if isinstance(t, torch.Tensor) and t.is_floating_point()})
    names = {'float32': 'FP32', 'float16': 'FP16', 'bfloat16': 'BF16', 'float64': 'FP64'}
    precision = ' / '.join(names.get(dtype, dtype) for dtype in types) or '未知'
    return {'format': 'PyTorch PT', 'precision': precision, 'mixed': len(types) > 1,
            'dtypes': types, 'weights': str(weights)}


def options(args):
    weights = Path(str(args.get('weights', ''))).expanduser().resolve()
    if not weights.is_file() or weights.suffix.lower() != '.pt':
        raise ValueError('请选择存在的本地 YOLO PT 权重。')
    fmt, precision = args.get('format', 'onnx'), args.get('precision', 'fp32')
    if fmt not in {'onnx', 'torchscript'} or precision not in {'fp32', 'fp16', 'int8'}:
        raise ValueError('转换格式或精度无效。')
    if fmt == 'torchscript' and precision != 'fp32':
        raise ValueError('TorchScript 当前支持 FP32；量化请选择 ONNX。')
    target = args.get('target', 'generic')
    if target not in {'generic', 'maixcam'}:
        raise ValueError('转换模式无效。')
    if target == 'maixcam' and (fmt != 'onnx' or precision != 'fp32'):
        raise ValueError('MaixCAM 模式使用 ONNX FP32；INT8 量化请在 MaixHub 完成。')
    size = args.get('imgsz', [224, 320] if target == 'maixcam' else 640)
    sizes = size if target == 'maixcam' and isinstance(size, list) and len(size) == 2 else [size]
    if (target == 'maixcam' and len(sizes) != 2 or
            any(type(value) is not int or not 32 <= value <= 4096 or value % 32 for value in sizes)):
        raise ValueError('图片尺寸应为 32～4096 之间的 32 的倍数。')
    limit = args.get('calibration_limit', 100)
    if type(limit) is not int or not 1 <= limit <= 1000:
        raise ValueError('校准数量应为 1～1000 的整数。')
    calibration = []
    if precision == 'int8':
        folder = Path(str(args.get('calibration', '')))
        if not args.get('calibration') or not folder.is_dir():
            raise ValueError('INT8 需要选择有代表性的真实校准图片文件夹。')
        calibration = sorted({p.resolve() for p in folder.rglob('*') if p.is_file() and p.suffix.lower() in IMAGES})
        if not calibration:
            raise ValueError('校准文件夹内没有支持的图片。')
        if len(calibration) > limit:
            last = len(calibration) - 1
            calibration = [calibration[index * last // max(1, limit - 1)] for index in range(limit)]
    if fmt == 'onnx':
        for module in ('onnx', 'onnxruntime') + (('onnxslim',) if target == 'maixcam' else ()):
            if importlib.util.find_spec(module) is None:
                raise ValueError(f'当前 Python 环境缺少 {module}，请安装此导出依赖后重试。')
    return dict(weights=str(weights), format=fmt, precision=precision, imgsz=size, target=target,
                calibration=[str(p) for p in calibration], calibration_limit=limit)


MAIXCAM_FAMILIES = {'yolo26': 'YOLO26', 'yolo11': 'YOLO11', 'yolov8': 'YOLOv8', 'yolov5u': 'YOLOv5u'}
MAIXCAM_STRIDES = (8, 16, 32)


def maixcam_family(model):
    """Identify which MaixHub-supported Detect family a checkpoint really is.

    MaixHub's online converter accepts YOLOv5u / YOLOv8 / YOLO11 / YOLO26 Detect
    only. YOLOv5u is Ultralytics' anchor-free YOLOv5 and shares YOLOv8's check and
    post-processing; the old ``ultralytics/yolov5`` weights do not even load here.
    The family comes from the actual layers, never the file name, so a renamed
    checkpoint cannot be uploaded under the wrong profile.
    """
    layers = list(model.model.model)
    head = layers[-1]
    if getattr(model, 'task', '') != 'detect' or type(head).__name__ != 'Detect':
        raise ValueError('MaixCAM 模式只支持目标检测（Detect）模型；分割、姿态、旋转框和分类请用通用模式，'
                         '或按 Sipeed 文档手动转换。')
    if getattr(head, 'nl', None) != 3 or getattr(head, 'reg_max', None) not in {1, 16}:
        raise ValueError('MaixCAM 模式只支持三个检测尺度的标准 YOLO 检测头（reg_max 为 1 或 16）；'
                         '此模型的检测头结构不受支持。')
    modules = {str(getattr(layer, 'type', '')).rsplit('.', 1)[-1] for layer in layers}
    if getattr(head, 'one2one_cv2', None) is not None and getattr(head, 'one2one_cv3', None) is not None:
        family = 'yolo26'
    elif getattr(head, 'reg_max', None) == 1:
        raise ValueError('这个权重看起来是 YOLO26，但一对一分支已被融合或移除；'
                         '请使用训练得到的原始 .pt，不要用推理/融合后的模型。')
    elif 'C3k2' in modules:
        family = 'yolo11'
    elif 'C2f' in modules:
        family = 'yolov8'
    elif 'C3' in modules:
        family = 'yolov5u'
    else:
        family = ''
    if not family:
        raise ValueError('无法识别这个检测模型的家族。MaixHub 网页转换仅接受 YOLOv5u / YOLOv8 / YOLO11 / YOLO26 '
                         '检测模型；旧版 ultralytics/yolov5 权重不能在此使用，请先换成 Ultralytics 的 YOLOv5u。')
    return {'family': family, 'label': MAIXCAM_FAMILIES[family], 'classes': int(head.nc),
            'head': len(layers) - 1, 'strides': list(MAIXCAM_STRIDES)}


def maixcam_anchors(size):
    return sum((size[0] // stride) * (size[1] // stride) for stride in MAIXCAM_STRIDES)


def check_maixcam(graph, size, classes, family='yolo26', head_index=23):
    """Verify the ONNX MaixHub's online converter consumes for each family."""
    import onnx
    graph = onnx.shape_inference.infer_shapes(graph)
    shapes = {v.name: [d.dim_value for d in v.type.tensor_type.shape.dim]
              for v in [*graph.graph.input, *graph.graph.value_info, *graph.graph.output]}
    if len(graph.graph.input) != 1 or shapes[graph.graph.input[0].name] != [1, 3, *size]:
        raise ValueError('MaixCAM 输入形状与指定的高、宽不符，请使用 32 的倍数。')
    if family == 'yolo26':
        convolutions = {name for node in graph.graph.node if node.op_type == 'Conv' for name in node.output}
        required = {}
        for branch, channels in ((2, 4), (3, classes)):
            for scale, stride in enumerate(MAIXCAM_STRIDES):
                name = f'/model.{head_index}/one2one_cv{branch}.{scale}/one2one_cv{branch}.{scale}.2/Conv_output_0'
                expected = [1, channels, size[0] // stride, size[1] // stride]
                if name not in convolutions or shapes.get(name) != expected:
                    raise ValueError(f'MaixHub YOLO26 检测分支不匹配：{name}；预期 {expected}，实际 {shapes.get(name)}。'
                                     '请检查 Ultralytics 版本及 one2one 分支，不能将普通 ONNX 直接改名。')
                required[name] = expected
        return dict(profile=family, label=MAIXCAM_FAMILIES[family], nodes=required,
                    input_shape=[1, 3, *size], status='passed')
    # YOLOv5u / YOLOv8 / YOLO11 export one decoded tensor: [1, 4 + 类别数, 锚点数].
    label = MAIXCAM_FAMILIES.get(family, family)
    expected = [1, 4 + classes, maixcam_anchors(size)]
    outputs = [(v.name, shapes.get(v.name)) for v in graph.graph.output]
    if len(outputs) != 1:
        raise ValueError(f'MaixHub 的 {label} 检测模型需要单个输出，实际有 {len(outputs)} 个；'
                         '请使用 nms=False、dynamic=False 导出，不要输出 NMS 后的多路结果。')
    name, shape = outputs[0]
    if not shape or len(shape) != 3 or shape[0] != 1:
        raise ValueError(f'输出形状无法识别：{name} {shape}；应为 [1, {expected[1]}, {expected[2]}]。')
    if shape == expected:
        return dict(profile=family, label=label, nodes={name: shape}, input_shape=[1, 3, *size],
                    output_shape=shape, status='passed')
    if shape == [1, 300, 6]:
        raise ValueError('输出是 NMS 后的 [1, 300, 6]，MaixHub 需要未解码的检测输出；'
                         '请用 nms=False、dynamic=False 重新导出（本页默认就是这样）。')
    if shape[1] != expected[1] and shape[2] != expected[1]:
        raise ValueError(f'输出通道不是 4+类别数（{expected[1]}）：{shape}。'
                         '模型类别数与权重不一致，或导出时检测头被裁剪。')
    if list(shape[1:]) == list(reversed(expected[1:])):
        raise ValueError(f'输出是转置布局 {shape}，MaixHub 需要标准布局 {expected}；'
                         '请用本页或 Ultralytics 默认 ONNX 导出，不要自行转置。')
    raise ValueError(f'输出锚点数与 {size[0]}×{size[1]} 不符：期望 {expected[2]}，实际 {shape}。'
                     '请使用 32 的倍数并固定输入尺寸导出。')


def sha256(path):
    with open(path, 'rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def quantize_unicode(onnx, quantizer, model, output, reader, **kwargs):
    """ORT uses ONNX's C++ path API, which mishandles Chinese Windows paths.

    This worker is isolated; use the in-memory API for the duration of quantization.
    """
    original = onnx.shape_inference.infer_shapes_path
    def infer(source, target='', check_type=False, strict_mode=False, data_prop=False):
        inferred = onnx.shape_inference.infer_shapes(onnx.load(str(source)), check_type=check_type,
                                                   strict_mode=strict_mode, data_prop=data_prop)
        onnx.save(inferred, str(target or source))
    try:
        onnx.shape_inference.infer_shapes_path = infer
        return quantizer(model, output, reader, **kwargs)
    finally:
        onnx.shape_inference.infer_shapes_path = original


def export_torchscript(model, kwargs):
    """Keep Ultralytics metadata/trace preparation, write archives with Python I/O."""
    import torch
    classes = (torch.jit.ScriptModule, torch.jit.RecursiveScriptModule)
    originals = [cls.save for cls in classes]
    def save(module, filename, **options):
        with open(filename, 'wb') as stream:
            stream.write(module._c.save_to_buffer(**options))
    try:
        for cls in classes:
            cls.save = save
        return model.export(**kwargs)
    finally:
        for cls, original in zip(classes, originals):
            cls.save = original


def check_onnx_output(path, input_shape, precision):
    import numpy as np
    import onnx
    import onnxruntime as ort
    from onnxruntime.capi.onnxruntime_pybind11_state import NotImplemented as OrtNotImplemented

    graph = onnx.load(str(path))
    onnx.checker.check_model(graph)

    def tensors(values):
        return [
            {'name': value.name, 'dtype': onnx.TensorProto.DataType.Name(value.type.tensor_type.elem_type),
             'shape': [dim.dim_value if dim.HasField('dim_value') else dim.dim_param or None
                       for dim in value.type.tensor_type.shape.dim]}
            for value in values
        ]

    inputs = tensors(graph.graph.input)
    outputs = tensors(graph.graph.output)
    if len(inputs) != 1 or inputs[0]['shape'] != input_shape or inputs[0]['dtype'] != 'FLOAT':
        raise ValueError(f'导出的 ONNX 输入与请求不一致：预期 FP32 {input_shape}，实际 {inputs}。')
    if not outputs:
        raise ValueError('导出的 ONNX 没有输出。')
    metadata = {item.key: item.value for item in graph.metadata_props}
    record = {'onnx_io': {'inputs': inputs, 'outputs': outputs},
              'output_shapes': [value['shape'] for value in outputs]}
    if 'end2end' in metadata:
        record['end2end'] = metadata['end2end'].lower() == 'true'
    try:
        session = ort.InferenceSession(str(path), providers=['CPUExecutionProvider'])
        results = session.run(None, {inputs[0]['name']: np.zeros(input_shape, dtype=np.float32)})
    except OrtNotImplemented as error:
        if precision != 'fp16':
            raise
        # Some half-precision kernels are available only on the target provider.
        record['runtime_check'] = {'status': 'skipped', 'provider': 'CPUExecutionProvider', 'reason': str(error)}
        print('FP16 通过 ONNX 结构检查。CPU 推理运行库缺少所需算子，请在目标运行库验证。', flush=True)
    else:
        if not all(np.isfinite(value).all() for value in results):
            raise ValueError('CPU 推理结果包含非有限数值，导出未通过检查。')
        record['output_shapes'] = [list(value.shape) for value in results]
        record['runtime_check'] = {'status': 'passed', 'provider': 'CPUExecutionProvider'}
    return graph, record


def run(root, args):
    from anylabeling.services.workflow.project import write_json

    config = options(args)
    source_hash = sha256(config['weights'])
    root = Path(root).resolve()
    folder = root / 'exports' / (datetime.now().strftime('%Y%m%d-%H%M%S') + '-' + uuid.uuid4().hex[:8])
    folder.mkdir(parents=True, exist_ok=False)
    record = dict(config, status='running', run=str(folder), root=str(root),
                  scope=args.get('scope', 'project'), source_sha256=source_hash)
    def save():
        write_json(folder / 'export.json', record)
    save()
    print('EXPORT_RUN:' + str(folder), flush=True)
    source = folder / 'source.pt'
    converted = folder / 'converted.onnx'
    exported = None
    output = None
    try:
        from ultralytics import YOLO, __version__ as ultralytics_version
        # Ultralytics writes beside its input: use a private copy for every job.
        shutil.copyfile(config['weights'], source)
        if sha256(source) != source_hash:
            raise ValueError('源权重在复制期间发生变化，请重新选择权重后导出。')
        try:
            model = YOLO(str(source))
        except Exception as error:
            raise ValueError(
                f'无法按 Ultralytics YOLO 权重加载这个 .pt：{error}。'
                '请确认文件本身是 YOLO 训练得到的 PT 权重；YOLOv5 或非 Ultralytics 框架的权重需要先转换成 '
                'Ultralytics 格式，不能直接在此转换。') from error
        size = config['imgsz'] if isinstance(config['imgsz'], list) else [config['imgsz']] * 2
        model_stride = model.model.stride
        stride = int(model_stride.max() if hasattr(model_stride, 'max') else model_stride)
        if any(value % stride for value in size):
            raise ValueError(f'这个模型的最大步幅为 {stride}，导出高度和宽度都必须为 {stride} 的倍数。')
        channels = model.model.yaml.get('channels', 3)
        input_shape = [1, channels, *size]
        record.update(input_shape=input_shape, ultralytics_version=ultralytics_version)
        profile = maixcam_family(model) if config['target'] == 'maixcam' else None
        classes = profile['classes'] if profile else None
        print(f"转换 {model.task} → {config['format']} / {config['precision']}，尺寸 {config['imgsz']}", flush=True)
        kwargs = dict(format=config['format'], imgsz=config['imgsz'], device='cpu', batch=1,
                      half=False, dynamic=False)
        if config['format'] == 'onnx':
            kwargs.update(opset=17, simplify=False)
        if config['target'] == 'maixcam':
            kwargs.update(simplify=True)
            if profile['family'] == 'yolo26':
                # Explicit False is essential: current Ultralytics disables one2one for nms=None.
                kwargs.update(nms=False)
            record.update(maixcam_family=profile['family'], maixcam_family_label=profile['label'])
            print(f"MaixCAM / Pro：{profile['label']} 检测 → ONNX FP32（{classes} 类）；"
                  '云端量化需另行提交 MaixHub。', flush=True)
        record['export_args'] = kwargs
        save()
        candidate = Path(export_torchscript(model, kwargs) if config['format'] == 'torchscript' else model.export(**kwargs)).resolve()
        if not candidate.is_file() or folder not in candidate.parents or candidate == source:
            raise ValueError('导出器未生成预期的结果文件。')
        exported = candidate
        prepared = exported
        output = folder / f"{('maixcam-' + profile['family']) if profile else 'model'}-{config['precision']}{exported.suffix}"
        if config['precision'] == 'fp16':
            import onnx
            from onnxruntime.transformers.float16 import convert_float_to_float16
            from onnxruntime.transformers.onnx_model import OnnxModel
            half = convert_float_to_float16(onnx.load(str(exported)), keep_io_types=True)
            OnnxModel(half).topological_sort()
            onnx.save(half, str(converted))
            prepared = converted
        elif config['precision'] == 'int8':
            import onnx
            import cv2
            import numpy as np
            import onnxruntime as ort
            from onnxruntime.quantization import CalibrationDataReader, QuantFormat, QuantType, quantize_static
            from ultralytics.data.augment import LetterBox, classify_transforms
            from ultralytics.utils.patches import imread
            session = ort.InferenceSession(str(exported), providers=['CPUExecutionProvider'])
            inputs = session.get_inputs()
            if len(inputs) != 1 or inputs[0].shape != input_shape or inputs[0].type != 'tensor(float)':
                raise ValueError(f'原始 ONNX 的输入与校准要求不一致，预期 FP32 {input_shape}。')
            input_name = inputs[0].name
            del session
            if model.task == 'classify' and channels != 3:
                raise ValueError('INT8 分类校准需要三通道 RGB 模型。')
            classification = classify_transforms(size=tuple(size)) if model.task == 'classify' else None
            letterbox = LetterBox(tuple(size), auto=False)
            read_mode = {1: cv2.IMREAD_GRAYSCALE, 3: cv2.IMREAD_COLOR}.get(channels, cv2.IMREAD_UNCHANGED)
            class Reader(CalibrationDataReader):
                def __init__(self):
                    self.paths = iter(config['calibration'])
                def get_next(self):
                    path = next(self.paths, None)
                    if path is None:
                        return None
                    print('校准：' + path, flush=True)
                    image = imread(path, read_mode)
                    if image is None:
                        raise ValueError('校准图片无法读取：' + path)
                    if image.shape[2] != channels:
                        raise ValueError(f'校准图片通道数与模型的 {channels} 通道输入不一致：{path}')
                    if classification:
                        from PIL import Image
                        tensor = classification(Image.fromarray(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))).numpy()[None]
                    else:
                        image = letterbox(image=image)
                        if channels == 3:
                            image = image[:, :, ::-1]
                        tensor = np.ascontiguousarray(image.transpose(2, 0, 1)[None], dtype=np.float32) / 255.0
                    return {input_name: tensor}
            quantize_unicode(onnx, quantize_static, onnx.load(str(exported)), str(converted), Reader(), quant_format=QuantFormat.QDQ,
                            activation_type=QuantType.QUInt8, weight_type=QuantType.QInt8,
                            per_channel=True, op_types_to_quantize=['Conv', 'MatMul', 'Gemm'])
            prepared = converted
        if config['format'] == 'onnx':
            graph, checks = check_onnx_output(prepared, input_shape, config['precision'])
            record.update(checks)
            if config['target'] == 'maixcam':
                record['maixcam_check'] = check_maixcam(graph, size, classes,
                                                       profile['family'], profile['head'])
        else:
            import torch
            with open(prepared, 'rb') as stream:
                traced = torch.jit.load(stream, map_location='cpu')
            with torch.inference_mode():
                traced(torch.zeros(input_shape))
            record['runtime_check'] = {'status': 'passed', 'provider': 'PyTorch CPU'}
        if sha256(config['weights']) != source_hash:
            raise ValueError('源权重在转换期间发生变化，请重新选择权重后导出。')
        if config['target'] == 'maixcam':
            record['guide'] = str(folder / 'MaixCAM使用说明.md')
            names = model.names
            labels = [names[i] for i in range(classes)]
            (folder / 'labels.txt').write_text('\n'.join(labels) + '\n', encoding='utf-8')
            family_check = record.get('maixcam_check') or {}
            (folder / 'MaixCAM使用说明.md').write_text(
                '# MaixCAM / MaixCAM Pro\n\n'
                f'上传 `{output.name}` 至 https://maixhub.com/toolbox/convert/maixcam ，'
                f'选择 **{profile["label"]}**、目标检测和实际板型。\n\n'
                f'输入：高 {size[0]} × 宽 {size[1]}，RGB / 255、按比例缩放补边；类别顺序见 labels.txt。\n\n'
                '准备 20～100 张有代表性的真实图片 ZIP（≤100 MB、无需标注），在 MaixHub 完成 INT8 量化。'
                '下载并将 .mud 与 .cvimodel 一起部署。\n\n'
                f'本地已识别模型家族为 {profile["label"]}，并检查 ONNX、输入尺寸、导出结构与 CPU 推理；'
                '未进行云端编译和板端精度验证。MaixHub 页面上的模型类型必须与此一致，否则转换会失败。\n\n'
                '此模式面向 MaixCAM / Pro，MaixCAM2 请按官方对应文档重新适配。\n'
                '官方说明：https://wiki.sipeed.com/maixpy/doc/zh/ai_model_converter/online_converter.html\n', encoding='utf-8')
        output_bytes, output_hash = prepared.stat().st_size, sha256(prepared)
        prepared.replace(output)
        record.update(status='completed', output=str(output), bytes=output_bytes,
                      sha256=output_hash, task=model.task, names=model.names,
                      note=(f'{profile["label"]} 检测导出与检查通过（{family_check.get("profile", profile["family"])}）；'
                            '尚需 MaixHub 云端量化与板端验证。' if config['target'] == 'maixcam' else
                            'INT8 为静态 QDQ 量化；请在目标设备上重新验证精度。FP16 需目标推理引擎支持半精度算子。'))
        save()
        print('完成：' + str(output), flush=True)
        return record
    except Exception as error:
        record.update(status='failed', error=str(error))
        for field in ('output', 'bytes', 'sha256'):
            record.pop(field, None)
        save()
        raise
    finally:
        for scratch in (source, converted, exported, output):
            if scratch is not None and not (scratch == output and record['status'] == 'completed'):
                try:
                    scratch.unlink(missing_ok=True)
                except OSError as error:
                    print(f'无法清理临时文件 {scratch.name}：{error}', flush=True)


if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
    try:
        payload = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
        result = run(payload['root'], payload)
        print('EXPORT_RESULT:' + json.dumps(result, ensure_ascii=False), flush=True)
    except Exception as error:
        import traceback
        traceback.print_exc()
        print('失败：' + str(error), flush=True)
        sys.exit(1)
