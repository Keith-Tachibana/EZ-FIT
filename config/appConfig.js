const dotenv = require('dotenv');
dotenv.config();
const port = process.env.PORT || 3003;
const mongodbUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/ezfit';
// .env values are strings; bcrypt needs a number here, or it treats "12"
// as a (malformed) salt and throws "Invalid salt".
const saltRounds = parseInt(process.env.SALT_ROUNDS, 10) || 12;
const secretKey = process.env.SECRET_KEY || 'TEST_KEY';
// Google OAuth client for the Google Health API (replaces the Fitbit client).
const googleClientId =
    process.env.GOOGLE_CLIENT_ID || 'ENTER_GOOGLE_CLIENT_ID_HERE';
const googleClientSecret =
    process.env.GOOGLE_CLIENT_SECRET || 'ENTER_GOOGLE_CLIENT_SECRET_HERE';
// Must exactly match an "Authorized redirect URI" on the OAuth client.
const googleRedirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    'https://ezfit.keith-tachibana.com/user/connecttracker';
const googleHealthApiBase =
    process.env.GOOGLE_HEALTH_API_BASE || 'https://health.googleapis.com/v4';
const modelUrl =
    process.env.MODEL_URL || 'https://ezfit.keith-tachibana.com/model';
// Public address used in email links, e.g. https://ezfit.keith-tachibana.com.
// Optional: when empty, it's worked out from the request.
const appUrl = (process.env.APP_URL || '').replace(/\/+$/, '');
const mailDomain = process.env.MAIL_DOMAIN || 'ezfit.keith-tachibana.com';
const mailgunApiKey = process.env.MAILGUN_API_KEY || 'ENTER_MAILGUN_KEY_HERE';

module.exports = {
    port,
    mongodbUri,
    saltRounds,
    secretKey,
    googleClientId,
    googleClientSecret,
    googleRedirectUri,
    googleHealthApiBase,
    modelUrl,
    appUrl,
    mailDomain,
    mailgunApiKey,
};
