import mongoose from 'mongoose';

// Models import mongoose from here so these settings apply before any model exists.
// startMongo creates collections and indexes itself, before the API reports ready.
mongoose.set('autoIndex', false);
mongoose.set('autoCreate', false);
// Fail at once while disconnected instead of holding requests open.
mongoose.set('bufferCommands', false);
// Reject a query on an unknown field rather than ignoring the filter.
mongoose.set('strictQuery', 'throw');

export default mongoose;

export function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof mongoose.mongo.MongoServerError && error.code === 11000;
}

export function isDatabaseUnavailable(error: unknown): boolean {
  return (
    error instanceof mongoose.mongo.MongoNetworkError ||
    error instanceof mongoose.mongo.MongoServerSelectionError ||
    (error instanceof mongoose.Error &&
      mongoose.connection.readyState !== mongoose.ConnectionStates.connected)
  );
}
