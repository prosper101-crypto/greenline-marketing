# Greenline Marketing website

A responsive Node.js website with marketing pages, customer registration/sign-in, enquiry storage, and a protected admin dashboard.

## Requirements
- Node.js 20 or newer (includes npm; tested design avoids native database compilation)
- Internet connection for the initial package installation

## Run on Windows
1. Install Node.js LTS from https://nodejs.org/.
2. Extract this ZIP to a folder you can find, for example `C:\Users\YourName\Desktop\greenline-marketing`.
3. Open that folder in File Explorer. Click the address bar, type `powershell`, and press Enter.
4. Run:

```powershell
Copy-Item .env.example .env
notepad .env
```

5. In `.env`, change `SESSION_SECRET` to a long random value. Set a strong `ADMIN_PASSWORD` with at least 12 characters. Save and close Notepad.
6. In the same PowerShell window run:

```powershell
npm.cmd install
npm.cmd start
```

7. Open http://localhost:3000 in your browser. Keep the PowerShell window open while using the site.

## Customer accounts
Customers can create accounts and sign in from the account section. Passwords are hashed before being stored. Customer details and enquiries are stored locally in `greenline-data.json` in the project folder. This version does not use SQLite or native database modules, so it avoids the Python/Visual Studio build problem on newer Node.js versions. Keep this file private and back it up securely.

## Admin access
Open http://localhost:3000/#admin. Enter `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`. The admin verification code is sent using Meta WhatsApp Business Cloud API.

To enable WhatsApp verification, configure all of these in `.env`:
- `WHATSAPP_TOKEN`: Meta permanent/system-user access token
- `WHATSAPP_PHONE_NUMBER_ID`: WhatsApp Business sender phone-number ID
- `WHATSAPP_ADMIN_NUMBER`: admin's WhatsApp number in international digits, without `+`
- `WHATSAPP_TEMPLATE_NAME`: approved WhatsApp template (default `greenline_admin_otp`)
- `WHATSAPP_TEMPLATE_LANGUAGE`: approved template language code (default `en`)

The approved template must contain one body text parameter for the code. A normal personal WhatsApp account cannot send Cloud API template messages. Until the Cloud API is configured, admin OTP requests will show a setup error; customer accounts and the public website still work.

## Before going live
This is a starter implementation. Before collecting real customer information, deploy behind HTTPS, configure secure environment variables, add a privacy notice and terms that match your business, test on your hosting provider, and arrange secure backups and account recovery. The sample service descriptions are placeholders—edit them to reflect the services you actually provide. Add rate limiting, CSRF protection, email verification, password reset, and customer data export/deletion workflows before production use.

## Notes
- The WhatsApp contact link is set to `+234 911 478 7082` based on the number provided.
- The enquiry form stores the enquiry in the local database. The WhatsApp button opens a direct chat.
- Do not upload `.env` or `greenline.sqlite` to a public repository.


## Data storage note
The app creates `greenline-data.json` automatically when the first customer registers or enquiry is submitted. Do not delete this file if you want to keep customer records. The Express session store is in memory, so customers may need to sign in again after the server restarts.
