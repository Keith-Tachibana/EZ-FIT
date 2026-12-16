const userModel = require('../models/users');
const moment = require('moment');
const googleHealth = require('./googleHealth');
const healthData = require('./fitbitApiIntegration');

async function getNameById(req, res, next) {
    try {
        const userInfo = await userModel.findById(req.body.userId);
        if (userInfo) {
            res.json({
                status: 'success',
                message: 'User found',
                data: {
                    firstName: userInfo.contact.firstName,
                    lastName: userInfo.contact.lastName,
                },
            });
        } else {
            res.json({
                status: 'error',
                message: 'User not found',
                data: null,
            })
        }

    } catch (err) {
        next(err);
    }
}

async function getPersonalInfo(req, res, next) {
    try {
        const userInfo = await userModel.findById(req.body.userId);
        if (userInfo) {
            res.json({
                status: 'success',
                message: 'User found',
                data: {
                    firstName: userInfo.contact.firstName,
                    lastName: userInfo.contact.lastName,
                    email: userInfo.displayEmail || userInfo.email,
                    // the profile form's field is named phoneNumber
                    phoneNumber: userInfo.contact.phone || '',
                    street: userInfo.contact.address.street,
                    city: userInfo.contact.address.city,
                    state: userInfo.contact.address.state,
                    postal: userInfo.contact.address.postal,
                    country: userInfo.contact.address.country,
                    additionalInfo: userInfo.contact.additionalInfo,
                },
            });
        } else {
            res.json({
                status: 'error',
                message: 'User not found',
                data: null,
            })
        }
    } catch (err) {
        next(err);
    }
}

async function updatePersonalInfo(req, res, next) {
    try {
        await userModel.updateOne(
            {
                _id: req.body.userId,
            },
            {
                $set: {
                    'contact.firstName': req.body.firstName,
                    'contact.lastName': req.body.lastName,
                    email: req.body.email,
                    displayEmail: req.body.displayEmail,
                    'contact.phone': req.body.phoneNumber,
                    'contact.address.street': req.body.street,
                    'contact.address.city': req.body.city,
                    'contact.address.state': req.body.state,
                    'contact.address.postal': req.body.postal,
                    'contact.address.country': req.body.country,
                    'contact.additionalInfo': req.body.additionalInfo,
                },
            }
        );
        res.json({
            status: 'success',
            message: 'Successfully updated personal information',
            data: null,
        });
    } catch (err) {
        if (err.code === 11000) {
            return res.status(422).json({
                status: 'error',
                errors: [
                    {
                        param: 'email',
                        msg: 'This email is already registered',
                    },
                ],
            });
        }
        next(err);
    }
}

async function getBodyStatus(req, res, next) {
    try {
        const userInfo = await userModel.findById(req.body.userId);
        if (userInfo) {
            res.json({
                status: 'success',
                message: 'Body status found',
                data: {
                    general: userInfo.bodyStatus.general,
                    arms: userInfo.bodyStatus.arms,
                    legs: userInfo.bodyStatus.legs,
                },
            });
        } else {
            res.json({
                status: 'error',
                message: 'User not found',
                data: null,
            });
        }
    } catch (err) {
        next(err);
    }
}

async function updateBodyStatus(req, res, next) {
    try {
        const userInfo = await userModel.findById(req.body.userId);
        if (userInfo) {
            if (
                userInfo.bodyStatus.general === req.body.general &&
                userInfo.bodyStatus.arms === req.body.arms &&
                userInfo.bodyStatus.legs === req.body.legs
            ) {
                res.json({
                    status: 'success',
                    message: 'No change in body status',
                    data: null,
                });
            } else {
                const doc = await userModel.updateOne(
                    {
                        _id: req.body.userId,
                    },
                    {
                        $set: {
                            'bodyStatus.general': req.body.general,
                            'bodyStatus.arms': req.body.arms,
                            'bodyStatus.legs': req.body.legs,
                            'workout.workoutExpiry': moment() + 1000,
                        },
                    }
                );
                res.json({
                    status: 'success',
                    message: 'Successfully updated body status',
                    data: null,
                });
            }
        }
    } catch (err) {
        next(err);
    }
}

// Activity and weight goals (kept in MongoDB; Google Health has no goals API).
async function getGoals(req, res, next) {
    try {
        const userInfo = await userModel.findById(req.body.userId);
        if (!userInfo) {
            return res.json({
                status: 'error',
                message: 'User not found',
                data: null,
            });
        }
        res.json({
            status: 'success',
            message: 'Goals found',
            data: healthData.getGoals(userInfo),
        });
    } catch (err) {
        next(err);
    }
}

async function updateGoals(req, res, next) {
    try {
        const userInfo = await userModel.findById(req.body.userId);
        if (!userInfo) {
            return res.json({
                status: 'error',
                message: 'User not found',
                data: null,
            });
        }
        const toNumber = value =>
            value === undefined || value === null || value === ''
                ? null
                : Number(value);
        const targetWeight = toNumber(req.body.weightGoal) || 0;
        let startWeight = toNumber(req.body.startWeight) || 0;

        // No start weight given: use the latest weigh-in, if connected.
        if (targetWeight && !startWeight) {
            const token = await googleHealth.getAccessToken(userInfo);
            if (token) {
                try {
                    const latest = await healthData.getLatestWeight(token);
                    if (latest) startWeight = latest.pounds;
                } catch (err) {
                    googleHealth.logAxiosError('Could not read weight', err);
                }
            }
            if (!startWeight) {
                return res.status(422).json({
                    status: 'error',
                    errors: [
                        {
                            param: 'startWeight',
                            msg:
                                'No weigh-in found. Enter a start weight.',
                        },
                    ],
                });
            }
        }

        let goalType = '';
        if (targetWeight) {
            if (targetWeight < startWeight) goalType = 'LOSE';
            else if (targetWeight > startWeight) goalType = 'GAIN';
            else goalType = 'MAINTAIN';
        }

        await userModel.updateOne(
            { _id: req.body.userId },
            {
                $set: {
                    goals: {
                        steps: toNumber(req.body.steps),
                        distance: toNumber(req.body.distance),
                        floors: toNumber(req.body.floors),
                        activeMinutes: toNumber(req.body.activeMinutes),
                        caloriesOut: toNumber(req.body.caloriesOut),
                        weight: {
                            goalType,
                            startWeight: targetWeight ? startWeight : 0,
                            weight: targetWeight,
                        },
                    },
                },
            },
            { runValidators: true }
        );
        res.json({
            status: 'success',
            message: 'Successfully updated goals',
            data: null,
        });
    } catch (err) {
        next(err);
    }
}

module.exports = {
    getNameById,
    getPersonalInfo,
    updatePersonalInfo,
    getBodyStatus,
    updateBodyStatus,
    getGoals,
    updateGoals,
};
