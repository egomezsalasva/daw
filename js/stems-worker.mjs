#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const demucsRoot = path.dirname(require.resolve("demucs/package.json"));

const { separateTracks } = await import(path.join(demucsRoot, "dist/apply.js"));
const { ONNXHTDemucs } = await import(
  path.join(demucsRoot, "dist/onnx-htdemucs.js")
);
const { samplesToWav, wavToSamples } = await import(
  path.join(demucsRoot, "dist/wav-utils.js")
);

const TARGET_RATE = 44100;
const STEM_ORDER = ["drums", "bass", "other", "vocals"];

function emit(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function resampleChannel(input, fromRate, toRate) {
  if (fromRate === toRate) {
    return input;
  }
  const ratio = fromRate / toRate;
  const length = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const source = i * ratio;
    const left = Math.floor(source);
    const right = Math.min(input.length - 1, left + 1);
    const frac = source - left;
    output[i] = input[left] * (1 - frac) + input[right] * frac;
  }
  return output;
}

function toStereo44100(raw) {
  let [left, right] = raw.channelData;
  if (!right) {
    right = left;
  }
  left = resampleChannel(left, raw.sampleRate, TARGET_RATE);
  right = resampleChannel(right, raw.sampleRate, TARGET_RATE);
  const length = Math.min(left.length, right.length);
  return {
    channelData: [left.subarray(0, length), right.subarray(0, length)],
    sampleRate: TARGET_RATE,
  };
}

async function main() {
  const inputPath = process.argv[2];
  const outputDir = process.argv[3];
  if (!inputPath || !outputDir) {
    emit({
      type: "error",
      message: "Usage: stems-worker <input.wav> <outputDir>",
    });
    process.exit(1);
  }

  emit({ type: "status", message: "Loading model…" });
  const weights = fs.readFileSync(
    path.join(demucsRoot, "htdemucs.onnx")
  ).buffer;
  const model = await ONNXHTDemucs.init(weights);

  emit({ type: "status", message: "Reading audio…" });
  const inputBuffer = new Uint8Array(fs.readFileSync(inputPath));
  const rawAudio = toStereo44100(wavToSamples(inputBuffer));

  emit({ type: "status", message: "Separating stems…" });
  const tracks = await separateTracks(model, rawAudio, (step, total) => {
    emit({ type: "progress", step, total });
  });

  fs.mkdirSync(outputDir, { recursive: true });
  const stems = {};
  for (const name of STEM_ORDER) {
    const samples = tracks[name];
    if (!samples) {
      continue;
    }
    const file = path.join(outputDir, `${name}.wav`);
    fs.writeFileSync(
      file,
      samplesToWav(samples.channelData, samples.sampleRate)
    );
    stems[name] = file;
  }

  emit({ type: "done", stems });
}

main().catch((error) => {
  emit({ type: "error", message: error?.message || String(error) });
  process.exit(1);
});
