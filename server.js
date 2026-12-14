require("dotenv").config();
const express = require("express");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const helmet = require("helmet");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const path = require("path");

const app = express();
const isProduction = process.env.NODE_ENV === "production";
if (isProduction && (!process.env.DATABASE_URL || !process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  console.error("Production requires DATABASE_URL and a SESSION_SECRET of at least 32 characters.");
  process.exit(1);
}
if (isProduction) app.set("trust proxy", 1);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
pool.on("error", error => console.error("Unexpected PostgreSQL pool error:", error));

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "30kb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  store: new PgSession({ pool, tableName: "session", createTableIfMissing: false }),
  name: "greenline.sid",
  secret: process.env.SESSION_SECRET || "local-development-secret-change-this",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: isProduction, maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, "public")));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many attempts. Please wait 15 minutes and try again." } });
const clean = value => String(value || "").trim();
const emailOk = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const customerSafe = row => ({ id: row.id, firstName: row.first_name, surname: row.surname, email: row.email, dob: row.dob, phone: row.phone, country: row.country, createdAt: row.created_at });
function requireCustomer(req, res, next) { if (!req.session.customerId) return res.status(401).json({ error: "Please sign in first." }); next(); }
function requireAdmin(req, res, next) { if (!req.session.isAdmin) return res.status(401).json({ error: "Admin sign-in required." }); next(); }
function regenerateSession(req) { return new Promise((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve())); }

app.get("/api/health", async (req, res) => {
  try { await pool.query("SELECT 1"); res.json({ status: "ok", database: "connected" }); }
  catch (error) { console.error("Health check failed:", error); res.status(503).json({ status: "error", database: "unavailable" }); }
});

app.post("/api/signup", authLimiter, async (req, res) => {
  const first = clean(req.body.firstName), surname = clean(req.body.surname) || null;
  const email = clean(req.body.email).toLowerCase(), dob = clean(req.body.dob);
  const phone = clean(req.body.phone), country = clean(req.body.country), password = String(req.body.password || "");
  if (!first || !emailOk(email) || !dob || !phone || !country || password.length < 8) return res.status(400).json({ error: "Complete all required fields. Password must be at least 8 characters." });
  try {
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query("INSERT INTO customers (first_name, surname, email, dob, phone, country, password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, first_name, surname, email, dob, phone, country, created_at", [first, surname, email, dob, phone, country, hash]);
    const row = result.rows[0];
    await regenerateSession(req); req.session.customerId = row.id;
    res.status(201).json({ message: "Account created successfully.", customer: customerSafe(row) });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
    console.error("Signup error:", error); res.status(500).json({ error: "Could not create account. Please try again." });
  }
});

app.post("/api/signin", authLimiter, async (req, res) => {
  const email = clean(req.body.email).toLowerCase(), password = String(req.body.password || "");
  try {
    const result = await pool.query("SELECT * FROM customers WHERE LOWER(email) = LOWER($1) LIMIT 1", [email]);
    const row = result.rows[0];
    if (!row || !(await bcrypt.compare(password, row.password_hash))) return res.status(401).json({ error: "Email or password is incorrect." });
    await regenerateSession(req); req.session.customerId = row.id;
    res.json({ message: "Welcome back.", customer: customerSafe(row) });
  } catch (error) { console.error("Signin error:", error); res.status(500).json({ error: "Could not sign in. Please try again." }); }
});

app.post("/api/signout", (req, res) => {
  req.session.destroy(error => { if (error) return res.status(500).json({ error: "Could not sign out." }); res.clearCookie("greenline.sid", { httpOnly: true, sameSite: "lax", secure: isProduction }); res.json({ message: "Signed out." }); });
});

app.get("/api/me", requireCustomer, async (req, res) => {
  try {
    const result = await pool.query("SELECT id, first_name, surname, email, dob, phone, country, created_at FROM customers WHERE id = $1", [req.session.customerId]);
    if (!result.rows[0]) return res.status(401).json({ error: "Session expired." });
    res.json({ customer: customerSafe(result.rows[0]) });
  } catch (error) { console.error("Profile error:", error); res.status(500).json({ error: "Could not load your profile." }); }
});

