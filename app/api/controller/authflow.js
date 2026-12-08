/*
 * Connect / disconnect a user's Fitbit data through Google OAuth 2.0 and the
 * Google Health API. (The legacy Fitbit OAuth endpoints were turned off on
 * November 2, 2026, so old Fitbit tokens are treated as "not connected".)
 */
const userModel = require('../models/users');
const googleHealth = require('./googleHealth');

// GET /api/getAuthUrl — the Google consent URL the "Connect" button opens.
function getAuthUrl(req, res) {
    res.json({
        status: 'success',
        message: 'Authorization URL',
        data: { url: googleHealth.getAuthUrl() },
    });
}

// POST /api/obtainToken { code } — exchange the code from the popup redirect.
async function obtainToken(req, res, next) {
    try {
        if (!req.body.code) {
            return res.json({ status: 'fail', message: 'Missing code' });
        }
        const userInfo = await userModel.findById(req.body.userId);
        if (!userInfo) {
            return res.json({ status: 'fail', message: 'User not found' });
        }
        let tokenData;
        try {
            tokenData = await googleHealth.exchangeCode(req.body.code);
        } catch (err) {
            googleHealth.logAxiosError("Couldn't retrieve token from Google", err);
            return res.json({
                status: 'fail',
                message: "Couldn't retrieve token from Google",
            });
        }

        const granted = (tokenData.scope || '').split(' ');
        const missingScopes = googleHealth.SCOPES.filter(
            s => !granted.includes(s)
        );
        if (missingScopes.length === googleHealth.SCOPES.length) {
            return res.json({
                status: 'fail',
                message: 'No Google Health permissions were granted',
            });
        }

        // The token response has no user ID; ask the API who this is.
        const identity = await googleHealth.getIdentity(tokenData.access_token);
        await googleHealth.saveToken(userInfo._id, {
            ...tokenData,
            user_id: identity.healthUserId,
        });

        res.json({
            status: 'success',
            message: missingScopes.length
                ? 'Token stored, but some permissions were not granted'
                : 'Token stored successfully',
            data: { missingScopes },
        });
    } catch (err) {
        googleHealth.logAxiosError('obtainToken failed', err);
        next(err);
    }
}

// POST /api/revokeToken — disconnect.
async function revokeToken(req, res, next) {
    try {
        const userInfo = await userModel.findById(req.body.userId);
        if (!userInfo) {
            return res.json({ status: 'fail', message: 'User not found' });
        }
        const token =
            userInfo.authToken &&
            (userInfo.authToken.refresh_token || userInfo.authToken.access_token);
        if (token && googleHealth.isTokenUsable(userInfo.authToken)) {
            try {
                await googleHealth.revokeToken(token);
            } catch (err) {
                // 400 = already revoked/expired; anything else is worth logging,
                // but the user still wants to be disconnected locally.
                googleHealth.logAxiosError('Revoke failed', err);
            }
        }
        await googleHealth.clearToken(userInfo._id);
        res.json({ status: 'success', message: 'Revoked token successfully' });
    } catch (err) {
        next(err);
    }
}

// GET /api/checkOAuthTokenStatus — refreshes the token if it has expired.
async function checkOAuthTokenStatus(req, res, next) {
    try {
        const userInfo = await userModel.findById(req.body.userId);
        if (!userInfo) throw new Error('User not found');
        if (!googleHealth.isTokenUsable(userInfo.authToken)) {
            return res.json({ status: 'fail', message: 'Invalid token' });
        }
        const accessToken = await googleHealth.getAccessToken(userInfo);
        if (!accessToken) {
            return res.json({
                status: 'fail',
                message: "Token couldn't be refreshed",
            });
        }
        res.json({ status: 'success', message: 'Valid token present' });
    } catch (err) {
        console.log(err.message);
        next(err);
    }
}

module.exports = {
    getAuthUrl,
    obtainToken,
    revokeToken,
    checkOAuthTokenStatus,
};
