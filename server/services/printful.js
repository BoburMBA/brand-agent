/**
 * Printful: upload artwork to the file library, then create a sync product.
 * Works without Shopify when artwork is uploaded as multipart (MiniMax returns data URLs).
 * Manual/API store type required for POST /store/products on some accounts — errors surface clearly.
 */

const PRINTFUL_FILES = 'https://api.printful.com/files';
const PRINTFUL_PRODUCTS = 'https://api.printful.com/store/products';

function authHeaders(apiKey, storeId) {
  const h = { Authorization: `Bearer ${apiKey}` };
  if (storeId) h['X-PF-Store-Id'] = String(storeId);
  return h;
}

function dataUrlToBuffer(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/i.exec(String(dataUrl).trim());
  if (!m) throw new Error('Invalid data:image base64 URL');
  return { mime: m[1].trim(), buffer: Buffer.from(m[2], 'base64') };
}

/**
 * POST /files multipart — returns Printful file id for use in sync variants.
 */
async function uploadFile({ apiKey, storeId, buffer, filename = 'design.png', mimeType = 'image/png' }) {
  if (!apiKey) throw new Error('Printful is not configured (PRINTFUL_API_KEY)');
  if (!buffer?.length) throw new Error('Empty image buffer for Printful upload');

  const blob = new Blob([buffer], { type: mimeType || 'image/png' });
  const form = new FormData();
  form.append('file', blob, filename);

  const res = await fetch(PRINTFUL_FILES, {
    method: 'POST',
    headers: authHeaders(apiKey, storeId),
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.code !== 200) {
    const err = data.error?.message || data.result || data.message || JSON.stringify(data);
    throw new Error(typeof err === 'string' ? err : JSON.stringify(err));
  }
  const id = data.result?.id;
  if (id == null) throw new Error('Printful file upload returned no file id');
  return { fileId: id, raw: data.result };
}

/**
 * Create sync product using either a public https URL or a file library id (after upload).
 */
async function createSyncProduct({ apiKey, storeId, variantId, name, imageUrl, fileId }) {
  if (!apiKey) throw new Error('Printful is not configured (PRINTFUL_API_KEY)');
  if (!variantId) throw new Error('PRINTFUL_VARIANT_ID is required for Printful sync');

  let files;
  if (fileId != null && fileId !== '') {
    files = [{ type: 'default', id: Number(fileId) }];
  } else if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    files = [{ url: imageUrl }];
  } else {
    throw new Error('Printful needs a public https image URL or a file upload (no Shopify required)');
  }

  const res = await fetch(PRINTFUL_PRODUCTS, {
    method: 'POST',
    headers: { ...authHeaders(apiKey, storeId), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sync_product: { name },
      sync_variants: [
        {
          variant_id: Number(variantId),
          files,
        },
      ],
    }),
  });
  const data = await res.json();
  if (!res.ok || data.code !== 200) {
    const err = data.error?.message || data.result || data.message || JSON.stringify(data);
    throw new Error(typeof err === 'string' ? err : JSON.stringify(err));
  }
  const id = data.result?.id;
  return {
    syncProductId: id,
    dashboardUrl: id ? `https://www.printful.com/dashboard/sync?id=${id}` : null,
    raw: data.result,
  };
}

module.exports = { uploadFile, createSyncProduct, dataUrlToBuffer };
