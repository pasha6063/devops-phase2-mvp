# Database migrations (manual)

RentIQ does not use a migration tool (such as Alembic) in this MVP.
On startup the backend runs `Base.metadata.create_all()`, which **creates
missing tables** but **does not add new columns to tables that already exist**.

| Database | What to do |
|---|---|
| New / empty database (e.g. a fresh Docker/Kubernetes MySQL volume) | Nothing — all tables and columns are created automatically. |
| Existing database created before a migration below | Run the listed SQL files, in order, once. |

Always back up first, e.g. `mysqldump -u <user> -p rentiq_db > backup.sql`.

| File | Change | Required for |
|---|---|---|
| `001_add_token_version.sql` | Adds `users.token_version INT NOT NULL DEFAULT 0` | Session invalidation after password change. Without it the backend fails with "Unknown column 'users.token_version'". |

None of these migrations delete or reset existing records.
