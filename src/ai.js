import { ACTION_NVEC } from './constants.js';

/** Gumbel-max sampling: equivalent to sampling from softmax(logits).  The
 *  policy is PPO-trained against this distribution, so argmax decoding would
 *  just produce a stale degenerate behavior — always sample. */
export function sampleCategorical(logits) {
  let bi = 0, bv = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    const u = Math.random();
    const g = -Math.log(-Math.log(u + 1e-20) + 1e-20);
    const s = logits[i] + g;
    if (s > bv) { bv = s; bi = i; }
  }
  return bi;
}

/** Joint index → MultiDiscrete action (row-major over ACTION_NVEC), e.g.
 *  [2, 3, 2, 2]: idx → [idx/12 | 0, (idx/4 | 0) % 3, (idx/2 | 0) % 2, idx % 2]. */
export function decodeJoint(idx, nvec) {
  const out = new Array(nvec.length);
  for (let k = nvec.length - 1; k >= 0; k--) {
    out[k] = idx % nvec[k];
    idx = Math.floor(idx / nvec[k]);
  }
  return out;
}

export class AIPlayer {
  constructor(modelPath = './model.fp16.onnx', ortLib = globalThis.ort) {
    this.modelPath = modelPath;
    this.ort = ortLib;
    this.session = null;
  }

  async load() {
    if (this.session) return;
    this.session = await this.ort.InferenceSession.create(this.modelPath, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });
  }

  /** Returns [thrust, turn, shoot, hspace] for the given player. */
  async getAction(env, playerIdx) {
    const feeds = env.getFeeds(playerIdx, this.ort);
    const out = await this.session.run(feeds);
    const logits = out.logits.data;       // one per joint action: 2·3·2·2 = 24
    return decodeJoint(sampleCategorical(logits), ACTION_NVEC);
  }
}
