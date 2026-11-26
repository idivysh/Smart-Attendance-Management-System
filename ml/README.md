# Smart Attendance Management System

An AI-assisted attendance management system for training institutes. The
application provides a teacher-facing portal to manage students and
attendance sessions, run face recognition, review uncertain matches, and
view attendance analytics.

> **Project status:** Development/demo project. Validate the recognition
> workflow with consented participants before relying on attendance
> results. Face similarity scores are not probabilities of identity.

## Features

-   **Teacher dashboard** for attendance and student overview.
-   **Student management** for registering and managing student records.
-   **Attendance sessions** for creating and managing classroom
    sessions.
-   **AI face recognition** using image uploads or a live browser
    camera.
-   **Recognition review queue** so a teacher can approve or reject
    uncertain matches.
-   **Analytics and reports** with date filters, attendance summaries,
    and CSV export.
-   **Settings page** for browser-local display preferences and backend
    connection status.

The portal is designed for teacher use; students do not need their own
login or dashboard.

## Technology stack

  -----------------------------------------------------------------------
  Layer                               Technology
  ----------------------------------- -----------------------------------
  Frontend                            Next.js, React, TypeScript,
                                      Tailwind CSS

  Backend                             Python, Flask, Flask REST API

  Database                            MongoDB Atlas, PyMongo

  Face recognition                    InsightFace (ArcFace model)

  Model runtime                       ONNX Runtime; DirectML may be used
                                      on supported Windows machines

  API testing                         Postman
  -----------------------------------------------------------------------

## Architecture

``` text
Browser
  |
  v
Next.js teacher portal
  |
  | HTTP requests
  v
Flask REST API
  |                 |
  v                 v
MongoDB Atlas    Face recognition service
                    |
                    v
              InsightFace / ONNX Runtime
```

The frontend and backend are separate applications. The frontend calls
the Flask API using `NEXT_PUBLIC_API_BASE_URL`.

## Main application pages

1.  Dashboard
2.  Student Management
3.  Attendance Sessions
4.  AI Face Recognition
5.  Recognition Review
6.  Analytics & Reports
7.  Settings

## Project structure

The repository contains separate frontend and backend applications. A
typical structure is:

``` text
SmartAttendance/
├── frontend/
│   ├── app/
│   ├── components/
│   ├── public/
│   │   └── assets/
│   ├── package.json
│   └── ...
├── backend/
│   ├── app.py
│   ├── config/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── data/
│   └── ...
├── .gitignore
└── README.md
```

Your actual repository may contain additional files or different
route/module names. Keep the existing working structure when committing;
do not reorganize it just to match this illustrative tree.

## Prerequisites

-   Node.js and npm compatible with the installed Next.js version.
-   Python 3.11 recommended for the current backend environment.
-   MongoDB Atlas account and database connection string.
-   A browser that supports camera access.
-   For local webcam access, use `localhost`; deployed camera access
    requires HTTPS.

## Configuration

### Backend environment

Create a `.env` file in the backend directory and configure the
environment variables expected by the backend's database configuration.

At minimum, provide your MongoDB connection string using the exact
variable name read by `backend/config/database.py`. Do not commit real
credentials.

Example placeholder only:

``` env
MONGO_URI=your_mongodb_connection_string
```

Check `backend/config/database.py` and your existing `.env` to confirm
the exact variable names used by your code. If your code uses a
different MongoDB variable name, use that name instead.

### Frontend environment

For local development, create `frontend/.env.local`:

``` env
NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:5000
```

For deployment, set `NEXT_PUBLIC_API_BASE_URL` in the Vercel project
environment variables to the public HTTPS URL of your deployed Flask
backend. Do not use `127.0.0.1` or `localhost` in the deployed frontend.

## Run locally

### 1. Start the backend

Open a terminal in the `backend` directory, activate the project's
Python virtual environment, install dependencies if needed, and start
the Flask application using the command defined by your project.

For the existing Windows development environment, the virtual
environment has been named `venv-dml`.

Example activation in PowerShell:

``` powershell
.\venv-dml\Scripts\Activate.ps1
```

If your environment has a different name, activate that environment
instead.

