require('dotenv').config();

module.exports = {
  port: parseInt(process.env.PORT || '3000', 10),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  minimaxKey: process.env.MINIMAX_API_KEY || '',
  /** Text chat model (Plus plan: MiniMax-M2.7; override if your key expects MiniMax-M2). */
  minimaxTextModel: process.env.MINIMAX_TEXT_MODEL || 'MiniMax-M2.7',
  minimaxImageModel: process.env.MINIMAX_IMAGE_MODEL || 'image-01',
  minimaxImageAspectRatio: process.env.MINIMAX_IMAGE_ASPECT_RATIO || '1:1',
  minimaxChatUrl: process.env.MINIMAX_CHAT_URL || 'https://api.minimaxi.chat/v1/text/chatcompletion_v2',
  /** Image API: official host is api.minimax.io; minimaxi.chat often returns 400 for /image_generation. */
  minimaxImageUrl: process.env.MINIMAX_IMAGE_API_URL || 'https://api.minimax.io/v1/image_generation',
  minimaxTtsUrl: process.env.MINIMAX_TTS_URL || 'https://api.minimaxi.chat/v1/t2a_v2',
  minimaxTtsModel: process.env.MINIMAX_TTS_MODEL || 'speech-2.8-hd',
  minimaxTtsVoiceId: process.env.MINIMAX_TTS_VOICE_ID || 'English_expressive_narrator',
  /** When true (default), browser may send MiniMax key via X-MiniMax-Key header. Set ALLOW_CLIENT_MINIMAX_KEY=false to disable. */
  allowClientMinimaxKey: process.env.ALLOW_CLIENT_MINIMAX_KEY !== 'false',
  brandVoice: process.env.BRAND_VOICE || '',
  shopifyStore: process.env.SHOPIFY_STORE || '',
  shopifyToken: process.env.SHOPIFY_ACCESS_TOKEN || '',
  printfulKey: process.env.PRINTFUL_API_KEY || '',
  printfulVariantId: process.env.PRINTFUL_VARIANT_ID || '',
  printfulStoreId: process.env.PRINTFUL_STORE_ID || '',
  bufferToken: process.env.BUFFER_ACCESS_TOKEN || '',
  bufferProfile: process.env.BUFFER_TIKTOK_PROFILE_ID || '',
  tavilyKey: process.env.TAVILY_API_KEY || '',
  /** When true (default), browser may send Tavily key via X-Tavily-Key (Trend Hunter only). Set ALLOW_CLIENT_TAVILY_KEY=false to disable. */
  allowClientTavilyKey: process.env.ALLOW_CLIENT_TAVILY_KEY !== 'false',
  /** Optional: https://www.remove.bg/api — server-side PNG with transparency */
  removeBgKey: process.env.REMOVEBG_API_KEY || '',
  isProd: process.env.NODE_ENV === 'production',
};
