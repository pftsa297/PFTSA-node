const express = require('express');
const {
  connectDB,
  connectDB_cms,
  connectDB_web
} = require('./config/db.config');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const swaggerUiDist = require('swagger-ui-dist');
const openapi = require('./openapi');
const path = require('node:path');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API documentation
app.get('/api-docs.json', (req, res) => res.json(openapi));
app.get(/^\/api-docs$/, (req, res) => res.redirect(308, '/api-docs/'));

// Vercel does not serve express.static() assets from a Node.js Function, so
// expose the small, known Swagger UI asset set through explicit file routes.
const swaggerUiPath = swaggerUiDist.getAbsoluteFSPath();
const swaggerAssets = {
  'favicon-16x16.png': 'favicon-16x16.png',
  'favicon-32x32.png': 'favicon-32x32.png',
  'swagger-ui.css': 'swagger-ui.css',
  'swagger-ui-bundle.js': 'swagger-ui-bundle.js',
  'swagger-ui-standalone-preset.js': 'swagger-ui-standalone-preset.js'
};

app.use('/api-docs', swaggerUi.serve[0]);
app.get('/api-docs/:asset', (req, res, next) => {
  const asset = swaggerAssets[req.params.asset];
  if (!asset) return next();
  return res.sendFile(path.join(swaggerUiPath, asset));
});
app.get(
  ['/api-docs/', '/api-docs/index.html'],
  swaggerUi.setup(openapi, { explorer: true })
);

// Connect to database
void Promise.allSettled([connectDB(), connectDB_cms(), connectDB_web()]);

// Routes
app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/mortgage', require('./routes/mortgage.routes'));
app.use('/api/users', require('./routes/user.routes'));
app.use('/api/pension', require('./routes/pension.routes'));
app.use('/api/app', require('./routes/app.routes'));

// Error handling
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ success: false, message: 'Something broke!' });
});

app.timeout = 60000;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
}

module.exports = app;
