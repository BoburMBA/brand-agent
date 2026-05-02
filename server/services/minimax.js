const config = require('../config');

const OFFICIAL_IMAGE_URL = 'https://api.minimax.io/v1/image_generation';

/** Appended to every image prompt so generation steers away from obvious third-party IP (models may still err—human review before selling). */
const IP_SAFE_IMAGE_INSTRUCTION =
  ' Merch-safe original graphic only: do not depict or closely imitate any copyrighted character, franchise mascot, video/anime/comic/movie character, sports or league logos, car brand badges, luxury monograms, or a recognizable celebrity face or name. No trademarked symbols or distinctive trade dress copied from existing brands. Use invented characters, parody-original visuals, generic archetypes, and made-up logos/wordmarks instead.';

async function postChat(apiKey, messages) {
  if (!apiKey) throw new Error('No MiniMax key: set MINIMAX_API_KEY in .env or paste your key in Setup (X-MiniMax-Key).');
  const body = {
    model: config.minimaxTextModel,
    messages,
  };
  const res = await fetch(config.minimaxChatUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || data.error || 'MiniMax API error');
  return data.choices?.[0]?.message?.content || '';
}

async function chat(apiKey, userMessages, systemPrompt) {
  const messages = [{ role: 'system', content: systemPrompt }, ...userMessages];
  return postChat(apiKey, messages);
}

async function chatVision(apiKey, systemPrompt, userText, imageUrl) {
  const userContent = [
    { type: 'text', text: userText },
    { type: 'image_url', image_url: { url: imageUrl } },
  ];
  const messages = [{ role: 'system', content: systemPrompt }, { role: 'user', content: userContent }];
  return postChat(apiKey, messages);
}

function extractImageFromData(data) {
  const d = data?.data;
  if (d == null) return null;

  if (Array.isArray(d) && d[0]) {
    const row = d[0];
    return row.url || row.b64_json || null;
  }

  if (typeof d !== 'object') return null;

  if (Array.isArray(d.image_urls) && d.image_urls[0]) return d.image_urls[0];
  if (typeof d.image_urls === 'string' && d.image_urls.startsWith('http')) return d.image_urls;

  if (Array.isArray(d.image_base64) && d.image_base64[0]) return d.image_base64[0];
  if (typeof d.image_base64 === 'string' && d.image_base64.length > 100) return d.image_base64;

  if (typeof d.url === 'string' && d.url.startsWith('http')) return d.url;
  if (typeof d.image_url === 'string') return d.image_url;

  return null;
}

function isNonRetryableMiniMaxCode(code) {
  return code === 1008 || code === 1026;
}

async function imageRequest(apiKey, endpointUrl, prompt, responseFormat) {
  const body = {
    model: config.minimaxImageModel,
    prompt,
    n: 1,
    aspect_ratio: config.minimaxImageAspectRatio,
    response_format: responseFormat,
  };

  const res = await fetch(endpointUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const raw = await res.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    const err = new Error(`Image API returned non-JSON (${res.status}): ${raw.slice(0, 400)}`);
    err.nonRetryable = res.status === 401 || res.status === 403;
    throw err;
  }

  const br = data.base_resp;
  if (br && typeof br.status_code === 'number' && br.status_code !== 0) {
    const code = br.status_code;
    const hint =
      code === 1008
        ? ' (insufficient balance / quota)'
        : code === 1026
          ? ' (sensitive prompt — simplify design_prompt)'
          : code === 1004 || code === 2049
            ? ' (API key rejected for this host — try MINIMAX_IMAGE_API_URL)'
            : code === 1002
              ? ' (rate limit)'
              : code === 2013
                ? ' (invalid parameters)'
                : '';
    const err = new Error((br.status_msg || `MiniMax image error ${code}`) + hint);
    err.nonRetryable = isNonRetryableMiniMaxCode(code);
    throw err;
  }

  if (!res.ok) {
    const err = new Error(
      data.message || data.error || data.msg || `HTTP ${res.status}: ${raw.slice(0, 300)}`
    );
    err.nonRetryable = res.status === 401 || res.status === 403;
    throw err;
  }

  return extractImageFromData(data);
}

/**
 * Text-to-image. Official docs use https://api.minimax.io/v1/image_generation with response_format base64.
 * api.minimaxi.chat often 400s for image while chat works — default host is api.minimax.io.
 */
async function image(apiKey, prompt) {
  if (!apiKey) throw new Error('No MiniMax key: set MINIMAX_API_KEY in .env or paste your key in Setup (X-MiniMax-Key).');
  const base = String(prompt || '').trim();
  if (!base) throw new Error('Empty image prompt — run copy step first (design_prompt required).');
  const room = Math.max(0, 1500 - IP_SAFE_IMAGE_INSTRUCTION.length);
  const p = (base.slice(0, room) + IP_SAFE_IMAGE_INSTRUCTION).trim();

  const configured = config.minimaxImageUrl;
  const hosts = [];
  if (configured) hosts.push(configured);
  if (!hosts.includes(OFFICIAL_IMAGE_URL)) hosts.push(OFFICIAL_IMAGE_URL);
  const uniqueHosts = [...new Set(hosts)];

  const formats = ['base64', 'url'];
  let lastError = 'Unknown error';

  for (const host of uniqueHosts) {
    for (const fmt of formats) {
      try {
        const out = await imageRequest(apiKey, host, p, fmt);
        if (out) return out;
        lastError = `Empty image payload from ${host} (${fmt})`;
      } catch (e) {
        lastError = e.message || String(e);
        if (e.nonRetryable) throw e;
      }
    }
  }

  throw new Error(
    `${lastError} — Set MINIMAX_IMAGE_API_URL=https://api.minimax.io/v1/image_generation in .env if needed.`
  );
}

async function textToSpeech(apiKey, text) {
  if (!apiKey) throw new Error('No MiniMax key for TTS.');
  const trimmed = String(text || '').trim().slice(0, 10000);
  if (!trimmed) throw new Error('No text to speak');

  const payload = {
    model: config.minimaxTtsModel,
    text: trimmed,
    stream: false,
    language_boost: 'auto',
    output_format: 'hex',
    voice_setting: {
      voice_id: config.minimaxTtsVoiceId,
      speed: 1,
      vol: 1,
      pitch: 0,
    },
    audio_setting: {
      sample_rate: 32000,
      bitrate: 128000,
      format: 'mp3',
      channel: 1,
    },
  };

  const res = await fetch(config.minimaxTtsUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  const code = data.base_resp?.status_code;
  if (!res.ok || (code !== undefined && code !== 0)) {
    const msg = data.base_resp?.status_msg || data.message || JSON.stringify(data);
    throw new Error(msg || 'MiniMax TTS error');
  }
  const hex = data.data?.audio;
  if (!hex || typeof hex !== 'string') {
    throw new Error('TTS returned no audio — check MINIMAX_TTS_URL (try https://api.minimax.io/v1/t2a_v2 if your key uses the global host)');
  }
  const buf = Buffer.from(hex.trim(), 'hex');
  return `data:audio/mpeg;base64,${buf.toString('base64')}`;
}

module.exports = { chat, chatVision, image, textToSpeech };
