import { pipeline, env, RawImage } from '@huggingface/transformers';
import { writeFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
env.cacheDir = path.join(__dirname, '..', '.cache', 'huggingface-transformers');

const url =
  'https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/portrait-of-woman_small.jpg';

console.log('Loading model (first run downloads ~tens of MB)...');
const segmenter = await pipeline('background-removal', 'Xenova/modnet');
console.log('Running...');
const out = await segmenter(url);
const buf = await out.toSharp().png().toBuffer();
const outPath = path.join(__dirname, '..', 'test-bg-out.png');
writeFileSync(outPath, buf);
console.log('Wrote', outPath, buf.length);
