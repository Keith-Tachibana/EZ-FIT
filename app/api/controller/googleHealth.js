/*
 * Google Health API client (replaces the Fitbit Web API, which was turned off
 * on November 2, 2026).
 *
 * Docs:   https://developers.google.com/health
 * REST:   https://developers.google.com/health/reference/rest
 *
 * Everything that talks to Google lives here: OAuth (authorize URL, code
 * exchange, refresh, revoke), token bookkeeping on the user document, and thin
 * helpers for the data endpoints EZ-FIT uses (dailyRollUp, list, profile,
 * settings, identity).
 */
const axios = require('axios');
const qs = require('querystring');
const userModel = require('../models/users');
const appConfig = require('../../../config/appConfig');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API_BASE = appConfig.googleHealthApiBase; // https://health.googleapis.com/v4

const SCOPE_PREFIX = 'https://www.googleapis.com/auth/googlehealth.';
const SCOPES = [
    'activity_and_fitness.readonly', // steps, distance, floors, calories, active minutes, HR zones
    'health_metrics_and_measurements.readonly', // weight, body fat, height, resting HR
    'profile.readonly', // age
    'settings.readonly', // time zone (so "today" matches the user's day)
].map(s => SCOPE_PREFIX + s);

// dailyRollUp accepts at most 14 days for these types, 90 for everything else.
const FOURTEEN_DAY_TYPES = [
    'heart-rate',
    'total-calories',
    'active-minutes',
    'calories-in-heart-rate-zone',
];

const GRAMS_PER_POUND = 453.59237;
const MM_PER_MILE = 1609344;

/* ------------------------------------------------------------------ OAuth */

function getAuthUrl() {
    const params = {
        client_id: appConfig.googleClientId,
        redirect_uri: appConfig.googleRedirectUri,
        response_type: 'code',
        scope: SCOPES.join(' '),
        access_type: 'offline', // needed to receive a refresh token
        prompt: 'consent', // always return a refresh token on (re)connect
        include_granted_scopes: 'true',
    };
    return `${AUTH_URL}?${qs.stringify(params)}`;
}

async function postToken(body) {
    const resp = await axios.post(
        TOKEN_URL,
        qs.stringify({
            client_id: appConfig.googleClientId,
            client_secret: appConfig.googleClientSecret,
            ...body,
        }),
        { headers: { 'content-type': 'application/x-www-form-urlencoded' } }
    );
    return resp.data;
}

function exchangeCode(code) {
    return postToken({
        grant_type: 'authorization_code',
        code,
        redirect_uri: appConfig.googleRedirectUri,
    });
}

function refreshAccessToken(refreshToken) {
    return postToken({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
    });
}

