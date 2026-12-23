# JeevanSetu

**Live Emergency Bed Coordination, Ambulance Triage & Family Shelter Platform**

JeevanSetu connects patients, ambulance medical teams, and hospital reception desks through a real-time cloud-based network, transforming static hospital listings into a live emergency coordination system where availability is transparent, beds are reservable, and critical care can be accessed faster.

## What It Does

* **Smart Triage & Ranking:** Match symptoms to **Cardiac, Neuro, Trauma, or Respiratory** care and rank 95 hospitals across 14 cities by live bed count and proximity.
* **20-Minute Atomic Bed Locking:** Reserve an open **Emergency, ICU, or Normal** bed en route, generate a `patientId`, and launch direct Google Maps navigation.
* **Ambulance & Family Support:** Offer one-tap **108 / 102** dispatch with GPS sharing, plus nearby free winter shelters and low-cost lodges for patient families.
* **Live Hospital Staff Desk:** Let reception teams verify incoming holds, confirm arrivals, and update discharge timers in real time.

## Why We Built It

* **Static maps fail in emergencies:** Families and ambulances waste golden-hour minutes calling hospitals or arriving to find ICU beds already full.
* **No double-booking protection:** Without atomic bed locks, multiple incoming ambulances can race for the same last available bed.
* **Families are left stranded:** Attendants traveling from outside the city often struggle to find safe, affordable overnight shelter—especially in winter.
* **One live workflow:** JeevanSetu syncs patient reservations and hospital capacity updates on a single live database so every minute counts.

---

## Demo Screenshots

| Emergency Triage Hub (Light Mode) | Emergency Triage Hub (Dark Mode) |
| :---: | :---: |
| ![Triage Hub Light](docs/screenshots/triage-light.png) | ![Triage Hub Dark](docs/screenshots/triage-dark.png) |

| Smart Hospital Ranking | Atomic 20-Minute Bed Lock |
| :---: | :---: |
| ![Smart Ranking](docs/screenshots/hospital-ranking.png) | ![Bed Lock](docs/screenshots/bed-lock.png) |

| Family Winter Shelters & Lodges | Hospital Staff Portal (Dark Mode) |
| :---: | :---: |
| ![Family Shelters](docs/screenshots/family-shelters.png) | ![Staff Portal](docs/screenshots/staff-portal.png) |

---

## Tech Stack

### Frontend and UI Layer
* React
* TypeScript
* Vite
* Tailwind CSS
* Phosphor Icons (solid filled icon system)
* EB Garamond display typography with Light Mode and elevated ocean-blue Dark Mode

### Backend and Auth Layer
* Node.js
* Express
* Google OAuth 2.0 (patient authentication)
* `bcryptjs` (staff password hashing)
* `HttpOnly` cookie sessions (8-hour institutional staff sessions)

