import mongoose from 'mongoose';
import { beforeAll } from 'vitest';

beforeAll(async () => {
  if (mongoose.connection.readyState === 0) {
    try {
      await mongoose.connect(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 800 });
    } catch {
      // Local MongoDB not available in unit test environment
    }
  } else if (mongoose.connection.readyState === 2) {
    // src/index.ts already started connecting; wait so the check below sees the real database.
    await mongoose.connection.asPromise().catch(() => undefined);
  }
  if (mongoose.connection.readyState !== 1) return;

  const dbName = mongoose.connection.name;
  if (!/test/i.test(dbName)) {
    throw new Error(`Refusing to clear database "${dbName}": tests only run against a database with "test" in its name.`);
  }
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({}).catch(() => undefined);
  }
});
