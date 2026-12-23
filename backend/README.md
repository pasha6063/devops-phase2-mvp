# RentIQ Backend

FastAPI backend for RentIQ. This guide covers local setup, the server port, API routes, and the database used by the application.

## Requirements

- Python 3.10+ (the pinned dependencies require a recent Python version)
- MySQL or MariaDB for normal development
- A database and database user with permission to create/alter tables as needed

## Start locally on Windows (PowerShell)

Run these commands from the repository root (`d:\devops-phase2-mvp`):

```powershell
Set-Location .\src\backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `src/backend/.env` and set a real database username/password and a private `SECRET_KEY`. For example, configure `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD`. The default database name is `rentiq_db` and the default MySQL port is `3306`. Create the database and user in MySQL/MariaDB before starting the API; the application does not create the database itself.

Generate a development secret key with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(64))"
```

Set the generated value as `SECRET_KEY` in `.env`. Do not commit `.env` or use development secrets in production.

Start the API while still in `src/backend`:

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- **Backend URL:** `http://127.0.0.1:8000`
- **Default development port:** `8000` (selected by the Uvicorn command; it is not hard-coded in the FastAPI app)
- **Interactive API documentation:** `http://127.0.0.1:8000/docs`
- **Alternative API documentation:** `http://127.0.0.1:8000/redoc`

To listen on another port, change `--port 8000`, for example `--port 8010`. To make the server reachable from other devices or a container, use `--host 0.0.0.0` and configure the host firewall/network appropriately. The frontend defaults to the backend at `http://localhost:8000`; set `REACT_APP_API_BASE_URL` when using a different backend URL and rebuild the frontend.

The `--reload` option is for development only. For deployment, use a production process manager/server configuration and supply environment variables securely.

## Database

All API endpoints that read or write application data use the same SQLAlchemy database connection configured by `DATABASE_URL`, or by the `DB_*` environment variables. `DATABASE_URL`, if set, takes precedence over the individual settings. The default configuration builds a MySQL connection URL using PyMySQL:

```text
mysql+pymysql://<DB_USER>:<DB_PASSWORD>@<DB_HOST>:<DB_PORT>/<DB_NAME>
```

The example settings point to **MySQL/MariaDB database `rentiq_db` on `localhost:3306`**. The app does not bundle a database server; the actual database host/name can be changed through `.env`.

At startup the app runs SQLAlchemy `Base.metadata.create_all()`. This creates missing tables, but does not update columns in tables that already exist. For an existing database, review [migrations/README.md](migrations/README.md); in particular, apply `migrations/001_add_token_version.sql` where required. Back up the database before applying manual SQL migrations.

The SQLAlchemy models create/use these tables:

| Table | Data |
|---|---|
| `users` | Guest, host, and administrator accounts; password hashes and account status |
| `properties` | Property listings and host ownership |
| `bookings` | Reservations and guest/booking details |
| `reviews` | Property reviews and ratings |
| `notifications` | User notifications related to bookings |

Property images are saved as files under `src/backend/static/uploads/` (relative to the backend working directory), not stored as image blobs in the database. Their relative paths are stored with property records and are served under `/static/`.

### Database used by tests

The test configuration uses a temporary SQLite database by default, not the development MySQL database. To explicitly run tests against a dedicated, empty MySQL/MariaDB test database, set `RENTIQ_TEST_DATABASE_URL` before running tests. Never point tests at a production or valuable development database; test setup creates tables and tests write data.

## API routes

All versioned routes use the `/api/v1` prefix. Interactive Swagger documentation at `/docs` also shows request/response schemas and lets you try the routes.

| Method | Path | Purpose / access |
|---|---|---|
| `GET` | `/` | Welcome message |
| `GET` | `/health/live` | Liveness check; confirms the process responds |
| `GET` | `/health` | Readiness check; checks database connectivity and reports ML model status |
| `POST` | `/api/v1/auth/register` | Register a guest or host |
| `POST` | `/api/v1/auth/login` | Sign in and receive a bearer token |
| `POST` | `/api/v1/auth/change-password` | Change the signed-in user's password; bearer token required |
| `GET` | `/api/v1/admin/pending-hosts` | List pending hosts; administrator token required |
| `PUT` | `/api/v1/admin/approve-host/{user_id}` | Approve a host; administrator token required |
| `GET` | `/api/v1/properties/` | Search/rank active properties; supports filters such as `search`, `city`, `property_type`, `min_price`, `max_price`, and `bedrooms` |
| `GET` | `/api/v1/properties/my-properties` | List the signed-in host's properties; authentication required |
| `POST` | `/api/v1/properties/` | Create a property (multipart form, optional image uploads); host/admin access required |
| `PUT` | `/api/v1/properties/{property_id}` | Update a property (multipart form); authenticated owner host/admin access required |
| `DELETE` | `/api/v1/properties/{property_id}` | Delete a property; authenticated owner host/admin access required; may return `409` if bookings/reviews reference it |
| `GET` | `/api/v1/properties/{property_id}` | Get property details |
| `GET` | `/api/v1/properties/host/reviews` | Reviews for the signed-in host's properties; host token required |
| `GET` | `/api/v1/properties/{property_id}/reviews` | List reviews for a property |
| `POST` | `/api/v1/properties/{property_id}/reviews` | Add a review; bearer token required |
| `DELETE` | `/api/v1/properties/reviews/{review_id}` | Delete the signed-in user's review; bearer token required |
| `POST` | `/api/v1/bookings/` | Create a booking; can be submitted without login, but only a signed-in user is linked as the guest |
| `GET` | `/api/v1/bookings/host` | List bookings for the signed-in host's properties; admins can see all; bearer token required |
| `GET` | `/api/v1/bookings/my` | List the signed-in user's bookings; bearer token required |
| `PATCH` | `/api/v1/bookings/{booking_id}/status` | Change booking status; owning host or admin bearer token required |
| `POST` | `/api/v1/bookings/{booking_id}/confirm` | Confirm a booking; owning host or admin bearer token required |
| `GET` | `/api/v1/notifications/` | List the signed-in user's notifications; bearer token required |
| `PATCH` | `/api/v1/notifications/{notification_id}/read` | Mark the signed-in user's notification as read; bearer token required |
| `GET` | `/static/{path}` | Serve static files, including uploaded property images |

For authenticated routes, send `Authorization: Bearer <access_token>`. Route permissions are enforced by the API; the access notes above are a quick guide, not a replacement for the API responses.

## Create the first administrator

Administrator accounts cannot be registered through the public registration endpoint. From the backend directory, with `.env` configured, run:

```powershell
python -m app.cli create-admin --email admin@example.com --name "Site Admin"
```

The command securely prompts for the password. For non-interactive automation, set `RENTIQ_ADMIN_PASSWORD` in the process environment or an appropriate secret store; do not put it in source control or pass it as a command-line argument.

## Run tests

From `src/backend`, install the development dependencies and run the test suite:

```powershell
pip install -r requirements-dev.txt
python -m pytest
```

Tests use an isolated temporary SQLite database by default.

## Useful project locations

- `app/main.py` — FastAPI app, health routes, startup table creation, and router registration
- `app/core/config.py` — environment/database configuration
- `app/db/session.py` — SQLAlchemy engine and session dependency
- `app/api/v1/endpoints/` — API route implementations
- `app/models/` — SQLAlchemy database models
- `migrations/` — manual SQL migrations and migration notes
- `tests/` — automated backend tests
