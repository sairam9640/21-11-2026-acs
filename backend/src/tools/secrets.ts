/**
 * Going back to a version older than password encryption:
 *   docker compose stop backend
 *   docker compose run --rm backend node dist/tools/secrets.js decrypt
 * then start the older version. It would otherwise send encrypted text to routers as their password.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { decryptStoredSecrets, encryptStoredSecrets } from '../services/secretStorage.js';

const direction = process.argv[2];
if (direction !== 'encrypt' && direction !== 'decrypt') {
  console.error('Use: secrets.js encrypt | decrypt');
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is not set.');
  process.exit(1);
}
const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI!);
  const { changed, skipped } = await (direction === 'encrypt' ? encryptStoredSecrets() : decryptStoredSecrets());
  console.log(`${changed} records changed, ${skipped} skipped because they were being changed. Run again if any were skipped.`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
