import React, { useState, useEffect } from 'react';
import { makeStyles } from '@material-ui/core/styles';
import Card from '@material-ui/core/Card';
import CardActions from '@material-ui/core/CardActions';
import CardContent from '@material-ui/core/CardContent';
import Typography from '@material-ui/core/Typography';
import {
    Button,
    CardHeader,
    Divider,
    Container,
    Grid,
    LinearProgress,
    CircularProgress,
    TextField,
    InputAdornment,
} from '@material-ui/core';
import CheckCircleIcon from '@material-ui/icons/CheckCircle';
import { useHistory } from 'react-router-dom';
import axios from 'axios';

const useStyles = makeStyles(theme => ({
    container: {
        paddingTop: theme.spacing(4),
        paddingBottom: theme.spacing(4),
    },
    form: {
        width: '100%', // Fix IE 11 issue.
        marginTop: theme.spacing(1),
    },
    wrapper: {
        position: 'relative',
    },
    buttonProgress: {
        color: 'primary',
        position: 'absolute',
        top: '50%',
        left: '50%',
        marginTop: -12,
        marginLeft: -12,
    },
}));

const FIELDS = [
    { name: 'steps', label: 'Daily steps', unit: 'steps', step: 1 },
    { name: 'distance', label: 'Daily distance', unit: 'miles', step: 0.1 },
    { name: 'floors', label: 'Daily floors', unit: 'floors', step: 1 },
    { name: 'activeMinutes', label: 'Daily active minutes', unit: 'min', step: 1 },
    { name: 'caloriesOut', label: 'Daily calories burned', unit: 'kcal', step: 1 },
    { name: 'weightGoal', label: 'Goal weight', unit: 'lb', step: 0.1 },
    { name: 'startWeight', label: 'Start weight', unit: 'lb', step: 0.1 },
];

const emptyErrors = () =>
    FIELDS.reduce(
        (all, f) => ({ ...all, [f.name]: { status: false, message: null } }),
        {}
    );

export default function GoalsForm() {
    const classes = useStyles();
    const history = useHistory();
    const [values, setValues] = useState(
        FIELDS.reduce((all, f) => ({ ...all, [f.name]: '' }), {})
    );
    const [errors, setErrors] = useState(emptyErrors());
    const [loading, setLoading] = useState(true);
    const [buttonLoading, setButtonLoading] = useState(false);
    const [status, setStatus] = useState(0);

    const headers = {
        'x-access-token': localStorage.getItem('access-token'),
    };

    function handleAuthError(res) {
        if (res.data.status === 'error' && res.data.message === 'jwt expired') {
            localStorage.removeItem('access-token');
            history.push('/');
            return true;
        }
        return false;
    }

    async function getGoals() {
        setLoading(true);
        try {
            const res = await axios.get('/api/getgoals', { headers });
            if (!handleAuthError(res) && res.data.status === 'success') {
                const goals = res.data.data;
                setValues({
                    steps: goals.steps,
                    distance: goals.distance,
                    floors: goals.floors,
                    activeMinutes: goals.activeMinutes,
                    caloriesOut: goals.caloriesOut,
                    weightGoal: goals.weight.weight || '',
                    startWeight: goals.weight.startWeight || '',
                });
            }
        } catch (err) {
            console.log(err.message);
        }
        setLoading(false);
    }

    async function updateGoals() {
        setButtonLoading(true);
        setStatus(0);
        try {
            const res = await axios.post('/api/updategoals', values, {
                headers,
            });
            if (!handleAuthError(res)) {
                setStatus(res.data.message);
                setErrors(emptyErrors());
                getGoals(); // picks up the start weight filled in by the server
            }
        } catch (err) {
            const errs = err.response && err.response.data.errors;
            const currentErrors = emptyErrors();
            if (errs instanceof Array) {
                errs.forEach(error => {
                    currentErrors[error.param] = {
                        status: true,
                        message: error.msg,
                    };
                });
            }
            setErrors(currentErrors);
            console.log(err.message);
        }
        setButtonLoading(false);
    }

    useEffect(() => {
        getGoals();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleChange = name => event => {
        setValues({ ...values, [name]: event.target.value });
    };

    const submitHandler = e => {
        e.preventDefault();
        updateGoals();
    };

    const helperText = name => {
        if (errors[name].message) return errors[name].message;
        if (name === 'weightGoal') return 'Leave blank for no weight goal.';
        if (name === 'startWeight')
            return 'Leave blank to use your latest weigh-in.';
        return ' ';
    };

    return (
        <Container maxWidth="sm" className={classes.container}>
            <Card>
                <LinearProgress style={{ display: loading ? '' : 'none' }} />
                <form
                    className={classes.form}
                    onSubmit={submitHandler}
                    noValidate
                >
                    <CardHeader
                        title="Goals"
                        subheader="Set the targets shown on your dashboard"
                    />
                    <Divider />
                    <CardContent>
                        <Grid container spacing={2}>
                            {FIELDS.map(field => (
                                <Grid item xs={12} sm={6} key={field.name}>
                                    <TextField
                                        id={field.name}
                                        name={field.name}
                                        label={field.label}
                                        type="number"
                                        variant="outlined"
                                        fullWidth
                                        disabled={loading}
                                        value={values[field.name]}
                                        onChange={handleChange(field.name)}
                                        error={errors[field.name].status}
                                        helperText={helperText(field.name)}
                                        inputProps={{ min: 0, step: field.step }}
                                        InputProps={{
                                            endAdornment: (
                                                <InputAdornment position="end">
                                                    {field.unit}
                                                </InputAdornment>
                                            ),
                                        }}
                                    />
                                </Grid>
                            ))}
                        </Grid>
                        <span style={{ display: status ? 'inline' : 'none' }}>
                            <Grid container direction="row" alignItems="center">
                                <Grid item>
                                    <CheckCircleIcon color="primary" />
                                </Grid>
                                <Grid item>
                                    <Typography variant="subtitle1" display="inline">
                                        {status}
                                    </Typography>
                                </Grid>
                            </Grid>
                        </span>
                    </CardContent>
                    <Divider />
                    <CardActions>
                        <div className={classes.wrapper}>
                            <Button
                                type="submit"
                                color="primary"
                                variant="contained"
                                disabled={loading || buttonLoading}
                            >
                                Save goals
                            </Button>
                            {buttonLoading && (
                                <CircularProgress
                                    size={24}
                                    className={classes.buttonProgress}
                                />
                            )}
                        </div>
                    </CardActions>
                </form>
            </Card>
        </Container>
    );
}
