/**
 * Create a draft Shopify product. Prefer base64 attachment so MiniMax data URLs work.
 */
async function createDraftProduct({ shop, accessToken, title, bodyHtml, imageBase64, imageUrl, filename = 'design.png' }) {
  if (!shop || !accessToken) throw new Error('Shopify is not configured (SHOPIFY_STORE / SHOPIFY_ACCESS_TOKEN)');
  const url = `https://${shop.replace(/^https?:\/\//, '')}/admin/api/2024-01/products.json`;
  const images = [];
  if (imageBase64) {
    const b64 = imageBase64.replace(/^data:image\/\w+;base64,/, '');
    images.push({ attachment: b64, filename });
  } else if (imageUrl) {
    images.push({ src: imageUrl });
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'X-Shopify-Access-Token': accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      product: {
        title,
        body_html: bodyHtml || '',
        status: 'draft',
        ...(images.length ? { images } : {}),
      },
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    const msg = typeof data.errors === 'string' ? data.errors : JSON.stringify(data.errors || data);
    throw new Error(msg || 'Shopify API error');
  }
  const product = data.product;
  const firstImage = product.images?.[0];
  const publicUrl = firstImage?.src || null;
  return {
    id: product.id,
    adminUrl: `https://${shop.replace(/^https?:\/\//, '')}/admin/products/${product.id}`,
    imageUrl: publicUrl,
  };
}

module.exports = { createDraftProduct };
