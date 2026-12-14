# Greenline Marketing website

A responsive Node.js website with marketing pages, customer registration/sign-in, enquiry storage, and a protected admin dashboard.

## Requirements
- Node.js 20 or newer
- Internet connection for initial package installation

## Run on Windows
1. Copy `.env.example` to `.env` and edit the values. Set a long random `SESSION_SECRET` and a strong unique `ADMIN_PASSWORD`.
2. Run `npm.cmd install` then `npm.cmd start`.
3. Open http://localhost:3000.

## Customer accounts
Passwords are hashed before storage. Customer details and enquiries are stored locally in `greenline-data.json`. Keep this file private and back it up securely. This JSON-file storage is for local testing and is not suitable for a multi-instance production deployment.

## Admin access
Open `/#admin`. WhatsApp verification requires Meta WhatsApp Business Cloud API credentials and an approved template. A personal WhatsApp account cannot send Cloud API template messages.

## Before going live
This is a starter implementation. Do not collect real customer information until production storage is configured with a persistent database, secure session storage, HTTPS, backups, rate limiting, CSRF protection, email verification, password recovery, and privacy/terms notices. Configure all secrets as hosting environment variables; never commit `.env` or customer data. Sample service descriptions are placeholders and should be edited to reflect your actual services.

The WhatsApp contact link is set to +234 911 478 7082.
