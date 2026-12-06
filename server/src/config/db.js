const mongoose = require('mongoose');
const env = require('./env');

mongoose.set('strictQuery', true);

async function connectDB(uri = env.MONGODB_URI) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, dbName: process.env.MONGODB_DB || undefined });
  if (!env.isTest) console.log(`[db] connected to MongoDB (${mongoose.connection.name})`);
  return mongoose.connection;
}

module.exports = { connectDB, mongoose };
