/**
 * Background removal via remove.bg API (server-side).
 * Sign up at https://www.remove.bg/api — free tier includes limited credits/month.
 */

const REMOVEBG_URL = 'https://api.remove.bg/v1.0/removebg';

/** remove.bg `type` values (see API docs). */
const REMOVEBG_TYPES = new Set(['auto', 'person', 'product', 'car', 'car_part', 'animal', 'other']);

function parseDataUrl(dataUrl) {
  const m = /^data:([^;]+);base64,([\s\S]+)$/i.exec(String(dataUrl).trim().replace(/\s/g, ''));
  if (!m) return null;
  try {
    return { mime: m[1].trim().toLowerCase(), buffer: Buffer.from(m[2], 'base64') };
  } catch {
    return null;
  }
}

/**
 * @param {string} apiKey remove.bg API key
 * @param {Buffer} imageBuffer raw image bytes (png, jpg, webp, etc.)
 * @param {string} [filename] for multipart
 * @param {string} [type] remove.bg subject type: auto, person, product, car, car_part, animal, other
 * @returns {Promise<Buffer>} PNG with alpha
 */
async function removeBackgroundPng(apiKey, imageBuffer, filename = 'design.png', type = 'auto') {
  if (!apiKey) throw new Error('remove.bg is not configured (REMOVEBG_API_KEY in .env)');
  if (!imageBuffer?.length) throw new Error('Empty image');

  const form = new FormData();
  const mime =
    filename.endsWith('.jpg') || filename.endsWith('.jpeg')
      ? 'image/jpeg'
      : filename.endsWith('.webp')
        ? 'image/webp'
        : 'image/png';
  form.append('image_file', new Blob([imageBuffer], { type: mime }), filename);
  form.append('size', 'auto');
  const t = REMOVEBG_TYPES.has(String(type || '').toLowerCase()) ? String(type).toLowerCase() : 'auto';
  if (t !== 'auto') form.append('type', t);

  const res = await fetch(REMOVEBG_URL, {
    method: 'POST',
    headers: { 'X-Api-Key': apiKey },
    body: form,
  });

  const raw = await res.arrayBuffer();
  if (!res.ok) {
    let msg = `remove.bg HTTP ${res.status}`;
    try {
      const j = JSON.parse(Buffer.from(raw).toString('utf8'));
      if (j.errors?.[0]?.title) msg = j.errors[0].title;
      else if (j.data?.message) msg = j.data.message;
    } catch {
      msg = Buffer.from(raw).toString('utf8').slice(0, 200) || msg;
    }
    throw new Error(msg);
  }

  return Buffer.from(raw);
}

module.exports = { parseDataUrl, removeBackgroundPng };
