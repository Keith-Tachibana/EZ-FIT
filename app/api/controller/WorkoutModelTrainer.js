const workoutFile = require('../data/workouts');
const userModel = require('../models/users');
const shuffle = require('knuth-shuffle').knuthShuffle;
const axios = require('axios');
const healthData = require('./fitbitApiIntegration');
const googleHealth = require('./googleHealth');
const appConfig = require('../../../config/appConfig');
const moment = require('moment');

/* //Printing a nested object
function logRecursive(object) {
    for (key in object) {
        var value = object[key];
        if (typeof value === 'object') {
            console.log('{');
            logRecursive(value);
            console.log('}');
        } else {
            console.log(value);
        }
    }
} */
// Users with no tracker connected get the lightest workouts, since their age,
// BMI and body fat are unknown.
const STARTER_CLUSTER = 3;

// Body fat %, age and BMI for the workout model, from the Google Health API.
async function getModelInputs(token) {
    const [fat, age, bmi] = await Promise.all([
        healthData.getLatestBodyFat(token),
        healthData.getAge(token),
        healthData.getBMI(token),
    ]);
    return {
        fat: fat ? fat.value : undefined,
        age: age === null ? undefined : age,
        bmi: bmi ? bmi.value : undefined,
    };
}

async function getWorkoutClusterFromModel(token) {
    //Get bmi, age and fat for prediction first
    try {
        const { bmi, age, fat } = await getModelInputs(token);
        const resp = await axios.get(appConfig.modelUrl, {
            params: { fat, age, bmi },
        });
        if (resp.status === 200) {
            console.log('Prediction from model:', resp.data.prediction);
            return resp.data.prediction;
        }
    } catch (err) {
        throw err;
    }
}
function getWorkoutForWeek(
    upperCheck,
    lowerCheck,
    generalStatus,
    workoutCluster
) {
    const weekWorkout = [];
    const restWorkoutElement = { name: 'Rest day', type: null, exercises: [] };
    const upperStatus = upperCheck.duration.substring(
        upperCheck.duration.indexOf('_') + 1
    );
    const lowerStatus = lowerCheck.duration.substring(
        lowerCheck.duration.indexOf('_') + 1
    );
    console.log(
        'General:',
        generalStatus,
        '\nUpper:',
        upperStatus,
        '\nLower:',
        lowerStatus
    );
    if (
        generalStatus === 'severe' ||
        (upperStatus === 'severe' && lowerStatus === 'severe')
    ) {
        weekWorkout.push(
            restWorkoutElement,
            restWorkoutElement,
            restWorkoutElement,
            restWorkoutElement,
            restWorkoutElement,
            restWorkoutElement,
            restWorkoutElement
        );
    } else {
        const upperWorkoutList =
            workoutFile.workouts[workoutCluster].workout[upperCheck.category];
        const lowerWorkoutList =
            workoutFile.workouts[workoutCluster].workout[lowerCheck.category];
        const cardioWorkoutList =
            workoutFile.workouts[workoutCluster].workout['cardio'];
        const upperWorkoutElement = {
            name: `Strength Training (${upperCheck.category})`,
            type: upperStatus,
            exercises: [],
        };
        const lowerWorkoutElement = {
            name: `Strength Training (${lowerCheck.category})`,
            type: lowerStatus,
            exercises: [],
        };
        const cardioWorkoutElement = {
            name: `Cardio Training`,
            type: lowerStatus,
            exercises: [],
        };

        upperWorkoutList.map(exerciseObj => {
            // const { name, category, url, ...durationObj } = exerciseObj;
            upperWorkoutElement.exercises.push({
                name: exerciseObj['exercise']['name'],
                category: exerciseObj['exercise']['category'],
                url: exerciseObj['exercise']['url'],
                duration: exerciseObj['exercise'][upperCheck.duration],
            });
        });
        lowerWorkoutList.map(exerciseObj => {
            // const { name, category, url, ...durationObj } = exerciseObj;
            lowerWorkoutElement.exercises.push({
                name: exerciseObj['exercise']['name'],
                category: exerciseObj['exercise']['category'],
                url: exerciseObj['exercise']['url'],
                duration: exerciseObj['exercise'][lowerCheck.duration],
            });
        });
        cardioWorkoutList.map(exerciseObj => {
            // const { name, category, url, ...durationObj } = exerciseObj;
            cardioWorkoutElement.exercises.push({
                name: exerciseObj['exercise']['name'],
                category: exerciseObj['exercise']['category'],
                url: exerciseObj['exercise']['url'],
                duration: exerciseObj['exercise'][lowerCheck.duration],
            });
        });
        weekWorkout.push(
            upperWorkoutElement,
            upperWorkoutElement,
            lowerWorkoutElement,
            lowerWorkoutElement,
            restWorkoutElement,
            restWorkoutElement,
            cardioWorkoutElement
        );
    }
    const shuffledWorkoutWeek = shuffle(weekWorkout);
    return shuffledWorkoutWeek;
}

