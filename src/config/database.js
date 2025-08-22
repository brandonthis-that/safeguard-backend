const { Pool } = require('pg');
const mongoose = require('mongoose');
const logger = require('../utils/logger');

// PostgreSQL connection pool
const postgresPool = new Pool({
  host: process.env.POSTGRES_HOST || 'localhost',
  port: process.env.POSTGRES_PORT || 5432,
  database: process.env.POSTGRES_DB || 'safeguard_db',
  user: process.env.POSTGRES_USER || 'safeguard_user',
  password: process.env.POSTGRES_PASSWORD || 'safeguard_password',
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

// MongoDB connection
const connectMongoDB = async () => {
  try {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/safeguard_mongo';
    await mongoose.connect(mongoUri, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    logger.info('MongoDB connected successfully');
  } catch (error) {
    logger.error('MongoDB connection error:', error);
    throw error;
  }
};

// PostgreSQL connection test
const testPostgresConnection = async () => {
  try {
    const client = await postgresPool.connect();
    await client.query('SELECT NOW()');
    client.release();
    logger.info('PostgreSQL connected successfully');
  } catch (error) {
    logger.error('PostgreSQL connection error:', error);
    throw error;
  }
};

// Connect to all databases
const connectDatabase = async () => {
  try {
    await Promise.all([
      testPostgresConnection(),
      connectMongoDB()
    ]);
  } catch (error) {
    logger.error('Database connection failed:', error);
    throw error;
  }
};

// Graceful shutdown
const closeDatabaseConnections = async () => {
  try {
    await postgresPool.end();
    await mongoose.connection.close();
    logger.info('Database connections closed gracefully');
  } catch (error) {
    logger.error('Error closing database connections:', error);
  }
};

// Handle process termination
process.on('SIGINT', closeDatabaseConnections);
process.on('SIGTERM', closeDatabaseConnections);

module.exports = {
  postgresPool,
  mongoose,
  connectDatabase,
  closeDatabaseConnections
};
