import mongoose from 'mongoose';

export const connectDatabase = async (uri: string): Promise<void> => {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
};

export const databaseState = (): 'connected' | 'disconnected' =>
  mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