### Cloud and Data Layer
* AWS Amplify (Frontend CI/CD & Hosting)
* Amazon DynamoDB (`ap-south-1`, Mumbai)
* AWS IAM (backend-only programmatic access)
* AWS SDK for JavaScript v3 (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`)

### Navigation, Triage, and Seeding
* Browser Geolocation API
* Google Maps deep links
* AI-assisted symptom-to-specialty triage logic
* Structured hospital, bed, and shelter dataset seeding (`ai-seed` and backend seed scripts)

## System Architecture

JeevanSetu has three major parts:

1. **Dual-Portal React + TypeScript Frontend**
2. **Node.js + Express Backend API**
3. **AWS DynamoDB Cloud Layer (`ap-south-1`)**

The React frontend handles the Patient & Ambulance Portal (`#/triage`, `#/dashboard`, `#/hospital/:id`, `#/ambulance`, `#/family-assistance`) alongside the Hospital Staff Portal (`#/staff-login`, `#/staff-register`, staff desk).

The Express backend handles Google OAuth verification, institutional staff authentication, atomic 20-minute bed locking, and live capacity reconciliation against Amazon DynamoDB using AWS SDK v3.

```mermaid
flowchart TD
    A["React + TypeScript Frontend<br/>Patient Portal & Hospital Staff Portal"] --> B["Node.js + Express Backend<br/>REST API & HttpOnly Cookie Sessions"]
    B --> C["Auth & Atomic Bed Engine<br/>Google OAuth · bcryptjs · 20-Min Lock"]
    C --> D["AWS SDK v3 DocumentClient<br/>SigV4 Signed via AWS IAM"]
    D --> E["Amazon DynamoDB (ap-south-1)<br/>JeevanSetu_Users · Hospitals · Beds"]
```

## Real-Time Bed Locking & Coordination Workflow

The core operational layer of JeevanSetu is its atomic bed reservation and two-way sync engine.

Instead of displaying static hospital metadata, the platform tracks individual bed records alongside facility-level summaries. When a patient or medic clicks **Book Your Bed**, the backend transitions a specific bed from `available` to `locked` for 20 minutes and immediately updates the parent hospital's available capacity across both portals.

```mermaid
flowchart TD
    A["Patient signs in via Google OAuth<br/>& shares GPS or selects city"] --> B["Triage Hub matches specialty<br/>& ranks live DynamoDB capacity"]
    B --> C["Patient clicks Book Your Bed<br/>on an available ward or specialty"]
    C --> D["Express API locks bed in JeevanSetu_Beds<br/>& decrements JeevanSetu_Hospitals"]
    D --> E["20-Min Countdown starts<br/>Google Maps route & Family Shelters shown"]
    E --> F["Hospital Staff Portal verifies lock<br/>Confirms Arrival or Releases Bed"]
    F --> G["DynamoDB updates live counts<br/>across both portals instantly"]
```

The reservation layer manages:

* Individual bed states (`available`, `locked`, `allocated`)
* Ward categories (**Emergency**, **ICU**, **Normal Ward**)
* Specialty routing (**Cardiac**, **Neuro**, **Trauma**, **Respiratory**)
* Temporary `patientId` generation tied to the active booking session
* Live waitlist queues and estimated patient discharge timers (`dischargeTimeMins`)
* Clean state rollback when a bed lock is released or completed

## Dual-Portal Sync & Hospital Staff Authentication

Live bed counts only stay trustworthy if hospitals can control their own availability without friction.

JeevanSetu enforces institutional isolation by binding staff accounts directly to their hospital record in `JeevanSetu_Hospitals`. Reception staff sign in by selecting their **City** and **Hospital Name** and verifying their **Staff Email** and **Password** (`bcryptjs`).

Once authenticated, the server issues an encrypted `HttpOnly` session cookie with an 8-hour expiry (designed to protect shared hospital reception terminals). Every staff desk query and capacity update is strictly scoped to that hospital's `NINId`, ensuring staff can only inspect incoming holds and modify beds belonging to their own facility. Authorized staff for listed facilities can also create credentials directly through **Register Staff Account**.

## AWS DynamoDB & SDK v3 Data Layer

JeevanSetu uses `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb` (`DynamoDBDocumentClient`) hosted in **`ap-south-1` (Mumbai)** for low-latency reads and writes close to Indian users.

The data layer is structured around concrete emergency access patterns:

* **Non-destructive `UpdateCommand` upserts on `JeevanSetu_Users`:** Preserves user profiles (`name`, `email`, `givenName`, `familyName`, `picture`, `createdAt`) across logins, bed locks, and sign-outs while updating `lastLoginAt` and `updatedAt` without overwriting `activeBooking`.
* **`ExpressionAttributeNames` on updates:** Safely handles DynamoDB reserved keywords such as `status` and `name`.
* **Partitioned city queries:** Grouping `JeevanSetu_Hospitals` by `PK: city` lets the dashboard fetch every hospital in a city in a single targeted query, powering context-aware Smart/Beds/Distance sorting across all 14 cities.
* **Hospital-scoped bed partitions:** Grouping `JeevanSetu_Beds` by `PK: NINId` and `SK: bed_id` allows instant lookups for a single hospital's bed grid and atomic updates to individual beds.

## Core Workflows

### Emergency Triage & Smart Hospital Discovery
1. User signs in with Google OAuth; profile and `lastLoginAt` are persisted in `JeevanSetu_Users`.
2. User shares live GPS coordinates or picks a supported city from the database-backed dropdown.
3. User selects a specialty (**Cardiac**, **Neuro**, **Trauma**, **Respiratory**), searches by keyword, or describes symptoms in the AI-assisted triage box.
4. Backend queries `JeevanSetu_Hospitals` for the active city and the dashboard ranks facilities via **Smart (Recommended)**, **Beds: High to Low**, **Beds: Low to High**, or **Nearest First**.

### Atomic 20-Minute Bed Locking & Navigation
1. User opens a hospital detail view and selects a ward or specialty with open capacity.
2. User clicks **Book Your Bed**.
3. Backend transitions an open bed in `JeevanSetu_Beds` to `locked`, decrements the summary count in `JeevanSetu_Hospitals`, and updates `activeBooking`, `linkedNINId`, and `patientId` on `JeevanSetu_Users` via `UpdateCommand`.
4. Frontend starts a live 20-minute countdown timer and provides one-tap **Google Maps** directions.
5. Releasing the bed reverses the lock, restores the hospital count, and clears the temporary booking fields while keeping the user's profile intact.

### Ambulance Dispatch & Pre-Alert
1. User opens **Ambulance Assistance** (`#/ambulance`).
2. User can dial **108** (Critical ALS) or **102** (Patient Transport) directly.
3. Live GPS coordinates can be copied or shared with a single click for the dispatcher.
4. Nearest Trauma and Cardiac ready hospitals are listed with quick pre-alert links to lock a bed before departure.

### Family Winter Shelters & Attendant Lodges
1. From the Triage Hub, Hospital Detail view, or **Family Assistance** (`#/family-assistance`), family members view nearby overnight resting options.
2. Results can be filtered by **All**, **Free Shelters**, or **Low-Cost Lodges**.
3. Each card displays distance, nearby hospital reference, pricing (`Free` or nightly rate), direct call, and navigation links.

### Hospital Staff Portal & Live Capacity Desk
1. Reception staff open **Hospital Staff Portal** (`#/staff-login`), select their city and hospital, and sign in with their staff email and password (or register via **Register Staff Account**).
2. Backend verifies credentials and sets an 8-hour `HttpOnly` session cookie.
3. Staff view incoming 20-minute bed locks for their facility, confirm patient arrival (`allocated`), release no-shows (`available`), or update discharge ETAs.
4. Changes write directly to `JeevanSetu_Beds` and recalculate `JeevanSetu_Hospitals`, updating the Patient Portal immediately.

## Database Design

The AWS DynamoDB schema in `ap-south-1` consists of three tables:

* **`JeevanSetu_Users` (`PK: userId`):** Stores authenticated Google OAuth user profiles (`id`, `name`, `givenName`, `familyName`, `email`, `picture`, `phone`, `authProvider`, `createdAt`, `lastLoginAt`, `updatedAt`) alongside active reservation fields (`activeBooking`, `linkedNINId`, `patientId`). Sign-out timestamps are recorded in `lastLoginAt` without deleting the user record.
* **`JeevanSetu_Hospitals` (`PK: city`, `SK: NINId`):** Stores 95 hospitals across 14 Indian cities, including address, coordinates, live ward/specialty summary counts, `waitlistQueue`, nearby shelter references, and institutional staff credentials.
* **`JeevanSetu_Beds` (`PK: NINId`, `SK: bed_id`):** Stores 1,470 individual bed records with ward/specialty type, availability state (`available`, `locked`, `allocated`), active lock metadata, and `dischargeTimeMins`.

## Current Coverage & Portal Behavior

* Seeded dataset covers **95 hospitals** and **1,470 beds** across **14 Indian cities** in AWS DynamoDB (`ap-south-1`).
* City selection is strictly database-backed; selecting an unlisted region via **Others** displays a clear service-expansion notice instead of empty results.
* Active bed reservations hold for **20 minutes** and can be released manually by either the patient or hospital staff.
* Patient authentication uses Google OAuth 2.0; hospital staff authentication uses institutional credential verification with 8-hour `HttpOnly` session cookies.

## Getting Started

### Prerequisites
* Node.js (v18+)
* npm
* AWS account with DynamoDB tables (`JeevanSetu_Users`, `JeevanSetu_Hospitals`, `JeevanSetu_Beds`) provisioned in `ap-south-1`
* AWS IAM programmatic credentials with DynamoDB permissions
* Google OAuth Client ID and Client Secret

### Install Dependencies
```bash
npm --prefix backend install
npm --prefix frontend install
```

### Environment Variables
Copy `.env.example` to `.env` in the repository root and fill in your credentials (only `VITE_*` variables are exposed to the frontend by Vite):

```env
VITE_API_BASE_URL=http://localhost:4000
PORT=4000
FRONTEND_URL=http://localhost:5173
GOOGLE_REDIRECT_URI=http://localhost:4000/api/auth/google/callback
SESSION_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
AWS_REGION=ap-south-1
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
DYNAMODB_USERS_TABLE=JeevanSetu_Users
DYNAMODB_HOSPITALS_TABLE=JeevanSetu_Hospitals
DYNAMODB_BEDS_TABLE=JeevanSetu_Beds
```

*(Never commit `.env` to version control; it is excluded by `.gitignore`.)*

### Seed Database & Staff Credentials
Populate the initial 95 hospitals, 1,470 beds, and staff credentials in DynamoDB:

```bash
node backend/src/scripts/seedDatabase.js
npm --prefix backend run seed:staff
```

### Run Development Servers
Start the Express backend (`http://localhost:4000`) and Vite frontend (`http://localhost:5173`) in separate terminals:

```bash
npm --prefix backend run dev
```

```bash
npm --prefix frontend run dev
```

### Verify Build & Tests
```bash
npm --prefix backend test
npm --prefix frontend run build
```

## Repository Structure

```text
jeevansetu/
├── frontend/          # React + TypeScript patient portal, triage hub, shelter finder & staff portal
├── backend/           # Node.js + Express REST API, AWS DynamoDB client, auth routes, seed scripts & tests
├── ai-seed/           # Dataset seeding and triage data utilities
├── docs/screenshots/  # UI demo screenshots
├── CONTRACT.md        # Shared API and database contract across frontend and backend
└── README.md
```

## Project Status

JeevanSetu is an active full-stack cloud application focused on real-time emergency healthcare coordination. It demonstrates:

* Full-stack dual-portal product engineering
* Real-time AWS DynamoDB schema modeling and AWS SDK v3 integration
* Atomic reservation state transitions and capacity reconciliation
* Context-aware multi-city bed and proximity ranking
* Facility-scoped hospital staff authentication with `bcryptjs` and `HttpOnly` sessions
* End-to-end patient, medic, family shelter, and hospital staff workflows

## Summary

JeevanSetu turns static hospital listings into a live emergency coordination system.

It combines real-time AWS DynamoDB bed tracking, smart capacity-and-distance ranking, atomic 20-minute reservations, ambulance dispatch tools, family winter shelter discovery, and a verified hospital staff portal to help patients reach the right bed faster when every minute counts.

## Team

* **Shreyasree Das** -> dasshreyasree50@gmail.com
* **Sakshi Kumari** -> sakshi.kumari.che24@itbhu.ac.in
* **Sakshi** -> sakshi.student.che24@itbhu.ac.in

<!-- **Live Demo:** [https://main.<your-app-id>.amplifyapp.com](https://main.<your-app-id>.amplifyapp.com) *(Hosted on AWS Amplify)* -->
