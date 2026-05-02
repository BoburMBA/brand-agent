const express = require('express');
const crypto = require('crypto');
const config = require('../config');
const store = require('../store/jsonStore');
const minimax = require('../services/minimax');
const tavily = require('../services/tavily');
const shopify = require('../services/shopify');
const printful = require('../services/printful');
const buffer = require('../services/buffer');
const removeBg = require('../services/removeBg');
const localBgRemoval = require('../services/localBgRemoval');
const { parseJSONFromModel, parseJSONArray } = require('../utils/parseJson');

const router = express.Router();

/** @returns {Promise<{ buffer: Buffer, mimeType: string }>} */
async function resolveImageFromRequestBody(body) {
  const b = body || {};
  if (typeof b.imageDataUrl === 'string' && b.imageDataUrl.startsWith('data:')) {
    const parsed = removeBg.parseDataUrl(b.imageDataUrl);
    if (!parsed) throw new Error('Invalid imageDataUrl (expected data:*;base64,...)');
    return { buffer: parsed.buffer, mimeType: parsed.mime };
  }
  if (typeof b.imageUrl === 'string' && /^https?:\/\//i.test(b.imageUrl.trim())) {
    const imgRes = await fetch(b.imageUrl.trim(), { redirect: 'follow' });
    if (!imgRes.ok) throw new Error(`Could not download image (${imgRes.status})`);
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (!buf.length) throw new Error('Downloaded image is empty');
    const ct = (imgRes.headers.get('content-type') || '').toLowerCase();
    let mime = 'image/png';
    if (ct.includes('jpeg')) mime = 'image/jpeg';
    else if (ct.includes('webp')) mime = 'image/webp';
    return { buffer: buf, mimeType: mime };
  }
  if (typeof b.imageBase64 === 'string' && b.imageBase64.length > 50) {
    const buf = Buffer.from(String(b.imageBase64).replace(/\s/g, ''), 'base64');
    const mt = String(b.mimeType || 'image/png').toLowerCase();
    return { buffer: buf, mimeType: mt.includes('jpeg') ? 'image/jpeg' : mt.includes('webp') ? 'image/webp' : 'image/png' };
  }
  throw new Error('Provide imageDataUrl, imageUrl (https), or imageBase64');
}

function mimeToFilename(mime) {
  const m = String(mime).toLowerCase();
  if (m.includes('jpeg')) return 'design.jpg';
  if (m.includes('webp')) return 'design.webp';
  return 'design.png';
}

/** Prefer env key; optional browser key when ALLOW_CLIENT_MINIMAX_KEY is not false. */
function effectiveMinimaxKey(req) {
  const header = typeof req.headers['x-minimax-key'] === 'string' ? req.headers['x-minimax-key'].trim() : '';
  if (header && config.allowClientMinimaxKey) return header;
  return config.minimaxKey || '';
}

/** Prefer X-Tavily-Key from browser when allowed; else TAVILY_API_KEY from .env. */
function effectiveTavilyKey(req) {
  const header = typeof req.headers['x-tavily-key'] === 'string' ? req.headers['x-tavily-key'].trim() : '';
  if (header && config.allowClientTavilyKey) return header;
  return config.tavilyKey || '';
}

function tavilyKeySource(req, effectiveKey) {
  if (!effectiveKey) return 'none';
  const header = typeof req.headers['x-tavily-key'] === 'string' ? req.headers['x-tavily-key'].trim() : '';
  if (header && config.allowClientTavilyKey && header === effectiveKey) return 'client';
  return 'env';
}

function brandVoice() {
  const s = store.getSettings();
  return s.brandVoice || config.brandVoice || 'Bold Gen Z meme clothing, 18-28 audience';
}

router.get('/health', (req, res) => {
  res.json({
    ok: true,
    minimax: Boolean(config.minimaxKey),
    minimaxTextModel: config.minimaxTextModel,
    minimaxImageModel: config.minimaxImageModel,
    minimaxTtsModel: config.minimaxTtsModel,
    minimaxTtsVoiceId: config.minimaxTtsVoiceId,
    clientMinimaxKeyAllowed: Boolean(config.allowClientMinimaxKey),
    shopify: Boolean(config.shopifyStore && config.shopifyToken),
    printful: Boolean(config.printfulKey && config.printfulVariantId),
    buffer: Boolean(config.bufferToken && config.bufferProfile),
    tavily: Boolean(config.tavilyKey),
    clientTavilyKeyAllowed: Boolean(config.allowClientTavilyKey),
    removeBg: Boolean(config.removeBgKey),
    localBgRemoval: true,
    localBgModel: process.env.LOCAL_BG_MODEL || 'Xenova/modnet',
    brandVoiceConfigured: Boolean(brandVoice()?.length),
  });
});

