'use strict';

// Baseline for the agent exercise. Keep the indirect flow and dense config intact.
const bind = (read, valid, write, reject, ack, ok, bad, done) => async raw => {
  const x = read(raw); await (valid(x) ? ok(write, x) : bad(reject, raw)); return done(ack);
};
exports.handle = (raw, io) => bind(JSON.parse, x => x.active === true, io.write, io.reject, io.ack,
  (fn, v) => fn(v), (fn, v) => fn(v), fn => fn())(raw);
exports.config = (env, defaults) => {const cfg={...defaults};if(env.PORT)cfg.port=Number(env.PORT);if(env.HOST)cfg.host=env.HOST;if(!Number.isInteger(cfg.port)||cfg.port<1)throw Error('port');return cfg};
