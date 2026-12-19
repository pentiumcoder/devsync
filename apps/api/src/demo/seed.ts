import { loadConfig } from '../config.js';
import { startMongo } from '../infrastructure/mongo.js';
import { createLogger } from '../logger.js';
import { createDemoData, demoLogin } from './demo-data.js';

// Anyone can read this account's password in the source code.
if (process.env.NODE_ENV === 'production') {
  console.error('Sample data is only for local use, so it cannot be added in production.');
  process.exit(1);
}

const config = loadConfig(process.env);
const mongo = startMongo(config.MONGODB_URI, createLogger('warn'));
await mongo.started;
await createDemoData();
await mongo.close();
console.log(
  `Sample data is ready.\n  Email:    ${demoLogin.email}\n  Password: ${demoLogin.password}`,
);
