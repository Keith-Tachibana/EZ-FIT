const userModel = require('../models/users');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const appConfig = require('../../../config/appConfig');
const Mailgun = require('mailgun.js');

const DOMAIN = appConfig.mailDomain;
// mailgun.js replaces the abandoned mailgun-js package; Node's built-in
// FormData is all it needs.
const mg = new Mailgun(FormData).client({
    username: 'api',
    key: appConfig.mailgunApiKey,
});

const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

// Where the links in emails point. APP_URL wins when set. On a local machine
// it's the address the browser used, port included: the React dev server
// (port 3000) passes its own along in X-Forwarded-Host.
function getBaseUrl(req) {
    if (appConfig.appUrl) return appConfig.appUrl;
    const host = req.get('host') || '';
    if (LOCAL_HOST.test(host)) {
        const forwarded = req.get('x-forwarded-host') || '';
        return 'http://' + (LOCAL_HOST.test(forwarded) ? forwarded : host);
    }
    return 'https://' + req.hostname;
}

// Fire-and-forget like before: a failed email is logged, not thrown.
function sendEmail(data) {
    mg.messages
        .create(DOMAIN, data)
        .then(body => console.log(body))
        .catch(error => console.log(error));
}

function sendVerificationEmail(email, verificationLink) {
    const data = {
        from: 'EZ-FIT <no-reply@ezfit.keith-tachibana.com>',
        to: email,
        subject: '[EZ-FIT] Activate your account',
        template: 'confirm_email',
        't:text': 'yes',
        'v:verification_link': verificationLink,
    };
    sendEmail(data);
}

function sendResetEmail(email, resetLink) {
    const data = {
        from: 'EZ-FIT <no-reply@ezfit.keith-tachibana.com>',
        to: email,
        subject: '[EZ-FIT] Password reset',
        template: 'reset_email',
        't:text': 'yes',
        'v:reset_link': resetLink,
    };
    sendEmail(data);
}

async function resendVerificationEmail(req, res, next) {
    try {
        const userInfo = await userModel.findOne({
            email: req.body.email,
        });
        if (!userInfo) {
            return res.json({
                status: 'error',
                message: 'Error sending verification email',
                data: null,
            });
        }
        if (userInfo.isVerified) {
            return res.json({
                status: 'error',
                message: 'User already verified',
                data: null,
            });
        }
        const createdDate = new Date(userInfo.createdDate);
        const secret = userInfo.password + createdDate.toISOString();
        const token = jwt.sign(
            {
                id: userInfo._id,
                email: userInfo.email,
            },
            secret,
            { expiresIn: 86400 } // 24 hour expiration
        );
        const verificationLink =
            getBaseUrl(req) +
            '/verify?id=' +
            userInfo._id +
            '&token=' +
            token;
        sendVerificationEmail(userInfo.email, verificationLink);
        res.json({
            status: 'success',
            message: 'Verification email sent',
            data: null,
        });
    } catch (err) {
        console.log(err);
        return res.json({
            status: 'error',
            message: 'Error sending verification email',
            data: null,
        });
    }
}

async function register(req, res, next) {
    try {
        const userInfo = await userModel.create({
            contact: {
                firstName: req.body.firstName,
                lastName: req.body.lastName,
            },
            email: req.body.email,
            displayEmail: req.body.displayEmail,
            password: req.body.password,
            authToken: {},
            bodyStatus: {},
            workout: { workoutExpiry: 0, workoutPlan: {} },
        });
        if (userInfo) {
            const createdDate = new Date(userInfo.createdDate);
            const secret = userInfo.password + createdDate.toISOString();
            const token = jwt.sign(
                {
                    id: userInfo._id,
                    email: userInfo.email,
                },
                secret,
                { expiresIn: 86400 } // 24 hour expiration
            );
            const verificationLink =
                getBaseUrl(req) +
                '/verify?id=' +
                userInfo._id +
                '&token=' +
                token;
            sendVerificationEmail(userInfo.email, verificationLink);
            res.json({
                status: 'success',
                message:
                    'Your account has been created.  Please check your email for verification.',
                data: null,
            });
        } else {
            res.json({
                status: 'error',
                message: 'Error adding user',
                data: null,
            });
        }
    } catch (err) {
        // Always answer, so the sign-up form never hangs. (Newer MongoDB
        // drivers name a duplicate-key error MongoServerError, not MongoError.)
        console.log('Sign-up failed:', err.message);
        if (err.code === 11000) {
            return res.json({
                status: 'error',
                message: 'This email is already registered',
                data: null,
            });
        }
        res.json({
            status: 'error',
            message:
                "Couldn't create your account. Check the server window for details.",
            data: null,
        });
    }
}

