import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { parseEnv } from './config/env.js';

const start = async () => {
  const env = parseEnv(process.env);
  await connectDatabase(env.MONGODB_URI);
  console.log('Database connected.');
  createApp({ clientOrigin: env.CLIENT_ORIGIN, jwtSecret: env.JWT_SECRET }).listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}/api/v1`);
  });
};

start().catch((error: Error) => {
  // Driver messages can echo the connection string, so strip credentials.
  console.error(`Startup failed: ${error.message.replace(/\/\/[^@\s/]+@/g, '//***@')}`);
  process.exit(1);
});
