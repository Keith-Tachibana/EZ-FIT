/*
 * Dashboard data, now read from the Google Health API (the Fitbit Web API was
 * turned off on November 2, 2026).
 *
 * The JSON each route returns keeps the shape the old Fitbit endpoints had
 * ('activities-calories', 'activities-heart', 'body-weight', 'body-bmi', …),
 * in pounds and miles, so the React dashboard keeps working unchanged.
 */
const userModel = require('../models/users');
const gh = require('./googleHealth');

const HEART_RATE_ZONES = [
    { type: 'LIGHT', name: 'Light' },
    { type: 'MODERATE', name: 'Moderate' },
    { type: 'VIGOROUS', name: 'Vigorous' },
    { type: 'PEAK', name: 'Peak' },
];

/* ------------------------------------------------------- route plumbing */

// Loads the user, gets a fresh access token, runs `build`, and sends the
// usual { status, message, data } envelope.
function googleHealthRoute(label, build) {
    return async (req, res, next) => {
        try {
            const userInfo = await userModel.findById(req.body.userId);
            if (!userInfo) {
                return res.json({
                    status: 'error',
                    message: 'User not found',
                    data: null,
                });
            }
            const token = await gh.getAccessToken(userInfo);
            if (!token) {
                return res.json({
                    status: 'error',
                    message: "Couldn't refresh token",
                    data: null,
                });
            }
            try {
                const data = await build(token, userInfo);
                res.json({
                    status: 'success',
                    message: `Successfully retrieved ${label}`,
                    data,
                });
            } catch (err) {
                gh.logAxiosError(`Error getting ${label}:`, err);
                res.json({
                    status: 'error',
                    message: `Error getting ${label}`,
                    data: null,
                });
            }
        } catch (err) {
            next(err);
        }
    };
}

// Like Promise.all, but tolerates some failures; throws only if all fail.
async function settleSome(promises) {
    const results = await Promise.allSettled(promises);
    if (results.every(r => r.status === 'rejected')) throw results[0].reason;
    results
        .filter(r => r.status === 'rejected')
        .forEach(r => gh.logAxiosError('Partial data failure:', r.reason));
    return results.map(r => (r.status === 'fulfilled' ? r.value : null));
}

async function lastNDays(token, userInfo, days) {
    const today = await gh.getUserToday(token, userInfo._id);
    const end = gh.addDays(today, 1); // ranges are closed-open
    return { today, start: gh.addDays(end, -days), end };
}

function getGoals(userInfo) {
    const defaults = {
        steps: 10000,
        distance: 5,
        floors: 10,
        activeMinutes: 30,
        caloriesOut: 2500,
        weight: { goalType: '', startWeight: 0, weight: 0 },
    };
    const goals = (userInfo.goals && userInfo.goals.toObject
        ? userInfo.goals.toObject()
        : userInfo.goals) || {};
    return {
        ...defaults,
        ...goals,
        weight: { ...defaults.weight, ...(goals.weight || {}) },
    };
}

/* ------------------------------------------------ single-value lookups */

async function getLatestWeight(token, before) {
    const filter = before
        ? `weight.sample_time.civil_time < "${before}T00:00:00"`
        : undefined;
    const point = await gh.getLatestDataPoint(token, 'weight', filter);
    if (!point || !point.weight) return null;
    return {
        dateTime: gh.civilToDateString(point.weight.sampleTime.civilTime),
        pounds: gh.gramsToPounds(point.weight.weightGrams),
        grams: gh.toNumber(point.weight.weightGrams),
    };
}

async function getLatestHeightMeters(token) {
    const point = await gh.getLatestDataPoint(token, 'height');
    if (!point || !point.height) return null;
    return gh.toNumber(point.height.heightMillimeters) / 1000;
}

async function getLatestBodyFat(token) {
    const point = await gh.getLatestDataPoint(token, 'body-fat');
    if (!point || !point.bodyFat) return null;
    return {
        dateTime: gh.civilToDateString(point.bodyFat.sampleTime.civilTime),
        value: gh.toNumber(point.bodyFat.percentage),
    };
}

async function getAge(token) {
    const profile = await gh.getProfile(token);
    return profile.age === undefined ? null : profile.age;
}

// BMI isn't in the Google Health API: weight (kg) / height (m)².
async function getBMI(token) {
    const [weight, heightMeters] = await Promise.all([
        getLatestWeight(token),
        getLatestHeightMeters(token),
    ]);
    if (!weight || !heightMeters) return null;
    const bmi = weight.grams / 1000 / (heightMeters * heightMeters);
    return { dateTime: weight.dateTime, value: Math.round(bmi * 10) / 10 };
}

/* ---------------------------------------------------------- builders */

