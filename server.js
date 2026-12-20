const express = require('express');
const {
  connectDB,
  connectDB_cms,
  connectDB_web
} = require('./config/db.config');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const openapi = require('./openapi');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API documentation
app.get('/api-docs.json', (req, res) => res.json(openapi));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapi, { explorer: true }));

// Connect to database
connectDB();
connectDB_cms();
connectDB_web();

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

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

app.timeout = 60000;
