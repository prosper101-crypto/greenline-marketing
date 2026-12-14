require("dotenv").config();
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
const DATA_FILE = path.join(__dirname, "greenline-data.json");
let data = { customers: [], enquiries: [], nextCustomerId: 1, nextEnquiryId: 1 };
try {
  if (fs.existsSync(DATA_FILE)) data = { ...data, ...JSON.parse(fs.readFileSync(DATA_FILE, "utf8")) };
} catch (error) {
  console.error("Could not read greenline-data.json. Please check that the file contains valid JSON.", error);
  process.exit(1);
}
function saveData() {
  const tempFile = DATA_FILE + ".tmp";
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tempFile, DATA_FILE);
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({limit:"30kb"}));
app.use(express.urlencoded({extended:false}));
app.use(session({
 secret: process.env.SESSION_SECRET || "development-only-change-me",
 resave:false, saveUninitialized:false,
 cookie:{ httpOnly:true, sameSite:"lax", secure:process.env.NODE_ENV==="production", maxAge:7*86400000 }
}));
app.use(express.static(path.join(__dirname,"public")));

const clean = v => String(v || "").trim();
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const customerSafe = row => ({id:row.id, firstName:row.first_name, surname:row.surname, email:row.email, dob:row.dob, phone:row.phone, country:row.country, createdAt:row.created_at});
function requireCustomer(req,res,next){ if(!req.session.customerId) return res.status(401).json({error:"Please sign in first."}); next(); }
function requireAdmin(req,res,next){ if(!req.session.isAdmin) return res.status(401).json({error:"Admin sign-in required."}); next(); }

app.post("/api/signup", async (req,res) => {
 const first=clean(req.body.firstName), surname=clean(req.body.surname), email=clean(req.body.email).toLowerCase();
 const dob=clean(req.body.dob), phone=clean(req.body.phone), country=clean(req.body.country), password=String(req.body.password||"");
 if(!first || !emailOk(email) || !dob || !phone || !country || password.length<8)
   return res.status(400).json({error:"Complete all required fields. Password must be at least 8 characters."});
 if(data.customers.some(c=>c.email===email)) return res.status(409).json({error:"An account with this email already exists."});
 try {
   const hash=await bcrypt.hash(password,12);
   const row={id:data.nextCustomerId++,first_name:first,surname,email,dob,phone,country,password_hash:hash,created_at:new Date().toISOString()};
   data.customers.push(row); saveData();
   req.session.customerId=row.id;
   res.json({message:"Account created successfully.",customer:customerSafe(row)});
 } catch(e) { res.status(500).json({error:"Could not create account."}); }
});
app.post("/api/signin", async (req,res) => {
 const email=clean(req.body.email).toLowerCase(), password=String(req.body.password||"");
 const row=data.customers.find(c=>c.email===email);
 if(!row || !(await bcrypt.compare(password,row.password_hash))) return res.status(401).json({error:"Email or password is incorrect."});
 req.session.customerId=row.id;
 res.json({message:"Welcome back.",customer:customerSafe(row)});
});
app.post("/api/signout",(req,res)=>{req.session.destroy(()=>res.json({message:"Signed out."}));});
app.get("/api/me",requireCustomer,(req,res)=>{const row=data.customers.find(c=>c.id===req.session.customerId); if(!row)return res.status(401).json({error:"Session expired."}); res.json({customer:customerSafe(row)});});
app.post("/api/enquiry",(req,res)=>{
 const name=clean(req.body.name), email=clean(req.body.email), message=clean(req.body.message);
 if(!name || !emailOk(email) || message.length<5) return res.status(400).json({error:"Please enter your name, valid email and message."});
 data.enquiries.push({id:data.nextEnquiryId++,name,email,message,created_at:new Date().toISOString()}); saveData();
 res.json({message:"Enquiry received. You can also contact us directly on WhatsApp."});
});

async function sendWhatsAppOtp(code){
 const token=process.env.WHATSAPP_TOKEN, phoneId=process.env.WHATSAPP_PHONE_NUMBER_ID, to=process.env.WHATSAPP_ADMIN_NUMBER;
 if(!token || !phoneId || !to) throw new Error("WhatsApp Business API is not configured. Add credentials to .env.");
 const response=await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`,{
  method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
  body:JSON.stringify({messaging_product:"whatsapp",to,type:"template",template:{name:process.env.WHATSAPP_TEMPLATE_NAME||"greenline_admin_otp",language:{code:process.env.WHATSAPP_TEMPLATE_LANGUAGE||"en"},components:[{type:"body",parameters:[{type:"text",text:code}]}]}})
 });
 if(!response.ok) throw new Error("WhatsApp could not send the verification code. Check your API credentials and approved template.");
}
app.post("/api/admin/request-code",async(req,res)=>{
 const email=clean(req.body.email).toLowerCase(), password=String(req.body.password||"");
 if(email!==clean(process.env.ADMIN_EMAIL).toLowerCase() || password!==String(process.env.ADMIN_PASSWORD||""))
   return res.status(401).json({error:"Admin email or password is incorrect."});
 const code=String(crypto.randomInt(100000,1000000));
 req.session.adminOtp={code,expires:Date.now()+5*60*1000};
 try { await sendWhatsAppOtp(code); res.json({message:"Verification code sent to the configured admin WhatsApp number."}); }
 catch(e){ delete req.session.adminOtp; res.status(503).json({error:e.message}); }
});
app.post("/api/admin/verify-code",(req,res)=>{
 const otp=req.session.adminOtp;
 if(!otp || Date.now()>otp.expires || clean(req.body.code)!==otp.code) return res.status(401).json({error:"The code is invalid or expired. Request a new one."});
 delete req.session.adminOtp; req.session.isAdmin=true; res.json({message:"Admin signed in."});
});
app.get("/api/admin/customers",requireAdmin,(req,res)=>res.json({customers:data.customers.slice().sort((a,b)=>b.id-a.id).map(customerSafe)}));
app.get("/api/admin/enquiries",requireAdmin,(req,res)=>res.json({enquiries:data.enquiries.slice().sort((a,b)=>b.id-a.id)}));
app.post("/api/admin/signout",(req,res)=>{req.session.isAdmin=false;res.json({message:"Admin signed out."});});

const port=Number(process.env.PORT)||3000;
app.listen(port,()=>console.log(`Greenline Marketing running at http://localhost:${port}`));