async function buildActivitySummary(token, userInfo) {
    const today = await gh.getUserToday(token, userInfo._id);
    const tomorrow = gh.addDays(today, 1);
    const types = ['steps', 'distance', 'floors', 'total-calories', 'active-minutes'];
    const [steps, distance, floors, calories, active] = (await settleSome(
        types.map(type => gh.dailyRollUp(token, type, today, tomorrow))
    )).map(byDate => (byDate && byDate[today]) || {});

    const minutesByLevel = {};
    ((active.activeMinutes || {}).activeMinutesRollupByActivityLevel || []).forEach(
        level => {
            minutesByLevel[level.activityLevel] = gh.toNumber(level.activeMinutesSum);
        }
    );
    const goals = getGoals(userInfo);

    return {
        summary: {
            steps: gh.toNumber((steps.steps || {}).countSum),
            floors: gh.toNumber((floors.floors || {}).countSum),
            caloriesOut: Math.round(
                gh.toNumber((calories.totalCalories || {}).kcalSum)
            ),
            distances: [
                {
                    activity: 'total',
                    distance: gh.mmToMiles(
                        (distance.distance || {}).millimetersSum
                    ),
                },
            ],
            lightlyActiveMinutes: minutesByLevel.LIGHT || 0,
            fairlyActiveMinutes: minutesByLevel.MODERATE || 0,
            veryActiveMinutes: minutesByLevel.VIGOROUS || 0,
        },
        goals: {
            steps: goals.steps,
            distance: goals.distance,
            floors: goals.floors,
            caloriesOut: goals.caloriesOut,
            activeMinutes: goals.activeMinutes,
        },
    };
}

async function buildCaloriesBurned(token, userInfo) {
    const { start, end } = await lastNDays(token, userInfo, 30);
    const byDate = await gh.dailyRollUp(token, 'total-calories', start, end);
    return {
        'activities-calories': gh.dateRange(start, end).map(dateTime => ({
            dateTime,
            value: Math.round(
                gh.toNumber(
                    ((byDate[dateTime] || {}).totalCalories || {}).kcalSum
                )
            ),
        })),
    };
}

async function buildHeartRate(token, userInfo) {
    const { start, end } = await lastNDays(token, userInfo, 30);
    const [zonesByDate, restingPoints] = await settleSome([
        gh.dailyRollUp(token, 'time-in-heart-rate-zone', start, end),
        gh.listDataPoints(token, 'daily-resting-heart-rate', { pageSize: 31 }),
    ]);

    const restingByDate = {};
    (restingPoints || []).forEach(point => {
        const rhr = point.dailyRestingHeartRate;
        if (rhr) {
            restingByDate[gh.civilToDateString(rhr.date)] = gh.toNumber(
                rhr.beatsPerMinute
            );
        }
    });

    return {
        'activities-heart': gh.dateRange(start, end).map(dateTime => {
            const minutesByZone = {};
            (
                (((zonesByDate || {})[dateTime] || {}).timeInHeartRateZone || {})
                    .timeInHeartRateZones || []
            ).forEach(zone => {
                minutesByZone[zone.heartRateZone] = gh.durationToMinutes(
                    zone.duration
                );
            });
            const value = {
                customHeartRateZones: [],
                heartRateZones: HEART_RATE_ZONES.map(zone => ({
                    name: zone.name,
                    minutes: minutesByZone[zone.type] || 0,
                    caloriesOut: 0,
                    min: 0,
                    max: 0,
                })),
            };
            // Leave it out when there's no reading, as Fitbit did, so the
            // chart skips the day instead of dropping to 0.
            if (restingByDate[dateTime] !== undefined) {
                value.restingHeartRate = restingByDate[dateTime];
            }
            return { dateTime, value };
        }),
    };
}

async function buildWeightData(token, userInfo) {
    const { start, end } = await lastNDays(token, userInfo, 30);
    const [byDate, before] = await Promise.all([
        gh.dailyRollUp(token, 'weight', start, end),
        getLatestWeight(token, start),
    ]);
    // Fitbit filled days without a weigh-in with the last known weight.
    let last = before ? before.pounds : null;
    const series = [];
    gh.dateRange(start, end).forEach(dateTime => {
        const avg = ((byDate[dateTime] || {}).weight || {}).weightGramsAvg;
        if (avg !== undefined) last = gh.gramsToPounds(avg);
        if (last !== null) series.push({ dateTime, value: last });
    });
    return { 'body-weight': series };
}

async function buildWeightGoal(token, userInfo) {
    const latest = await getLatestWeight(token);
    const goal = getGoals(userInfo).weight;
    const current = latest ? latest.pounds : 0;
    return {
        goal: {
            goalType: goal.goalType,
            startWeight: goal.startWeight || current,
            weight: goal.weight,
            current,
        },
    };
}

async function buildBMIData(token) {
    const bmi = await getBMI(token);
    return { 'body-bmi': bmi ? [bmi] : [] };
}

module.exports = {
    getActivitySummary: googleHealthRoute('activity summary', buildActivitySummary),
    getCaloriesBurned: googleHealthRoute('calories', buildCaloriesBurned),
    getHeartRate: googleHealthRoute('heart rate data', buildHeartRate),
    getWeightData: googleHealthRoute('weight data', buildWeightData),
    getWeightGoal: googleHealthRoute('weight goal', buildWeightGoal),
    getBMIData: googleHealthRoute('BMI data', buildBMIData),
    // Used by WorkoutModelTrainer and the goals controller
    getLatestWeight,
    getLatestBodyFat,
    getAge,
    getBMI,
    getGoals,
};
