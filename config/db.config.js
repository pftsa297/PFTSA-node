const { Sequelize } = require('@sequelize/core');
const { MsSqlDialect } = require('@sequelize/mssql');
require('dotenv').config();

const baseConfig = {
  dialect: MsSqlDialect,
  database: process.env.DB_DATABASE,
  server: process.env.DB_SERVER,
  port: 1433,
  authentication: {
    type: 'default',
    options: {
      userName: process.env.DB_USER,
      password: process.env.DB_PASSWORD
    }
  },
  encrypt: true,
  trustServerCertificate: true,
  connectTimeout: 60000,
  requestTimeout: 60000,
  cancelTimeout: 60000,
  maxRetriesOnTransientErrors: 3,
  connectionRetryInterval: 1000,
  enableArithAbort: true,
  isolationLevel: 'READ COMMITTED',
  pool: {
    max: 2,
    min: 0,
    acquire: 60000,
    idle: 10000,
    evict: 30000,
    validateConnection: true
  },
  retry: {
    max: 3,
    backoffBase: 500,
    backoffExponent: 1.2,
    timeout: 60000
  },
  logging: false
};

const sequelize = new Sequelize({
  ...baseConfig,
  database: process.env.DB_DATABASE
});

const sequelize_cms = new Sequelize({
  ...baseConfig,
  database: process.env.DB_DATABASE_CMS
});

const sequelize_web = new Sequelize({
  ...baseConfig,
  database: process.env.DB_DATABASE_WEB
});

const connectDB = async () => {
  let retries = 0;
  const maxRetries = 3;

  while (retries < maxRetries) {
    try {
      await sequelize.authenticate();
      console.log('Database connection established successfully.');
      return;
    } catch (error) {
      retries++;
      console.error(
        `Connection attempt ${retries}/${maxRetries} failed:`,
        error.message
      );

      if (retries === maxRetries) {
        console.error('Max retries reached, failing...');
        throw error;
      }

      const delay = Math.min(500 * Math.pow(1.2, retries), 5000);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
};

async function connectDB_cms() {
  try {
    await sequelize_cms.authenticate();
    console.log('CMS connection established successfully.');
    return sequelize_cms;
  } catch (error) {
    console.error('Unable to connect to CMS database:', error);
    throw error;
  }
}

async function connectDB_web() {
  try {
    await sequelize_web.authenticate();
    console.log('Web connection established successfully.');
    return sequelize_web;
  } catch (error) {
    console.error('Unable to connect to Web database:', error);
    throw error;
  }
}

module.exports = {
  sequelize,
  connectDB,
  connectDB_cms,
  sequelize_cms,
  connectDB_web,
  sequelize_web
};
