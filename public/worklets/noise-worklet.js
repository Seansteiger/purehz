/**
 * PureHz Colored Noise AudioWorkletProcessor
 *
 * Registered as 'purehz-noise-processor'.
 * Generates zero-allocation, uncorrelated stereo noise across 6 acoustic profiles:
 *   0: White  (flat 0 dB/oct spectrum, 0.28 headroom)
 *   1: Pink   (Paul Kellet 7-stage 1/f filter, -3 dB/oct, scaled 0.11)
 *   2: Brown  (-6 dB/oct leaky integrator + 1st-order DC blocker + soft tanh)
 *   3: Green  (Pink base; AudioEngine applies 500 Hz Q=0.8 bandpass)
 *   4: Blue   (+3 dB/oct high-frequency tilt via differentiated pink, capped ~0.14)
 *   5: Violet (+6 dB/oct high-frequency emphasis via 2nd-order tilt, capped ~0.10)
 */

const MAX_CHANNELS = 8;

class PureHzNoiseProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      {
        name: 'colorIndex',
        defaultValue: 1,
        minValue: 0,
        maxValue: 5,
        automationRate: 'k-rate',
      },
      {
        name: 'gain',
        defaultValue: 1,
        minValue: 0,
        maxValue: 1,
        automationRate: 'a-rate',
      },
    ];
  }

  constructor() {
    super();

    // Independent per-channel xorshift32 PRNG seeds (L and R uncorrelated)
    this._seeds = new Uint32Array(MAX_CHANNELS);
    const initialSeeds = [
      0x13579bdf,
      0x9e3779b9,
      0x2468ace0,
      0x7f4a7c15,
      0x3c6ef372,
      0xa54ff53a,
      0x510e527f,
      0x9b05688c,
    ];
    for (let i = 0; i < MAX_CHANNELS; i++) {
      this._seeds[i] = initialSeeds[i];
    }

    // Paul Kellet 7-stage pink filter states per channel
    this._b0 = new Float64Array(MAX_CHANNELS);
    this._b1 = new Float64Array(MAX_CHANNELS);
    this._b2 = new Float64Array(MAX_CHANNELS);
    this._b3 = new Float64Array(MAX_CHANNELS);
    this._b4 = new Float64Array(MAX_CHANNELS);
    this._b5 = new Float64Array(MAX_CHANNELS);
    this._b6 = new Float64Array(MAX_CHANNELS);

    // Brown leaky integrator + DC-offset blocker states per channel
    this._brown = new Float64Array(MAX_CHANNELS);
    this._brownPrevIn = new Float64Array(MAX_CHANNELS);
    this._brownDcOut = new Float64Array(MAX_CHANNELS);

    // Blue & Violet differentiation states per channel
    this._prevPink = new Float64Array(MAX_CHANNELS);
    this._prevWhite = new Float64Array(MAX_CHANNELS);
    this._prevDiff1 = new Float64Array(MAX_CHANNELS);
  }

  process(_inputs, outputs, parameters) {
    const output = outputs[0];
    if (!output || output.length === 0) {
      return true;
    }

    const colorParam = parameters.colorIndex;
    const gainParam = parameters.gain;
    const colorIndex = Math.max(0, Math.min(5, Math.round(colorParam[0])));
    const gainIsScalar = gainParam.length === 1;
    const scalarGain = gainParam[0];

    const channelCount = Math.min(output.length, MAX_CHANNELS);

    for (let ch = 0; ch < channelCount; ch++) {
      const channelData = output[ch];
      const len = channelData.length;

      let seed = this._seeds[ch];
      let b0 = this._b0[ch];
      let b1 = this._b1[ch];
      let b2 = this._b2[ch];
      let b3 = this._b3[ch];
      let b4 = this._b4[ch];
      let b5 = this._b5[ch];
      let b6 = this._b6[ch];
      let brown = this._brown[ch];
      let brownPrevIn = this._brownPrevIn[ch];
      let brownDcOut = this._brownDcOut[ch];
      let prevPink = this._prevPink[ch];
      let prevWhite = this._prevWhite[ch];
      let prevDiff1 = this._prevDiff1[ch];

      for (let i = 0; i < len; i++) {
        // Fast xorshift32 PRNG mapped to [-1, 1)
        seed ^= seed << 13;
        seed ^= seed >>> 17;
        seed ^= seed << 5;
        const white = (seed >>> 0) / 2147483648 - 1;

        let sample = 0;

        if (colorIndex === 0) {
          // White noise: flat spectrum with 0.28 headroom
          sample = white * 0.28;
        } else if (colorIndex === 1 || colorIndex === 3) {
          // Pink noise (Paul Kellet 7-stage) & Green noise base
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
          b6 = white * 0.115926;
          sample = pink * 0.11;
        } else if (colorIndex === 2) {
          // Brown / Red: -6 dB/oct leaky integrator + 1st-order DC blocker
          brown = (brown + 0.02 * white) / 1.02;
          brownDcOut = brown - brownPrevIn + 0.995 * brownDcOut;
          brownPrevIn = brown;
          sample = Math.tanh(brownDcOut * 1.6);
        } else if (colorIndex === 4) {
          // Blue: +3 dB/oct via differentiated Paul Kellet pink noise, capped ~0.14
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
          b6 = white * 0.115926;
          const blueRaw = pink - prevPink;
          prevPink = pink;
          sample = 0.14 * Math.tanh(blueRaw * 0.9);
        } else {
          // Violet: +6 dB/oct high-frequency emphasis via 2nd-order tilt, capped ~0.10
          const diff1 = white - prevWhite;
          prevWhite = white;
          const violetRaw = diff1 - 0.35 * prevDiff1;
          prevDiff1 = diff1;
          sample = 0.10 * Math.tanh(violetRaw * 0.85);
        }

        const g = gainIsScalar ? scalarGain : gainParam[i];
        channelData[i] = sample * g;
      }

      this._seeds[ch] = seed;
      this._b0[ch] = b0;
      this._b1[ch] = b1;
      this._b2[ch] = b2;
      this._b3[ch] = b3;
      this._b4[ch] = b4;
      this._b5[ch] = b5;
      this._b6[ch] = b6;
      this._brown[ch] = brown;
      this._brownPrevIn[ch] = brownPrevIn;
      this._brownDcOut[ch] = brownDcOut;
      this._prevPink[ch] = prevPink;
      this._prevWhite[ch] = prevWhite;
      this._prevDiff1[ch] = prevDiff1;
    }

    return true;
  }
}

registerProcessor('purehz-noise-processor', PureHzNoiseProcessor);