async function signin(req, res, next) {
    try {
        const userInfo = await userModel.findOne({
            email: req.body.email,
        });
        if (!userInfo) {
            res.json({
                status: 'error',
                message: 'Invalid email/password',
                data: null,
            });
        } else {
            if (!userInfo.isVerified) {
                return res.json({
                    status: 'error',
                    message: 'User not verified',
                    data: null,
                });
            }
            const expireTime = req.body.remember ? 86400 : 3600; // 24 hour if remember else 1 hour
            try {
                const match = await bcrypt.compare(
                    req.body.password,
                    userInfo.password
                );
                if (match) {
                    const token = jwt.sign(
                        { id: userInfo._id },
                        req.app.get('secretKey'),
                        { expiresIn: expireTime }
                    );
                    res.json({
                        status: 'success',
                        message: 'User found.',
                        data: { token: token },
                    });
                } else {
                    res.json({
                        status: 'error',
                        message: 'Invalid email/password',
                        data: null,
                    });
                }
            } catch (err) {
                res.json({
                    status: 'error',
                    message: 'Invalid email/password',
                    data: null,
                });
                next(err);
            }
        }
    } catch (err) {
        res.json({
            status: 'error',
            message: 'Invalid email/password',
            data: null,
        });
    }
}

function signout(req, res, next) {
    res.json({
        status: 'success',
        message: 'Successfully signed out',
        data: null,
    });
}

async function updatePassword(req, res, next) {
    if (req.body.oldPassword === req.body.password) {
        return res.json({
            status: 'error',
            message:
                'New password must not be the same as the current password',
            data: null,
        });
    }
    var userId = req.body.userId;
    if (userId !== null) {
        let userInfo;
        try {
            userInfo = await userModel.findById(userId);
        } catch (err) {
            return next(err);
        }
        try {
            const match = await bcrypt.compare(
                req.body.oldPassword,
                userInfo.password
            );
            if (match) {
                userInfo.password = req.body.password;
                try {
                    await userInfo.save();
                    res.json({
                        status: 'success',
                        message: 'Successfully updated password',
                        data: null,
                    });
                } catch (err) {
                    res.json({
                        status: 'error',
                        message: 'Error updating password',
                        data: null,
                    });
                }
            } else {
                res.json({
                    status: 'error',
                    message: "Couldn't validate old password",
                    data: null,
                });
            }
        } catch (err) {
            res.json({
                status: 'error',
                message: "Couldn't validate old password",
                data: null,
            });
            console.log(err.message);
        }
    }
}

async function forgetPassword(req, res, next) {
    try {
        const userInfo = await userModel.findOne({
            email: req.body.email,
        });
        if (!userInfo) {
            return res.json({
                status: 'success',
                message: 'Reset email sent if account exists.',
                data: null,
            });
        }
        createdDate = new Date(userInfo.createdDate);
        let secret = userInfo.password + createdDate.toISOString();
        const token = jwt.sign(
            { id: userInfo._id },
            secret,
            { expiresIn: 86400 } // 24 hour expiration
        );
        const resetLink =
            getBaseUrl(req) +
            '/resetpassword?id=' +
            userInfo._id +
            '&token=' +
            token;
        sendResetEmail(userInfo.email, resetLink);
        res.json({
            status: 'success',
            message: 'Reset email sent if account exists.',
            data: null,
        });
    } catch (err) {
        next(err);
    }
}

async function resetPassword(req, res, next) {
    const userId = req.query.id;
    const resetToken = req.query.token;
    if (userId !== null) {
        const userInfo = await userModel.findById(userId);
        try {
            const createdDate = new Date(userInfo.createdDate);
            const secret = userInfo.password + createdDate.toISOString();
            jwt.verify(resetToken, secret, async (err, decoded) => {
                if (err) {
                    res.json({
                        status: 'error',
                        message: 'Invalid reset token',
                        data: null,
                    });
                } else {
                    // check if reset token id is same as user id
                    if (userId !== decoded.id) {
                        res.json({
                            status: 'error',
                            message: 'Invalid reset token',
                            data: null,
                        });
                    } else {
                        userInfo.password = req.body.password;
                        try {
                            await userInfo.save();
                            res.json({
                                status: 'success',
                                message: 'Successfully reset password',
                                data: null,
                            });
                        } catch (err) {
                            res.json({
                                status: 'error',
                                message: 'Invalid reset token',
                                data: null,
                            });
                        }
                    }
                }
            });
        } catch (err) {
            res.json({
                status: 'error',
                message: 'Invalid reset token',
                data: null,
            });
        }
    }
}

async function verify(req, res, next) {
    const userId = req.body.id;
    const verificationToken = req.body.token;
    console.log(userId);
    try {
        let userInfo = await userModel.findById(userId);
        if (userInfo.isVerified) {
            return res.json({
                status: 'success',
                message: 'User already verified',
                data: null,
            });
        }
        const createdDate = new Date(userInfo.createdDate);
        const secret = userInfo.password + createdDate.toISOString();
        jwt.verify(verificationToken, secret, async (err, decoded) => {
            if (err) {
                res.json({
                    status: 'error',
                    message: err.message,
                    data: null,
                });
            } else {
                if (userId !== decoded.id) {
                    res.json({
                        status: 'error',
                        message: 'Invalid verification token',
                        data: null,
                    });
                } else {
                    userInfo = await userModel.updateOne(
                        {
                            _id: decoded.id,
                        },
                        {
                            $set: {
                                isVerified: true,
                            },
                        }
                    );
                    res.json({
                        status: 'success',
                        message: 'Successfully verified email',
                        data: null,
                    });
                }
            }
        });
    } catch (err) {
        res.json({
            status: 'error',
            message: 'Invalid reset token',
            data: null,
        });
    }
}

module.exports = {
    register,
    signin,
    signout,
    updatePassword,
    forgetPassword,
    resetPassword,
    verify,
    resendVerificationEmail,
};
