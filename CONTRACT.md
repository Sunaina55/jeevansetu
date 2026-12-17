# JeevanSetu Data Contract

**Rule:** Do not rename or change the casing of any field below without notifying the whole team.

## 1. Specialty Keys (Always Lowercase)
- `"cardiac"`
- `"neuro"`
- `"trauma"`
- `"respiratory"`

## 2. Hospital Object
| Field | Type | Notes |
| :--- | :--- | :--- |
| `hospitalId` | string | Unique ID (e.g., `"hosp-sskm"`) |
| `name` | string | Hospital name |
| `lat` | number | Latitude |
| `lng` | number | Longitude |
| `phone` | string | Contact number |
| `specialties` | object | Keyed by specialty name; each contains `bedsAvailable` (number) and `doctorsOnDuty` (number) |
| `lastUpdated` | string | ISO-8601 timestamp (e.g., `"2026-12-18T10:30:00Z"`) |

## 3. Lodge / Shelter Object
| Field | Type | Notes |
| :--- | :--- | :--- |
| `lodgeId` | string | Unique ID (e.g., `"lodge-01"`) |
| `hospitalId` | string | Matches the parent hospital's `hospitalId` |
| `name` | string | Lodge / Dharamshala / Night Shelter name |
| `type` | string | e.g., `"Night Shelter"`, `"Dharamshala"`, `"Budget Lodge"` |
| `distanceMeters` | number | Distance from the hospital in meters |
| `pricePerNight` | number | Cost in INR (`0` for free night shelters) |
| `phone` | string | Contact number |
| `lat` | number | Latitude |
| `lng` | number | Longitude |
