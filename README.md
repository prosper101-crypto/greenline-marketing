# Greenline Marketing website

A Node.js website with customer registration/sign-in, enquiries, and an admin dashboard. PostgreSQL stores customer and enquiry records; PostgreSQL-backed sessions keep logins persistent across restarts.

## Requirements
- Node.js 20 or newer
- PostgreSQL database (Neon is supported)

## Run locally on Windows
1. Copy `.env.example` to `.env`.
2. Put your PostgreSQL connection string in `DATABASE_URL`. Keep `.env` private and never commit it.
3. Set a random `SESSION_SECRET` (at least 32 characters), plus a strong `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
4. Run `npm.cmd install` then `npm.cmd start`.
5. Open http://localhost:3000 and check http://localhost:3000/api/health.

## Database
The app expects `customers`, `enquiries`, and `session` tables in the configured database. Customer passwords are hashed with bcrypt. The `admin_accounts` table is reserved; current admin credentials are configured with environment variables.

## Admin access
Open `/#admin`. Admin login requires `ADMIN_EMAIL` and `ADMIN_PASSWORD`, followed by WhatsApp Business Cloud API OTP delivery. A personal WhatsApp account cannot send Cloud API template messages. Configure an approved template and the WhatsApp environment variables.

## Production
Use HTTPS, strong unique secrets, backups, CSRF protection, email verification, password recovery, privacy/terms notices, and monitoring before collecting real customer data. Store credentials only in hosting environment settings. Never commit `.env`, database connection strings, or customer data.
