const config = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { startSchedulers, stopSchedulers } = require('./jobs/scheduler');
const logger = require('./utils/logger');

let server;

async function start() {
  await connectDB();

  const app = require('./app');
  server = app.listen(config.port, () => {
    logger.info(`DomainGuard API listening on http://localhost:${config.port}${config.apiBasePath}`);
    logger.info(`Environment: ${config.nodeEnv}`);
    logger.info(`Allowed CORS origins: ${config.corsOrigins.join(', ')}`);
    startSchedulers();
  });

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      logger.error(`Port ${config.port} is already in use`);
    } else {
      logger.error('HTTP server error', { error: error.message });
    }
  });
}

async function shutdown(signal) {
  logger.info(`Received ${signal}; shutting down`);
  stopSchedulers();
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT').catch((error) => {
  logger.error('Shutdown failed', { error: error.message });
  process.exit(1);
}));
process.on('SIGTERM', () => shutdown('SIGTERM').catch((error) => {
  logger.error('Shutdown failed', { error: error.message });
  process.exit(1);
}));
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled promise rejection', { error: reason instanceof Error ? reason.message : String(reason) });
});
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error: error.message, stack: error.stack });
});

start().catch(async (error) => {
  logger.error('Failed to start DomainGuard API', { error: error.message });
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