async function revokeToken(token) {
    await axios.post(REVOKE_URL, qs.stringify({ token }), {
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
}

/* ------------------------------------------------- token storage on user */

const EMPTY_TOKEN = {
    access_token: '',
    expires_in: 0,
    refresh_token: '',
    scope: '',
    token_type: '',
    user_id: '',
};

function hasGoogleHealthScope(scope) {
    return typeof scope === 'string' && scope.includes(SCOPE_PREFIX);
}

// A token is usable only if it came from Google (old Fitbit tokens are dead).
function isTokenUsable(authToken) {
    return Boolean(
        authToken &&
            authToken.access_token &&
            authToken.refresh_token &&
            authToken.user_id &&
            hasGoogleHealthScope(authToken.scope)
    );
}

async function saveToken(userId, tokenData, previous = {}) {
    const authToken = {
        access_token: tokenData.access_token,
        expires_in: Date.now() + Number(tokenData.expires_in || 0) * 1000,
        // Google usually omits refresh_token on refresh: keep the old one.
        refresh_token: tokenData.refresh_token || previous.refresh_token || '',
        scope: tokenData.scope || previous.scope || '',
        token_type: tokenData.token_type || previous.token_type || 'Bearer',
        user_id: tokenData.user_id || previous.user_id || '',
    };
    await userModel.updateOne({ _id: userId }, { $set: { authToken } });
    return authToken;
}

async function clearToken(userId) {
    await userModel.updateOne(
        { _id: userId },
        { $set: { authToken: EMPTY_TOKEN } }
    );
}

/*
 * Returns a valid access token for the user, refreshing it when it is within a
 * minute of expiring. Returns null when the user has to (re)connect.
 */
async function getAccessToken(userInfo) {
    const authToken = userInfo && userInfo.authToken;
    if (!isTokenUsable(authToken)) return null;
    if (Date.now() < Number(authToken.expires_in) - 60 * 1000) {
        return authToken.access_token;
    }
    try {
        const refreshed = await refreshAccessToken(authToken.refresh_token);
        const saved = await saveToken(userInfo._id, refreshed, authToken);
        return saved.access_token;
    } catch (err) {
        const status = err.response && err.response.status;
        logAxiosError('Token refresh failed', err);
        if (status === 400 || status === 401) {
            // invalid_grant: revoked, expired (6 months unused / Testing mode) …
            await clearToken(userInfo._id);
            return null;
        }
        throw err;
    }
}

/* ------------------------------------------------------------- REST calls */

function authHeaders(accessToken) {
    return { Authorization: `Bearer ${accessToken}` };
}

async function apiGet(accessToken, path, params) {
    const resp = await axios.get(`${API_BASE}/${path}`, {
        headers: authHeaders(accessToken),
        params,
    });
    return resp.data;
}

async function apiPost(accessToken, path, body) {
    const resp = await axios.post(`${API_BASE}/${path}`, body, {
        headers: authHeaders(accessToken),
    });
    return resp.data;
}

const getIdentity = token => apiGet(token, 'users/me/identity');
const getProfile = token => apiGet(token, 'users/me/profile');
const getSettings = token => apiGet(token, 'users/me/settings');

// Newest first (the API sorts by start time, descending).
async function listDataPoints(token, dataType, { pageSize, filter } = {}) {
    const params = {};
    if (pageSize) params.pageSize = pageSize;
    if (filter) params.filter = filter;
    const data = await apiGet(
        token,
        `users/me/dataTypes/${dataType}/dataPoints`,
        params
    );
    return data.dataPoints || [];
}

async function getLatestDataPoint(token, dataType, filter) {
    const points = await listDataPoints(token, dataType, {
        pageSize: 1,
        filter,
    });
    return points[0] || null;
}

/*
 * Daily totals/averages for [startDate, endDate) — dates are 'YYYY-MM-DD' in
 * the user's own calendar. Splits the range into chunks the API accepts and
 * follows nextPageToken. Returns { 'YYYY-MM-DD': rollupDataPoint }.
 */
async function dailyRollUp(token, dataType, startDate, endDate) {
    const maxDays = FOURTEEN_DAY_TYPES.includes(dataType) ? 14 : 90;
    const byDate = {};
    let chunkStart = startDate;
    while (chunkStart < endDate) {
        const chunkEnd = minDate(addDays(chunkStart, maxDays), endDate);
        let pageToken;
        do {
            const body = {
                range: {
                    start: civilDateTime(chunkStart),
                    end: civilDateTime(chunkEnd),
                },
                windowSizeDays: 1,
                pageSize: maxDays,
            };
            if (pageToken) body.pageToken = pageToken;
            const data = await apiPost(
                token,
                `users/me/dataTypes/${dataType}/dataPoints:dailyRollUp`,
                body
            );
            (data.rollupDataPoints || []).forEach(point => {
                byDate[civilToDateString(point.civilStartTime)] = point;
            });
            pageToken = data.nextPageToken;
        } while (pageToken);
        chunkStart = chunkEnd;
    }
    return byDate;
}

/* ------------------------------------------------------- date/time helpers */

const pad = n => String(n).padStart(2, '0');

// 'YYYY-MM-DD' for "now" in an IANA time zone (falls back to the server's).
function todayInTimeZone(timeZone) {
    const now = new Date();
    try {
        if (timeZone) {
            // en-CA formats as YYYY-MM-DD
            return new Intl.DateTimeFormat('en-CA', {
                timeZone,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            }).format(now);
        }
    } catch (e) {
        // unknown zone name: fall through
    }
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
        now.getDate()
    )}`;
}

function addDays(dateString, days) {
    const d = new Date(`${dateString}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

const minDate = (a, b) => (a < b ? a : b);

function dateRange(startDate, endDate) {
    const dates = [];
    for (let d = startDate; d < endDate; d = addDays(d, 1)) dates.push(d);
    return dates;
}

function civilDateTime(dateString) {
    const [year, month, day] = dateString.split('-').map(Number);
    return { date: { year, month, day } };
}

// Accepts a CivilDateTime ({date:{…}}) or a Date ({year, month, day}).
function civilToDateString(civil) {
    if (!civil) return null;
    const d = civil.date || civil;
    return `${d.year}-${pad(d.month)}-${pad(d.day)}`;
}

// Cache each user's time zone for an hour so every request doesn't refetch it.
const timeZoneCache = new Map();
async function getUserToday(token, userId) {
    const key = String(userId);
    const cached = timeZoneCache.get(key);
    let timeZone = cached && cached.expires > Date.now() ? cached.tz : null;
    if (!timeZone) {
        try {
            const settings = await getSettings(token);
            timeZone = settings.timeZone || null;
            timeZoneCache.set(key, {
                tz: timeZone,
                expires: Date.now() + 60 * 60 * 1000,
            });
        } catch (err) {
            logAxiosError('Could not read user settings', err);
        }
    }
    return todayInTimeZone(timeZone);
}

/* ------------------------------------------------------------ conversions */

const toNumber = value =>
    value === undefined || value === null || value === '' ? 0 : Number(value);
const gramsToPounds = g => Math.round((toNumber(g) / GRAMS_PER_POUND) * 10) / 10;
const mmToMiles = mm => Math.round((toNumber(mm) / MM_PER_MILE) * 100) / 100;
const durationToMinutes = d => Math.round(parseFloat(d || '0s') / 60);

function logAxiosError(label, err) {
    if (err && err.response) {
        console.log(label, err.response.status, JSON.stringify(err.response.data));
    } else {
        console.log(label, err && err.message);
    }
}

module.exports = {
    SCOPES,
    getAuthUrl,
    exchangeCode,
    refreshAccessToken,
    revokeToken,
    isTokenUsable,
    saveToken,
    clearToken,
    getAccessToken,
    getIdentity,
    getProfile,
    getSettings,
    listDataPoints,
    getLatestDataPoint,
    dailyRollUp,
    getUserToday,
    todayInTimeZone,
    addDays,
    dateRange,
    civilToDateString,
    toNumber,
    gramsToPounds,
    mmToMiles,
    durationToMinutes,
    logAxiosError,
    GRAMS_PER_POUND,
};
