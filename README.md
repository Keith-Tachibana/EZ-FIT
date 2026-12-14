# EZ-FIT

This full-stack web application syncs a user's FitBit data in order to generate workout suggestions using machine learning, and was developed as part of the requirements for UCI's Master of Computer Science (MCS) program's CS 297P course: Capstone Design Project.

## Developed By

Ashwin Balachandran, Harry Pham, and Keith Tachibana

## Technologies Used

| Dependency             |  Version | Part     |
| ---------------------- | -------: | -------- |
| Node.js                |   20.19+ | Server   |
| express                |   4.22.3 | Server   |
| mongoose               |   9.13.4 | Server   |
| axios                  |   1.22.0 | Server   |
| bcrypt                 |    6.0.0 | Server   |
| body-parser            |   1.20.9 | Server   |
| dotenv                 |   16.6.1 | Server   |
| express-naked-redirect |    0.1.9 | Server   |
| express-sslify         |    1.2.0 | Server   |
| express-validator      |   6.15.0 | Server   |
| jsonwebtoken           |    9.0.3 | Server   |
| knuth-shuffle          |    1.0.8 | Server   |
| mailgun.js             |   14.1.2 | Server   |
| moment                 |   2.31.0 | Server   |
| morgan                 |   1.12.1 | Server   |
| serve-favicon          |    2.5.1 | Server   |
| validator              | 13.15.35 | Server   |
| react                  |   17.0.2 | Client   |
| react-dom              |   17.0.2 | Client   |
| react-router-dom       |    5.2.0 | Client   |
| react-scripts          |    4.0.3 | Client   |
| @material-ui/core      |   4.11.4 | Client   |
| @material-ui/icons     |   4.11.2 | Client   |
| axios                  |   0.21.1 | Client   |
| chart.js               |    3.3.0 | Client   |
| react-chartjs-2        |    3.0.3 | Client   |
| recharts               |    2.0.9 | Client   |
| react-joyride          |    2.3.0 | Client   |
| react-oauth-popup      |    1.0.3 | Client   |
| styled-components      |    5.3.0 | Client   |
| moment                 |   2.29.1 | Client   |
| Python                 |    3.12+ | ML model |
| flask                  |    3.1.3 | ML model |
| flask-restful          |   0.3.10 | ML model |
| numpy                  |    2.5.5 | ML model |
| scikit-learn           |    1.9.1 | ML model |
| joblib                 |    1.6.0 | ML model |
| waitress               |    3.0.2 | ML model |
| MongoDB                |      9.0 | Services |
| Google Health API      |       v4 | Services |
| Mailgun                |   API v3 | Services |

## Live Demo

Try the application live at [our website](https://ezfit.keith-tachibana.com/)

## Features

- Syncs a user's Fitbit data through the Google Health API to display on the Material-UI themed dashboard
- Anyone can sign up for an account which sends the user an auto-generated welcome e-mail
- User can instantly switch themes between light or dark mode
- Features a one-of-a-kind injury tracking system not found on other fitness tracking applications
- Gives a 7-day schedule of workout suggestions generated using k-means clustering and decision trees
- Machine learning algorithmns look at 4 factors: body mass index (BMI), body fat, age, and injuries

## Preview

![EZ-FIT Preview](preview.gif 'EZ-FIT Preview')

## Development

#### System Requirements

| Requirement |         Version |
| ----------- | --------------: |
| MongoDB     |     9 or higher |
| Node.js     | 20.19 or higher |
| NPM         |    10 or higher |

#### Google Health API setup

The Fitbit Web API was turned off on November 2, 2026, so EZ-FIT reads Fitbit data through the [Google Health API](https://developers.google.com/health).

1. In Google Cloud, create a project, enable the **Google Health API**, and create an OAuth client of type **Web application**.
2. Add your redirect URI(s) to the client, e.g. `https://ezfit.keith-tachibana.com/user/connecttracker` and `http://localhost:3000/user/connecttracker`.
3. On the consent screen, add these scopes (and your Google account as a test user while the app is in Testing):
   `googlehealth.activity_and_fitness.readonly`, `googlehealth.health_metrics_and_measurements.readonly`, `googlehealth.profile.readonly`, `googlehealth.settings.readonly`
4. Set these in `.env` (or the server environment):

```
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:3000/user/connecttracker
MODEL_URL=https://ezfit.keith-tachibana.com/model
```

Goals (steps, distance, floors, active minutes, calories, weight) are stored in MongoDB and set on the **Goals** page, since the Google Health API has no goals endpoints.
