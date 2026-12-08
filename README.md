#EventHive

## Live Deployment

- **Base URL:** `https://event-hive-l2a2.vercel.app`

## Technical Interview Videos

- **JWT Authentication Flow:** [Watch Video](https://youtube.com/shorts/BP8SdPixMek?feature=share)
- **Role-Based Authorization:** [Watch Video](https://www.youtube.com/shorts/N7kG10Ahz0Y)

---

## Tech Stack

- **Runtime:** Node.js
- **Language:** TypeScript (`strict: true`)
- **Framework:** Express 5 (`express`)
- **Database:** PostgreSQL (`pg` native `Pool`, parameterized SQL, transactions with `FOR UPDATE`)
- **Authentication & Security:** `bcryptjs`, `jsonwebtoken`
- **Build & Dev:** `tsx`, `tsup`

---

## Project Setup

### 1. Clone the repository
```sh
git https://github.com/sayedcraft/EventHive_l2a2.git
cd EventHive_l2a2
```

### 2. Install dependencies
```sh
npm install
```

### 3. Configure environment variables
Copy `.env.example` to `.env` and fill in your values:
```sh
cp .env.example .env
```

`.env.example`:
```env
PORT=4000
DATABASE_URL=postgresql://username:password@host:5432/eventhive?sslmode=require
JWT_SECRET=your_super_secret_jwt_key
JWT_EXPIRES_IN=7d
```

| Variable | Description | Example |
| :--- | :--- | :--- |
| `PORT` | Server port | `5000` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://...` |
| `JWT_SECRET` | Secret key used to sign/verify JWTs | `your_super_secret_jwt_key` |
| `JWT_EXPIRES_IN` | JWT expiration duration | `7d` |

### 4. Run the server
```sh
# Development (watch mode)
npm run dev

# Production build & start
npm run build
npm start
```

---

## Authentication & Authorization

- Protected endpoints require a JWT in the `Authorization` header. Both formats are accepted:
  - `Authorization: Bearer <JWT_TOKEN>`
  - `Authorization: <JWT_TOKEN>`
- JWT payload: `{ "id": <user_id>, "role": "<attendee | organizer>" }`
- Roles:
  - `attendee`: Browse/search events, book tickets, view and cancel own bookings.
  - `organizer`: All attendee permissions (except booking their own events), plus creating, updating, and deleting their own events.

---

## API Endpoints

Base path: `/api/v1`

### Authentication

#### 1. User Registration
- **Endpoint:** `POST /api/v1/auth/signup`
- **Access:** Public
- **Request Body:** (`role` is optional and defaults to `attendee`; accepts `attendee` or `organizer`)
  ```json
  {
    "name": "md sayed",
    "email": "sayed@gmail.com",
    "password": "sayed12345",
    "role": "organizer"
  }
  ```
- **Success Response (`201 Created`):**
  ```json
  {
  "success": true,
  "message": "User registered successfully",
  "data": {
    "id": 1,
    "name": "md sayed",
    "email": "sayed@gmail.com",
    "role": "organizer",
    "created_at": "2026-12-08T13:46:33.471Z",
    "updated_at": "2026-12-08T13:46:33.471Z"
  }
}
  ```
- **Errors:** `400` validation failure · `409` email already registered