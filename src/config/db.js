import { MongoClient } from "mongodb";

let dbInstance = null;
let clientInstance = null;

export const connectDB = async () => {
  if (dbInstance) return { db: dbInstance, client: clientInstance };

  clientInstance = new MongoClient(process.env.MONGODB_URI, {
    family: 4,
    serverSelectionTimeoutMS: 10000,
  });
  await clientInstance.connect();
  dbInstance = clientInstance.db("pizzahub");

  console.log("Connected to MongoDB (pizzahub)");
  return { db: dbInstance, client: clientInstance };
};

export const getDB = () => {
  if (!dbInstance) {
    throw new Error("Database not initialized. Call connectDB() first.");
  }
  return dbInstance;
};