const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {parseGpus, sampleResources} = require('./training-resources.cjs');

async function run() {
  assert.deepEqual(parseGpus('0, GPU A, 42, 1024, 8192\r\n1, GPU B, [N/A], [N/A], 16384'), [
    {index: '0', name: 'GPU A', utilization: 42, usedMiB: 1024, totalMiB: 8192},
    {index: '1', name: 'GPU B', utilization: null, usedMiB: null, totalMiB: 16384}
  ]);
  assert.deepEqual(parseGpus(''), []);
  const [first, second] = await Promise.all([sampleResources(), sampleResources()]);
  assert.equal(first, second, 'overlapping polls share one sample');
  assert.ok(first.memory.used >= 0 && first.memory.used <= first.memory.total);

  const source = fs.readFileSync(path.join(__dirname, 'studio.js'), 'utf8');
  const stored = new Map([['training-batch', '2'], ['training-epochs', '250']]);
  const nodes = new Map();
  function get(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {
      min: '1', max: selector === '#train-batch' ? '512' : '10000', value: '4',
      addEventListener(event, callback) { this[event] = callback; },
      checkValidity() { return Number.isInteger(Number(this.value)) && Number(this.value) >= Number(this.min) && Number(this.value) <= Number(this.max); },
      reportValidity() {}, replaceChildren() {}, append() {}
    });
    return nodes.get(selector);
  }
  let submitted;
  const context = {$: get, Number, Date, localStorage: {
    getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value)
  }, api: {trainingResources: async () => first, state: async () => ({})},
  document: {createElement: () => ({append() {}})}, toast() {},
   editor: {settleEdits: async () => {}}, splitArgs: () => ({}), update() {},
  rpc: async (method, args) => { submitted = args; }};
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('// Persist only validated values'), source.indexOf("$('#train-stop').onclick")), context);
  assert.equal(get('#train-batch').value, '2');
  assert.equal(get('#train-epochs').value, '250');
  get('#train-batch').value = '1';
  get('#train-batch').change();
  assert.equal(stored.get('training-batch'), '1');
  await get('#training-form').onsubmit({preventDefault() {}});
  assert.equal(submitted.batch, 1);
  assert.equal(submitted.epochs, 250);
  submitted = null;
  get('#train-batch').value = '1.5';
  await get('#training-form').onsubmit({preventDefault() {}});
  assert.equal(submitted, null, 'invalid batch must not start training');
  await context.refreshTrainingResources();
  assert.match(get('#training-resources-note').textContent, /整机占用/);
  context.api.trainingResources = async () => { throw Error('unavailable'); };
  await context.refreshTrainingResources();
  assert.match(get('#training-resources-note').textContent, /重试/);
  console.log('Training settings and resources passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