function doArmCheck(userInfo) {
    var armWorkout = {};
    if (userInfo.bodyStatus.arms === 'normal') {
        armWorkout = { category: 'upper', duration: 'duration_normal' };
    } else if (userInfo.bodyStatus.arms === 'light') {
        armWorkout = { category: 'upper', duration: 'duration_light' };
    } else armWorkout = { category: 'lower', duration: 'duration_light' };
    return armWorkout;
}
function doLegCheck(userInfo) {
    var lowerWorkout = {};
    if (userInfo.bodyStatus.legs === 'normal') {
        lowerWorkout = { category: 'lower', duration: 'duration_normal' };
    } else if (userInfo.bodyStatus.legs === 'light') {
        lowerWorkout = { category: 'lower', duration: 'duration_light' };
    } else lowerWorkout = { category: 'upper', duration: 'duration_light' };
    return lowerWorkout;
}
async function getWorkout(userInfo, workoutCluster) {
    const generalStatus = userInfo.bodyStatus.general;
    var durationStatus = 'normal';
    var workoutPlan = [];
    if (
        generalStatus === 'severe' ||
        (userInfo.bodyStatus.arms === 'severe' &&
            userInfo.bodyStatus.legs === 'severe')
    ) {
        durationStatus = 'duration_severe';
        const severeUpper = { category: 'upper', duration: durationStatus };
        const severeLower = { category: 'lower', duration: durationStatus };
        workoutPlan = getWorkoutForWeek(
            severeUpper,
            severeLower,
            generalStatus,
            workoutCluster
        );
    } else if (generalStatus === 'light') {
        durationStatus = 'duration_light';
        const lightUpper = { category: 'upper', duration: durationStatus };
        const lightLower = { category: 'lower', duration: durationStatus };
        workoutPlan = getWorkoutForWeek(
            lightUpper,
            lightLower,
            generalStatus,
            workoutCluster
        );
    } else if (generalStatus === 'normal') {
        const upperCheck = doArmCheck(userInfo);
        const lowerCheck = doLegCheck(userInfo);
        workoutPlan = getWorkoutForWeek(
            upperCheck,
            lowerCheck,
            generalStatus,
            workoutCluster
        );
    }
    return workoutPlan;
}
async function getPrediction(req, res, next) {
    try {
        const userId = req.body.userId;
        if (userId !== null) {
            const userInfo = await userModel.findById(userId);
            if (userInfo) {
                const token = await googleHealth.getAccessToken(userInfo);
                const isStarter = !token;
                const workoutCluster = isStarter
                    ? STARTER_CLUSTER
                    : await getWorkoutClusterFromModel(token);
                // Replace a starter plan as soon as a tracker is connected
                const workoutExpiry =
                    userInfo.workout.workoutExpiry < moment() ||
                    (userInfo.workout.isStarter && !isStarter);
                console.log('Workout Expiry result', workoutExpiry);
                if (workoutExpiry) {
                    const workoutPlan = await getWorkout(
                        userInfo,
                        workoutCluster
                    );
                    console.log(
                        'Retrieved workout plan successfully',
                        workoutPlan
                    );
                    //Use the below function to get the full workout printed out
                    // logRecursive(workoutPlan);
                    await userModel.updateOne(
                        { _id: req.body.userId },
                        {
                            $set: {
                                workout: {
                                    workoutPlan: workoutPlan,
                                    workoutExpiry: moment().endOf('week'),
                                    isStarter,
                                },
                            },
                        }
                    );
                    res.json({
                        status: 'success',
                        message: 'Obtained workout plan for the week',
                        data: workoutPlan,
                    });
                } else {
                    res.json({
                        status: 'success',
                        message: 'Obtained workout plan for the week',
                        data: userInfo.workout.workoutPlan,
                    });
                }
            }
        }
    } catch (err) {
        console.log('Error in creating workout', err);
        next(err);
    }
}

module.exports = { getPrediction };