Start the backend using the project's configured entry point. The local
API is expected at:

``` text
http://127.0.0.1:5000
```

Health check:

``` text
GET http://127.0.0.1:5000/api/health
```

### 2. Start the frontend

Open another terminal in the `frontend` directory:

``` bash
npm install
npm run dev
```

Open the local Next.js URL printed in the terminal (normally
`http://localhost:3000`).

## Recognition and attendance workflow

The current workflow is designed to separate recognition from teacher
review:

-   A face that is not matched is treated as unknown and should not
    create an attendance record.
-   Uncertain matches can be placed in the recognition review queue.
-   A teacher can approve or reject a queued recognition.
-   Approval records attendance as Present; rejection does not create an
    attendance record.
-   The application also contains repeated-match logic for automatic
    attendance. Test the exact behavior against the current backend
    implementation before using it in a demonstration.

A similarity score measures similarity between face embeddings; it is
**not** a probability that the person is correctly identified.
Recognition thresholds are experimental and must be evaluated with
representative, consented test data.

## Data and privacy

Face images and face embeddings are sensitive biometric information.

-   Obtain informed consent before enrolling or testing anyone.
-   Use only the minimum data needed for the project demonstration.
-   Restrict access to the database and backend environment variables.
-   Never commit `.env`, `.env.local`, database credentials, private
    images, or face-embedding files.
-   Delete test biometric data when it is no longer needed.
-   Do not treat automated recognition as infallible; keep a teacher
    review process for uncertain results.

This project does not currently implement a complete production-grade
authentication and liveness/anti-spoofing system. It should be presented
as a controlled demonstration unless those safeguards are separately
implemented and evaluated.

## Deployment overview

The frontend and backend are deployed separately:

1.  Push the project to GitHub after checking `.gitignore` and
    confirming no secrets or biometric data are staged.
2.  Deploy the Flask backend to a Python-compatible hosting platform.
    Confirm that the selected platform supports the backend's Python
    dependencies and model runtime.
3.  Configure the backend's MongoDB environment variables on the hosting
    platform.
4.  Configure CORS on the backend to allow the deployed frontend origin.
5.  Deploy the `frontend` directory as a Next.js project on Vercel.
6.  Set `NEXT_PUBLIC_API_BASE_URL` in Vercel to the deployed backend's
    HTTPS base URL, then redeploy the frontend.
7.  Test the health endpoint and each page against the deployed API.

**Runtime note:** ONNX Runtime DirectML is intended for supported
Windows environments. A Linux deployment generally cannot use the
Windows DirectML execution provider. Verify provider availability on the
target host and select a compatible ONNX Runtime configuration (for
example, CPU where appropriate) before deployment. Do not assume that a
Vercel frontend host also runs the Flask recognition backend.

## Before pushing to GitHub

Review the repository and ensure these are excluded from version
control:

``` gitignore
.env
.env.*
!.env.example
node_modules/
.next/
out/
venv/
venv-dml/
__pycache__/
*.pyc
data/face_embeddings_multi.json
```

If the embedding file is stored at a different path, add that exact path
to `.gitignore`. Check `git status` before committing and make sure no
secrets, private images, or biometric data are staged.

## Known limitations

-   Recognition quality depends on enrollment image quality, lighting,
    camera angle, and the model threshold.
-   Similarity values are not identity probabilities.
-   Liveness/anti-spoofing is not currently implemented.
-   The Settings page stores preferences in the browser; its displayed
    threshold does not change the backend recognition threshold.
-   The live camera workflow sends image frames to the API; it is not a
    dedicated video-streaming recognition service.
-   Backend hosting must support the Python dependencies and chosen ONNX
    Runtime provider.

## Future improvements

-   Add and evaluate liveness/anti-spoofing.
-   Improve authentication and role-based access controls.
-   Add deployment-specific model/runtime configuration.
-   Add monitoring, structured logs, and more automated tests.
-   Evaluate recognition thresholds using a consented and representative
    validation dataset.

## Author

**Shashank Sai**

------------------------------------------------------------------------

Built as an AI-assisted attendance management project for learning,
demonstration, and portfolio purposes.