app.post("/api/enquiry", async (req, res) => {
  const name = clean(req.body.name), email = clean(req.body.email).toLowerCase(), message = clean(req.body.message);
  if (!name || !emailOk(email) || message.length < 5) return res.status(400).json({ error: "Please enter your name, valid email and message." });
  try { await pool.query("INSERT INTO enquiries (name, email, message) VALUES ($1,$2,$3)", [name, email, message]); res.status(201).json({ message: "Enquiry received. You can also contact us directly on WhatsApp." }); }
  catch (error) { console.error("Enquiry error:", error); res.status(500).json({ error: "Could not save your enquiry. Please try again." }); }
});

async function sendWhatsAppOtp(code) {
  const token = process.env.WHATSAPP_TOKEN, phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID, to = process.env.WHATSAPP_ADMIN_NUMBER;
  if (!token || !phoneId || !to) throw new Error("WhatsApp Business API is not configured. Add its credentials in your hosting environment settings.");
  const response = await fetch("https://graph.facebook.com/v21.0/" + phoneId + "/messages", {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "template", template: { name: process.env.WHATSAPP_TEMPLATE_NAME || "greenline_admin_otp", language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "en" }, components: [{ type: "body", parameters: [{ type: "text", text: code }] }] } })
  });
  if (!response.ok) { console.error("WhatsApp API response:", await response.text()); throw new Error("WhatsApp could not send the verification code. Check the API credentials and approved template."); }
}

app.post("/api/admin/request-code", authLimiter, async (req, res) => {
  const email = clean(req.body.email).toLowerCase(), password = String(req.body.password || "");
  const configuredEmail = clean(process.env.ADMIN_EMAIL).toLowerCase(), configuredPassword = String(process.env.ADMIN_PASSWORD || "");
  if (!configuredEmail || !configuredPassword || email !== configuredEmail || password !== configuredPassword) return res.status(401).json({ error: "Admin email or password is incorrect." });
  const code = String(crypto.randomInt(100000, 1000000)); req.session.adminOtp = { code, expires: Date.now() + 5 * 60 * 1000 };
  try { await sendWhatsAppOtp(code); res.json({ message: "Verification code sent to the configured admin WhatsApp number." }); }
  catch (error) { delete req.session.adminOtp; res.status(503).json({ error: error.message }); }
});

app.post("/api/admin/verify-code", authLimiter, async (req, res) => {
  const otp = req.session.adminOtp;
  if (!otp || Date.now() > otp.expires || clean(req.body.code) !== otp.code) return res.status(401).json({ error: "The code is invalid or expired. Request a new one." });
  try { await regenerateSession(req); req.session.isAdmin = true; res.json({ message: "Admin signed in." }); }
  catch (error) { console.error("Admin session error:", error); res.status(500).json({ error: "Could not complete admin sign-in." }); }
});

app.get("/api/admin/customers", requireAdmin, async (req, res) => {
  try { const result = await pool.query("SELECT id, first_name, surname, email, dob, phone, country, created_at FROM customers ORDER BY id DESC"); res.json({ customers: result.rows.map(customerSafe) }); }
  catch (error) { console.error("Admin customers error:", error); res.status(500).json({ error: "Could not load customers." }); }
});
app.get("/api/admin/enquiries", requireAdmin, async (req, res) => {
  try { const result = await pool.query("SELECT id, name, email, message, created_at FROM enquiries ORDER BY id DESC"); res.json({ enquiries: result.rows }); }
  catch (error) { console.error("Admin enquiries error:", error); res.status(500).json({ error: "Could not load enquiries." }); }
});
app.post("/api/admin/signout", (req, res) => {
  req.session.destroy(error => { if (error) return res.status(500).json({ error: "Could not sign out." }); res.clearCookie("greenline.sid", { httpOnly: true, sameSite: "lax", secure: isProduction }); res.json({ message: "Admin signed out." }); });
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, "0.0.0.0", () => console.log("Greenline Marketing listening on port " + port));
async function shutdown() { server.close(async () => { await pool.end(); process.exit(0); }); }
process.on("SIGTERM", shutdown); process.on("SIGINT", shutdown);