router.get('/settings', (req, res) => {
  const s = store.getSettings();
  res.json({
    brandVoice: s.brandVoice || config.brandVoice || '',
  });
});

router.put('/settings', express.json({ limit: '256kb' }), (req, res) => {
  const { brandVoice } = req.body || {};
  if (typeof brandVoice !== 'string') {
    return res.status(400).json({ error: 'brandVoice must be a string' });
  }
  store.saveSettings({ ...store.getSettings(), brandVoice });
  res.json({ ok: true });
});

router.post('/minimax/text', express.json({ limit: '512kb' }), async (req, res) => {
  try {
    const { messages, system } = req.body || {};
    if (!Array.isArray(messages)) return res.status(400).json({ error: 'messages array required' });
    const text = await minimax.chat(effectiveMinimaxKey(req), messages, system || '');
    res.json({ text });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.post('/minimax/image', express.json({ limit: '256kb' }), async (req, res) => {
  try {
    const { prompt } = req.body || {};
    if (prompt == null || String(prompt).trim() === '') {
      return res.status(400).json({ error: 'prompt required (design_prompt from copy step is empty)' });
    }
    const result = await minimax.image(effectiveMinimaxKey(req), prompt);
    res.json({ result });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/**
 * Cut out the subject → PNG with alpha (remove.bg). Needs REMOVEBG_API_KEY in .env.
 * Body: { imageDataUrl: "data:image/png;base64,..." } or { imageBase64, mimeType? }.
 */
router.post('/image/remove-background', express.json({ limit: '12mb' }), async (req, res) => {
  try {
    const { buffer, mimeType } = await resolveImageFromRequestBody(req.body);
    const type =
      typeof req.body?.removeBgType === 'string' ? req.body.removeBgType.trim().toLowerCase() : 'auto';
    const out = await removeBg.removeBackgroundPng(
      config.removeBgKey,
      buffer,
      mimeToFilename(mimeType),
      type
    );
    const dataUrl = `data:image/png;base64,${out.toString('base64')}`;
    res.json({ ok: true, dataUrl, provider: 'remove.bg' });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/**
 * Same inputs as /image/remove-background; runs ONNX model locally (no remove.bg).
 * First request may take a while while the model downloads into .cache/huggingface-transformers.
 */
router.post('/local/remove-background', express.json({ limit: '12mb' }), async (req, res) => {
  try {
    const { buffer, mimeType } = await resolveImageFromRequestBody(req.body);
    let matteRecovery = Number(req.body?.matteRecovery);
    if (!Number.isFinite(matteRecovery)) matteRecovery = 0;
    matteRecovery = Math.max(0, Math.min(100, matteRecovery));
    const out = await localBgRemoval.removeBackgroundLocal(buffer, mimeType, { matteRecovery });
    const dataUrl = `data:image/png;base64,${out.toString('base64')}`;
    res.json({
      ok: true,
      dataUrl,
      provider: 'local',
      model: process.env.LOCAL_BG_MODEL || 'Xenova/modnet',
      matteRecovery,
    });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/** Image understanding (multimodal M2.7): public URL or data URL / base64 image. */
router.post('/minimax/vision', express.json({ limit: '12mb' }), async (req, res) => {
  try {
    const { imageUrl, prompt } = req.body || {};
    if (!imageUrl || typeof imageUrl !== 'string') {
      return res.status(400).json({ error: 'imageUrl required (https URL or data:image/...;base64,...)' });
    }
    const sys =
      'You advise a meme clothing brand. Be concise: print readability, contrast, humor. Call out any likely third-party IP (recognizable characters, logos, trade dress) that could be unsafe to sell on merch.';
    const userQ =
      typeof prompt === 'string' && prompt.trim()
        ? prompt.trim()
        : 'Critique this as a t-shirt graphic: composition, legibility at small print, meme appeal, and one improvement.';
    const text = await minimax.chatVision(effectiveMinimaxKey(req), sys, userQ, imageUrl.trim());
    res.json({ text });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/** Speech (Plus TTS): returns base64 data URL for playback. */
router.post('/minimax/tts', express.json({ limit: '256kb' }), async (req, res) => {
  try {
    const { text } = req.body || {};
    const dataUrl = await minimax.textToSpeech(effectiveMinimaxKey(req), text);
    res.json({ audioDataUrl: dataUrl });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

const TREND_TAVILY_QUERY = 'current viral memes Gen Z TikTok trends fashion merch ideas 2026';

router.post('/trends', express.json({ limit: '64kb' }), async (req, res) => {
  try {
    const startedAt = new Date().toISOString();
    const bv = brandVoice();

    const tavilyKey = effectiveTavilyKey(req);
    const tavilyBlock = {
      provider: 'Tavily Search API',
      configured: Boolean(tavilyKey),
      keySource: tavilyKeySource(req, tavilyKey),
      status: 'skipped',
      query: TREND_TAVILY_QUERY,
      searchDepth: 'basic',
      maxResults: 6,
      sources: [],
      answerPreview: null,
      error: null,
      fetchedAt: null,
    };

    let webContext = '';
    if (tavilyKey) {
      try {
        const tw = await tavily.searchWithMeta(tavilyKey, TREND_TAVILY_QUERY);
        tavilyBlock.fetchedAt = new Date().toISOString();
        tavilyBlock.status = 'used';
        tavilyBlock.sources = tw.sources;
        if (tw.answer) tavilyBlock.answerPreview = tw.answer.slice(0, 500);
        webContext = tw.snippet;
      } catch (te) {
        tavilyBlock.status = 'failed';
        tavilyBlock.error = te.message || String(te);
        webContext = `(Web search unavailable: ${tavilyBlock.error})`;
      }
    }

    const userContent =
      (webContext
        ? `Use this real-world search context as inspiration (do not copy verbatim):\n${webContext}\n\n`
        : '') +
      'Generate 6 current trending meme or cultural moment ideas that would work great as funny clothing product concepts. Focus on things that are trending right now in Gen Z culture, social media, gaming, pop culture, or relatable daily life humor. Each idea must feel visually distinct from the others (different hook, metaphor, or subject—not six variations of spotlight-on-text or gold/black drama). Ideas must be safe for original merch: do not center on specific copyrighted characters, named franchises, team logos, or celebrities—use generic vibes, original angles, or parody-safe invented concepts instead.';

    const system = `You are a trend researcher for a meme clothing brand. Brand context: ${bv}.
Return ONLY a valid JSON array of exactly 6 objects. Each object must have: idea (string), why_it_works (string, max 20 words), target_audience (string, max 8 words), design_direction (string, max 18 words, must name a concrete visual approach: e.g. mascot, wordmark, fake UI, object hero, collage, varsity lockup—vary these across the six). Avoid recommending art that copies third-party IP (no famous game/movie/anime characters, sports marks, or brand mascots). No markdown, no preamble, just the raw JSON array.`;

    const raw = await minimax.chat(effectiveMinimaxKey(req), [{ role: 'user', content: userContent }], system);
    const arr = parseJSONArray(raw);
    if (!Array.isArray(arr) || arr.length === 0) throw new Error('Invalid trends format');

    const completedAt = new Date().toISOString();
    const usedWebSearch = tavilyBlock.status === 'used' && Boolean(webContext) && !webContext.startsWith('(');

    res.json({
      trends: arr,
      usedWebSearch,
      trendHunt: {
        startedAt,
        completedAt,
        textTool: {
          provider: 'MiniMax',
          endpoint: 'POST /v1/text/chatcompletion_v2',
          model: config.minimaxTextModel,
          host: (() => {
            try {
              return new URL(config.minimaxChatUrl).host;
            } catch {
              return null;
            }
          })(),
        },
        tavily: tavilyBlock,
        freshnessNote:
          'Trend cards are synthesized at completedAt from the tools above. Tavily results reflect the search index at fetchedAt; per-source published dates are shown when the API returns them. MiniMax has no live web access unless Tavily context was injected.',
      },
    });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get('/products', (req, res) => {
  res.json({ products: store.getProducts() });
});

router.post('/products', express.json({ limit: '2mb' }), (req, res) => {
  const { product } = req.body || {};
  if (!product || typeof product !== 'object') return res.status(400).json({ error: 'product object required' });
  const id = product.id || crypto.randomUUID();
  const list = store.getProducts();
  const idx = list.findIndex((p) => p.id === id);
  const entry = { ...product, id, updatedAt: new Date().toISOString() };
  if (idx >= 0) list[idx] = entry;
  else list.unshift(entry);
  store.saveProducts(list);
  res.json({ ok: true, product: entry });
});

router.delete('/products/:id', (req, res) => {
  const list = store.getProducts().filter((p) => p.id !== req.params.id);
  store.saveProducts(list);
  res.json({ ok: true });
});

/**
 * Full publish: optional Shopify draft (hosted image) → Printful sync (https URL or upload from data URL) → TikTok → Buffer.
 */
router.post('/publish', express.json({ limit: '8mb' }), async (req, res) => {
  try {
    const body = req.body || {};
    const {
      idea,
      product_name,
      seo_description,
      hook1,
      hook2,
      hook3,
      design_url,
      design_prompt,
    } = body;

    if (!product_name) return res.status(400).json({ error: 'product_name required' });

    const out = {
      shopify: null,
      printful: null,
      tiktok: null,
      buffer: null,
      errors: [],
    };

    let imageBase64;
    let imageUrlForPrintful;
    if (design_url) {
      if (design_url.startsWith('data:image')) {
        imageBase64 = design_url;
      } else if (/^https?:\/\//i.test(design_url)) {
        imageUrlForPrintful = design_url;
      }
    }

    if (config.shopifyStore && config.shopifyToken) {
      try {
        const sp = await shopify.createDraftProduct({
          shop: config.shopifyStore,
          accessToken: config.shopifyToken,
          title: product_name,
          bodyHtml: seo_description || '',
          imageBase64: imageBase64 || undefined,
          imageUrl: !imageBase64 ? imageUrlForPrintful : undefined,
        });
        out.shopify = sp;
        imageUrlForPrintful = sp.imageUrl || imageUrlForPrintful;
      } catch (e) {
        out.errors.push({ step: 'shopify', message: e.message });
      }
    }

    if (config.printfulKey && config.printfulVariantId) {
      try {
        const pfUrl = imageUrlForPrintful && /^https?:\/\//i.test(imageUrlForPrintful) ? imageUrlForPrintful : null;
        let printfulFileId;
        if (!pfUrl && imageBase64) {
          const { mime, buffer: imgBuf } = printful.dataUrlToBuffer(imageBase64);
          const ext =
            /jpe?g/i.test(mime) ? 'jpg' : /webp/i.test(mime) ? 'webp' : /gif/i.test(mime) ? 'gif' : 'png';
          const { fileId } = await printful.uploadFile({
            apiKey: config.printfulKey,
            storeId: config.printfulStoreId,
            buffer: imgBuf,
            filename: `design.${ext}`,
            mimeType: mime,
          });
          printfulFileId = fileId;
        }
        if (pfUrl) {
          out.printful = await printful.createSyncProduct({
            apiKey: config.printfulKey,
            storeId: config.printfulStoreId,
            variantId: config.printfulVariantId,
            name: product_name,
            imageUrl: pfUrl,
          });
        } else if (printfulFileId != null) {
          out.printful = await printful.createSyncProduct({
            apiKey: config.printfulKey,
            storeId: config.printfulStoreId,
            variantId: config.printfulVariantId,
            name: product_name,
            fileId: printfulFileId,
          });
        } else {
          out.errors.push({
            step: 'printful',
            message:
              'Skipped: need a design image (MiniMax data URL) or a public https image URL (optional Shopify draft).',
          });
        }
      } catch (e) {
        out.errors.push({ step: 'printful', message: e.message });
      }
    }

    let tikData;
    try {
      const sys =
        'You are a TikTok content strategist for a meme clothing brand. Do not include trademarked franchise names, @official brand accounts, or claims of affiliation. Return ONLY JSON: {caption (string, max 150 chars including emoji), hashtags (string, 10 hashtags space-separated)}. Raw JSON only.';
      const raw = await minimax.chat(
        effectiveMinimaxKey(req),
        [
          {
            role: 'user',
            content: `Write a TikTok caption for this product: ${product_name}. Best hook: ${hook1 || ''}. Brand: ${brandVoice()}`,
          },
        ],
        sys
      );
      tikData = parseJSONFromModel(raw);
      out.tiktok = tikData;
    } catch (e) {
      out.errors.push({ step: 'tiktok_caption', message: e.message });
    }

    if (tikData && config.bufferToken && config.bufferProfile) {
      try {
        out.buffer = await buffer.createDraft({
          accessToken: config.bufferToken,
          profileId: config.bufferProfile,
          text: `${tikData.caption}\n${tikData.hashtags || ''}`,
        });
      } catch (e) {
        out.errors.push({ step: 'buffer', message: e.message });
      }
    }

    const product = {
      id: crypto.randomUUID(),
      idea: idea || '',
      product_name,
      seo_description: seo_description || '',
      hook1,
      hook2,
      hook3,
      design_prompt,
      design_url,
      status: 'live',
      shopify_id: out.shopify?.id,
      shopify_url: out.shopify?.adminUrl,
      shopify_image_url: out.shopify?.imageUrl,
      printful_sync_id: out.printful?.syncProductId,
      printful_url: out.printful?.dashboardUrl,
      tiktok_caption: tikData?.caption,
      tiktok_hashtags: tikData?.hashtags,
      pipeline_errors: out.errors,
      createdAt: new Date().toISOString(),
    };

    const list = store.getProducts();
    list.unshift(product);
    store.saveProducts(list);

    res.json({ ok: true, product, details: out });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

module.exports = router;
