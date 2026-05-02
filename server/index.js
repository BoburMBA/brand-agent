const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const apiRoutes = require('./routes/api');

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

const corsOpts = {
  origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim()),
  credentials: true,
  allowedHeaders: ['Content-Type', 'Authorization', 'X-MiniMax-Key', 'X-Tavily-Key'],
};
app.use(cors(corsOpts));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: config.isProd ? 300 : 2000,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// Try index.html in subfolders (e.g. /bg-remover/), then brand-agent.html at site root only when no index.html exists
app.use(
  express.static(path.join(__dirname, '..', 'public'), {
    index: ['index.html', 'brand-agent.html'],
  })
);

app.get('/healthz', (_req, res) => res.status(200).send('ok'));

app.use('/api', apiRoutes);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(config.port, () => {
  console.log(`Brand Helper listening on http://localhost:${config.port}`);
  console.log(`Local background remover: http://localhost:${config.port}/bg-remover/`);
});
