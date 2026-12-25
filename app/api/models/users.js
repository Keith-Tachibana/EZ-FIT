const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const validator = require('validator');
const appConfig = require('../../../config/appConfig');
const saltRounds = appConfig.saltRounds;
const Schema = mongoose.Schema;

var contactSchema = new Schema({
    firstName: {
        type: String,
        trim: true,
        required: true,
    },
    lastName: {
        type: String,
        trim: true,
        required: true,
    },
    address: {
        street: {
            type: String,
            trim: true,
            default: '',
        },
        city: {
            type: String,
            trim: true,
            default: '',
        },
        state: {
            type: String,
            trim: true,
            default: '',
        },
        postal: {
            type: String,
            trim: true,
            default: '',
        },
        country: {
            type: String,
            trim: true,
            default: '',
        },
    },
    phone: {
        type: String,
        trim: true,
    },
    additionalInfo: {
        type: String,
        trim: true,
        default: '',
        maxlength: 500,
    },
});

var bodyStatusSchema = new Schema({
    general: {
        type: String,
        trim: true,
        default: 'normal',
    },
    arms: {
        type: String,
        trim: true,
        default: 'normal',
    },
    legs: {
        type: String,
        trim: true,
        default: 'normal',
    },
});
// Activity and weight goals. The Google Health API has no goals endpoints, so
// EZ-FIT keeps them itself. Distance is in miles, weights in pounds.
var goalsSchema = new Schema(
    {
        steps: { type: Number, min: 0, default: 10000 },
        distance: { type: Number, min: 0, default: 5 },
        floors: { type: Number, min: 0, default: 10 },
        activeMinutes: { type: Number, min: 0, default: 30 },
        caloriesOut: { type: Number, min: 0, default: 2500 },
        weight: {
            goalType: { type: String, trim: true, default: '' }, // LOSE | GAIN | MAINTAIN
            startWeight: { type: Number, min: 0, default: 0 },
            weight: { type: Number, min: 0, default: 0 },
        },
    },
    { _id: false }
);
var exerciseSchema = new Schema({});
var workoutPlanSchema = new Schema({});

var userSchema = new Schema({
    email: {
        type: String,
        trim: true,
        maxlength: 320,
        required: true,
        unique: true,
        validate: [
            value => {
                return validator.isEmail(value);
            },
            'Invalid email.',
        ],
    },
    // The address exactly as the user typed it (e.g. Keith.Tachibana@gmail.com).
    // `email` holds the normalized form used for sign-in and uniqueness.
    displayEmail: {
        type: String,
        trim: true,
        maxlength: 320,
    },
    password: {
        type: String,
        trim: true,
        require: true,
    },
    isVerified: {
        type: Boolean,
        default: false,
    },
    createdDate: {
        type: Date,
        default: Date.now,
    },
    contact: {
        type: contactSchema,
    },
    authToken: {
        access_token: {
            type: String,
            trim: true,
            default: '',
        },
        expires_in: {
            type: Number,
            trim: true,
            default: 0,
        },
        refresh_token: {
            type: String,
            trim: true,
            default: '',
        },
        scope: {
            type: String,
            trim: true,
            default: '',
        },
        token_type: {
            type: String,
            trim: true,
            default: '',
        },
        user_id: {
            type: String,
            trim: true,
            default: '',
        },
    },
    bodyStatus: {
        type: bodyStatusSchema,
    },
    goals: {
        type: goalsSchema,
        default: () => ({}),
    },
    weight: {
        type: [Number],
    },
    workout: {
        workoutExpiry: {
            type: Number,
            default: 0,
        },
        workoutPlan: {},
        // true when the plan was made without the user's health data
        isStarter: {
            type: Boolean,
            default: false,
        },
    },
});

// Mongoose 9: pre hooks no longer get next(); throw to reject the save.
userSchema.pre('save', async function() {
    if (!this.isModified('password')) return;
    this.password = await bcrypt.hash(this.password, saltRounds);
});

module.exports = mongoose.model('Users', userSchema);
