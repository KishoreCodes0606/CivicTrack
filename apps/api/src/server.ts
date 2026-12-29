import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { parseEnv } from './config/env.js';
import { createGeocoder } from './services/geocoder.js';
import { cloudinaryStorage } from './services/storage.js';

const start = async () => {
  const env = parseEnv(process.env);
  await connectDatabase(env.MONGODB_URI);
  console.log('Database connected.');
  createApp({ clientOrigin: env.CLIENT_ORIGIN, jwtSecret: env.JWT_SECRET, ...(env.GEOCODER_CONTACT && { geocoder: createGeocoder({ contact: env.GEOCODER_CONTACT }) }), ...(env.CLOUDINARY_URL && { storage: cloudinaryStorage(env.CLOUDINARY_URL) }) }).listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}/api/v1`);
  });
};

start().catch((error: Error) => {
  // Driver messages can echo the connection string, so strip credentials.
  console.error(`Startup failed: ${error.message.replace(/\/\/[^@\s/]+@/g, '//***@')}`);
  process.exit(1);
});
