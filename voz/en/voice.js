// English for the reading voice: tiny-voca by Muhammed Nazeem (Apache-2.0), and dizione, the phonemizer that goes with it
// (dizione/, his JavaScript port, as it is). worker.js runs the model; here a text becomes the numbers it takes.
// pronunciation.gz is what the phonemizer needs, packed: [two lengths] tables as JSON, the dictionary, the weights of the small
// model for words that are not in it.
import { Phonemizer } from "./dizione/engine.js";
import { Model } from "./dizione/g2p.js";
import { gunzip, unpackLexicon } from "./dizione/lexicon.js";
import { DATA } from "./dizione/tables.js";

export const MODEL = "en/model.onnx";
export const DATA_FILE = "en/pronunciation.gz";
export const HELLO = "Hello.";

const ABBREVIATIONS = /(?:\b(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|inc|ltd|co|e\.g|i\.e|a\.m|p\.m)|\b[A-HJ-Z])\.$/i;
export function sentences(text) {
  const parts = [];
  let current = "";
  for (const piece of text.replace(/\s+/g, " ").trim().split(/(?<=[.!?…]["'”’)\]]?)\s+(?=["'“‘(\[]?[A-Z0-9])/)) {
    current = current ? current + " " + piece : piece;
    if (!ABBREVIATIONS.test(current)) { parts.push(current); current = ""; }
  }
  if (current) parts.push(current);
  return parts.filter((part) => /[\p{L}\p{N}]/u.test(part));
}

/** → { config, phones(sentence): { ids, stress, text } | null } */
export async function open(packed) {
  const all = await gunzip(packed);
  const [a, b] = new Uint32Array(all.buffer.slice(0, 8));
  const own = JSON.parse(new TextDecoder().decode(all.subarray(8, 8 + a)));
  Object.assign(DATA, own.tables);
  const weights = new Float32Array(all.buffer.slice(8 + a + b));
  const tensors = new Map(own.tensors.map(([name, shape, from, count]) => [name, { shape, data: weights.subarray(from, from + count) }]));
  const phonemizer = new Phonemizer({ lexicon: unpackLexicon(all.subarray(8 + a, 8 + a + b)), align: own.align, model: new Model(own.g2p, (name) => tensors.get(name)), homographs: own.homographs });
  return {
    config: { sample_rate: own.rate, max_tokens: own.limit, voices: own.voices },
    phones(sentence) {
      try {
        const { ids, stress, symbols } = phonemizer.phonemize(sentence);
        return { ids, stress, text: symbols.join(" ") };
      } catch (error) {
        if (error.message === "the text has nothing to pronounce") return null;
        throw error;
      }
    },
  };
}
