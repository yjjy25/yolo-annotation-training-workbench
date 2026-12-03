const os = require('node:os');
const {execFile} = require('node:child_process');

function parseGpus(output) {
  const number = value => {
    const text = value.trim();
    return /^\d+(\.\d+)?$/.test(text) ? Number(text) : null;
  };
  return output.trim().split(/\r?\n/).filter(Boolean).map(line => {
    const [index, name, utilization, used, total] = line.split(',').map(value => value.trim());
    return {index, name, utilization: number(utilization || ''),
      usedMiB: number(used || ''), totalMiB: number(total || '')};
  });
}

let pending = null;
let cached = null;
async function sampleResources() {
  if (cached && Date.now() - cached.sampledAt < 2000) return cached;
  if (pending) return pending;
  pending = new Promise(resolve => {
    execFile('nvidia-smi', [
      '--query-gpu=index,name,utilization.gpu,memory.used,memory.total',
      '--format=csv,noheader,nounits'
    ], {windowsHide: true, timeout: 1800, maxBuffer: 65536}, (error, stdout) => {
      const total = os.totalmem();
      const used = total - os.freemem();
      cached = {sampledAt: Date.now(), memory: {used, total, percent: used / total * 100},
        gpus: error ? [] : parseGpus(stdout),
        gpuError: error ? 'GPU 数据暂不可用（需要 NVIDIA 显卡和驱动）' : null};
      resolve(cached);
    });
  });
  try { return await pending; } finally { pending = null; }
}

module.exports = {sampleResources, parseGpus};
