/**
 * Local background removal via @huggingface/transformers (ONNX in Node).
 * First run downloads model weights into .cache/huggingface-transformers (~tens of MB).
 * No third-party API keys; needs network once for the model unless cached.
 */

const path = require('path');

let segmenterPromise;

function cacheDir() {
  return path.join(process.cwd(), '.cache', 'huggingface-transformers');
}

async function getTransformers() {
  return import('@huggingface/transformers');
}

async function getSegmenter() {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const tf = await getTransformers();
      tf.env.cacheDir = cacheDir();
      const model = process.env.LOCAL_BG_MODEL || 'Xenova/modnet';
      return tf.pipeline('background-removal', model);
    })();
  }
  return segmenterPromise;
}

let sharpModule;
function getSharp() {
  if (sharpModule !== undefined) return sharpModule;
  try {
    sharpModule = require('sharp');
  } catch {
    sharpModule = null;
  }
  return sharpModule;
}

/**
 * Boost mid-range alpha to recover subject edges when the model is too aggressive.
 * @param {Buffer} pngBuffer
 * @param {number} strength 0–100 (0 = no change)
 */
async function applyMatteRecovery(pngBuffer, strength) {
  const s = Number(strength);
  if (!s || s <= 0) return pngBuffer;
  const sharp = getSharp();
  if (!sharp) return pngBuffer;

  const { data, info } = await sharp(pngBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 4) return pngBuffer;

  const add = (Math.min(100, s) / 100) * 140;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a <= 0 || a >= 255) continue;
    data[i + 3] = Math.min(255, Math.round(a + add * Math.sqrt(a / 255)));
  }

  return sharp(Buffer.from(data), {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png()
    .toBuffer();
}

/**
 * @param {Buffer} imageBuffer
 * @param {string} [mimeType] e.g. image/png
 * @param {{ matteRecovery?: number }} [options] matteRecovery 0–100 pulls back semi-transparent pixels (less aggressive removal)
 * @returns {Promise<Buffer>} PNG with alpha
 */
async function removeBackgroundLocal(imageBuffer, mimeType = 'image/png', options = {}) {
  if (!imageBuffer?.length) throw new Error('Empty image');
  const tf = await getTransformers();
  const segmenter = await getSegmenter();
  const mt = String(mimeType).toLowerCase();
  const blobType = mt.includes('jpeg') || mt.includes('jpg') ? 'image/jpeg' : mt.includes('webp') ? 'image/webp' : 'image/png';
  const blob = new Blob([imageBuffer], { type: blobType });
  const img = await tf.RawImage.fromBlob(blob);
  const out = await segmenter(img);
  let buf = await out.toSharp().png().toBuffer();
  buf = await applyMatteRecovery(buf, options.matteRecovery);
  return buf;
}

module.exports = { removeBackgroundLocal, cacheDir };
