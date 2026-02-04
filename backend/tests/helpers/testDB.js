const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongoServer;

const connectTestDB = async () => {
    try {
        mongoServer = await MongoMemoryServer.create();
        const uri = mongoServer.getUri();

        await mongoose.connect(uri, {
            useNewUrlParser: true,
            useUnifiedTopology: true,
        });
    } catch (error) {
        console.error('Error connecting to test DB:', error);
        // Fallback for environments where MongoMemoryServer might fail
        if (!mongoose.connection.readyState) {
            // Mock connection if needed or just fail gracefully
        }
    }
};

const cleanupTestDB = async () => {
    try {
        if (mongoose.connection.readyState) {
            await mongoose.connection.dropDatabase();
            await mongoose.connection.close();
        }
        if (mongoServer) {
            await mongoServer.stop();
        }
    } catch (error) {
        console.error('Error cleaning up test DB:', error);
    }
};

module.exports = {
    connectTestDB,
    cleanupTestDB
};
