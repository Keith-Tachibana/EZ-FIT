const express = require('express');
const router = express.Router();
const { check, validationResult } = require('express-validator');
const validator = require('validator');
const dashboardController = require('../app/api/controller/dashboard');
const userController = require('../app/api/controller/users');
const authController = require('../app/api/controller/authflow');
const fitbitApiController = require('../app/api/controller/fitbitApiIntegration');
const workoutPredictor = require('../app/api/controller/WorkoutModelTrainer');

/* Dashboard and User info routes */
router.get('/getname', dashboardController.getNameById);
router.get('/getpersonalinfo', dashboardController.getPersonalInfo);
router.get('/getbodystatus', dashboardController.getBodyStatus);
router.get('/signout', userController.signout);
router.post('/updatepersonalinfo', [
    // check if firstName exists
    check('firstName').isLength({ min: 1 }).withMessage('First name can\'t be blank.'),
    // check if lastName exists
    check('lastName').isLength({ min: 1 }).withMessage('Last name can\'t be blank.'),
    // check if is an email
    check('email').isEmail().withMessage('Invalid email.'),
], (req, res, next) => {
    // Keep the address as typed for display; `email` is normalized for lookups.
    req.body.displayEmail =
        typeof req.body.email === 'string' ? req.body.email.trim() : '';
    req.body.email = validator.normalizeEmail(req.body.email);
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res
            .status(422)
            .json({ status: 'error', errors: errors.array() });
    }
    dashboardController.updatePersonalInfo(req, res, next);
});
router.post('/updatepassword', userController.updatePassword);

router.post(
    '/updatebodystatus',
    [
        // check if head exists
        check('general')
            .isLength({ min: 1 })
            .withMessage("General can't be blank."),
        // check if arms exists
        check('arms')
            .isLength({ min: 1 })
            .withMessage("Arms can't be blank."),
        // check if legs exists
        check('legs')
            .isLength({ min: 1 })
            .withMessage("Legs can't be blank."),
    ],
    (req, res, next) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res
                .status(422)
                .json({ status: 'error', errors: errors.array() });
        }
        dashboardController.updateBodyStatus(req, res, next);
    }
);

router.get('/getgoals', dashboardController.getGoals);
router.post(
    '/updategoals',
    [
        check(['steps', 'floors', 'activeMinutes', 'caloriesOut'])
            .isInt({ min: 0, max: 100000 })
            .withMessage('Enter a whole number of 0 or more.'),
        check('distance')
            .isFloat({ min: 0, max: 1000 })
            .withMessage('Enter a distance of 0 or more.'),
        check(['weightGoal', 'startWeight'])
            .optional({ checkFalsy: true })
            .isFloat({ min: 1, max: 1500 })
            .withMessage('Enter a weight in pounds.'),
    ],
    (req, res, next) => {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res
                .status(422)
                .json({ status: 'error', errors: errors.array() });
        }
        dashboardController.updateGoals(req, res, next);
    }
);

/* Fitbit data via Google OAuth 2.0 and the Google Health API */
router.get('/getAuthUrl', authController.getAuthUrl);
router.get('/checkOAuthTokenStatus', authController.checkOAuthTokenStatus);
router.post('/obtainToken', authController.obtainToken);
router.post('/revokeToken', authController.revokeToken);

/* Dashboard data routes (Google Health API) */
router.get('/getcaloriesburned', fitbitApiController.getCaloriesBurned);
router.get('/getactivitysummary', fitbitApiController.getActivitySummary);
router.get('/getheartrate', fitbitApiController.getHeartRate);
router.get('/getweightdata', fitbitApiController.getWeightData);
router.get('/getweightgoal', fitbitApiController.getWeightGoal);
router.get('/getbmidata', fitbitApiController.getBMIData);

/* Model routes */
router.get('/getWorkoutPrediction', workoutPredictor.getPrediction);

module.exports = router;
