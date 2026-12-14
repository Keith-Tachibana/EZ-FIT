//Set up mongoose connection
const appConfig = require('../config/appConfig');
const mongoose = require('mongoose');
const mongoDB = appConfig.mongodbUri;
// Mongoose 6+ always uses the new URL parser and unified topology; the old
// useNewUrlParser / useCreateIndex / useUnifiedTopology flags now throw.
mongoose.connect(mongoDB).catch(err =>
    console.error('MongoDB connection error:', err.message)
);

module.exports = mongoose;
