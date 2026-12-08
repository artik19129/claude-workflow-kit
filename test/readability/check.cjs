'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { handle, config } = require(path.resolve(process.argv[2] || path.join(__dirname, 'flow.cjs')));

async function checkMessage(active, fail) {
  const events = [];
  const raw = JSON.stringify({ active });
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  async function record(step, value) {
    events.push([step, value]);
    await pending;
    if (fail) throw new Error('delivery failed');
  }
  const io = {
    write: value => record('write', value),
    reject: value => record('reject', value),
    ack() { events.push(['ack']); return 17; },
  };

  const operation = handle(raw, io);
  const expected = active ? [['write', { active }]] : [['reject', raw]];
  assert.deepEqual(events, expected);
  release();
  if (fail) {
    await assert.rejects(operation, /delivery failed/);
  } else {
    assert.equal(await operation, 17);
    expected.push(['ack']);
  }
  assert.deepEqual(events, expected);
}

async function main() {
  for (const active of [true, false]) {
    for (const fail of [true, false]) await checkMessage(active, fail);
  }

  const defaults = Object.freeze({ port: 80, host: 'local' });
  assert.deepEqual(config({}, defaults), defaults);
  assert.deepEqual(config({ PORT: '65536', HOST: 'other' }, defaults), { port: 65536, host: 'other' });
  assert.throws(() => config({ PORT: '2.5' }, defaults), /port/);
  console.log('PASS: delivery order, failure propagation, acknowledgement and config contract.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
