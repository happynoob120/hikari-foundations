const crypto = require("node:crypto");
const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");

admin.initializeApp();
const db = admin.firestore();
const bucket = admin.storage().bucket();
const EMAILJS_SERVICE_ID = defineSecret("EMAILJS_SERVICE_ID");
const EMAILJS_PUBLIC_KEY = defineSecret("EMAILJS_PUBLIC_KEY");
const EMAILJS_PRIVATE_KEY = defineSecret("EMAILJS_PRIVATE_KEY");
const EMAILJS_OWNER_TEMPLATE_ID = defineSecret("EMAILJS_OWNER_TEMPLATE_ID");
const EMAILJS_APPLICANT_TEMPLATE_ID = defineSecret("EMAILJS_APPLICANT_TEMPLATE_ID");
const EMAILJS_CONTACT_TEMPLATE_ID = defineSecret("EMAILJS_CONTACT_TEMPLATE_ID");
const SITE_BASE_URL = defineSecret("SITE_BASE_URL");
const secrets = [EMAILJS_SERVICE_ID, EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY, EMAILJS_OWNER_TEMPLATE_ID, EMAILJS_APPLICANT_TEMPLATE_ID, EMAILJS_CONTACT_TEMPLATE_ID, SITE_BASE_URL];
const OWNER_EMAIL = "darsh.10.mishra@gmail.com";
const MAX_PDF_BYTES = 5 * 1024 * 1024;
const APP_COLLECTIONS = { volunteer:"volunteer_applications", representative:"country_representative_applications" };
const VOLUNTEER_FIELDS = ["full_name","email","phone","country","city","date_of_birth","occupation","skills","previous_volunteering","languages","weekly_availability","participation_mode","motivation","contribution","linkedin","portfolio","guardian_name","guardian_email"];
const REP_FIELDS = ["full_name","email","phone","country","city_region","date_of_birth","occupation","background","languages","leadership_experience","community_experience","social_profiles","linkedin","motivation","proposed_initiatives","team_building","community_challenges","weekly_availability","documentation_willingness","institution_collaboration","guardian_name","guardian_email"];
const INTERESTS = ["Humanitarian assistance","Youth empowerment","Education","Environmental initiatives","Community development","Research and documentation","Social media and communications","International relations","Event coordination","Other"];

function cleanString(value, field, max = 4000) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new HttpsError("invalid-argument", `Invalid ${field}.`);
  const normalized = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (normalized.length > max) throw new HttpsError("invalid-argument", `${field} is too long.`);
  return normalized;
}
function cleanUrl(value, field) {
  const v = cleanString(value, field, 500);
  if (!v) return "";
  let url;
  try { url = new URL(v); } catch { throw new HttpsError("invalid-argument", `${field} must be a valid URL.`); }
  if (!["https:","http:"].includes(url.protocol)) throw new HttpsError("invalid-argument", `${field} must use HTTP or HTTPS.`);
  return url.toString();
}
function validateApplication(kind, raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new HttpsError("invalid-argument", "Application details are required.");
  const allowed = kind === "volunteer" ? VOLUNTEER_FIELDS : REP_FIELDS;
  const v = {};
  for (const key of allowed) {
    const value = cleanString(raw[key], key, ["motivation","contribution","background","leadership_experience","community_experience","social_profiles","proposed_initiatives","team_building","community_challenges","institution_collaboration","skills","previous_volunteering"].includes(key) ? 4000 : 500);
    if (value) v[key] = value;
  }
  for (const key of ["full_name","email","phone","country","date_of_birth","occupation"]) if (!v[key]) throw new HttpsError("invalid-argument", `${key.replaceAll("_"," ")} is required.`);
  if (kind === "volunteer" && (!v.city || !v.skills || !v.motivation || !v.contribution || !v.weekly_availability || !v.participation_mode)) throw new HttpsError("invalid-argument", "Complete all required volunteer application fields.");
  if (kind === "representative" && (!v.city_region || !v.background || !v.languages || !v.leadership_experience || !v.community_experience || !v.motivation || !v.proposed_initiatives || !v.team_building || !v.community_challenges || !v.weekly_availability || !v.documentation_willingness || !v.institution_collaboration)) throw new HttpsError("invalid-argument", "Complete all required representative application fields.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) throw new HttpsError("invalid-argument", "Enter a valid email address.");
  v.email = v.email.toLowerCase();
  v.phone = v.phone.replace(/[\s()-]/g, "");
  if (!/^\+[1-9]\d{6,14}$/.test(v.phone)) throw new HttpsError("invalid-argument", "Enter a phone number with its international country code.");
  if (v.linkedin) v.linkedin = cleanUrl(v.linkedin,"LinkedIn profile");
  if (v.portfolio) v.portfolio = cleanUrl(v.portfolio,"Portfolio link");
  if (kind === "volunteer") {
    const allowedOccupations = ["Student","Working professional","Entrepreneur","Other"];
    const modes = ["Remote","In-person","Both"];
    if (!allowedOccupations.includes(v.occupation) || !modes.includes(v.participation_mode)) throw new HttpsError("invalid-argument", "Choose a valid occupation and participation mode.");
  }
  if (kind === "representative" && !["Yes","No"].includes(v.documentation_willingness)) throw new HttpsError("invalid-argument", "Choose whether you can coordinate documentation.");
  if (kind === "volunteer") {
    if (!Array.isArray(raw.interests) || !raw.interests.length || raw.interests.some(x => !INTERESTS.includes(x))) throw new HttpsError("invalid-argument", "Select at least one valid area of interest.");
    v.interests = [...new Set(raw.interests)];
  }
  const age = ageFromDate(v.date_of_birth);
  if (age < 0 || age > 120) throw new HttpsError("invalid-argument", "Enter a valid date of birth.");
  const under18 = age < 18;
  if (under18 && (raw.guardianConsent !== true || !v.guardian_name || !v.guardian_email)) throw new HttpsError("failed-precondition", "Parent or guardian consent is required for applicants under 18.");
  if (!raw.privacyConsent) throw new HttpsError("failed-precondition", "Privacy consent is required.");
  if (kind === "representative" && !raw.representativeDeclaration) throw new HttpsError("failed-precondition", "The representative application declaration is required.");
  return { values:v, under18, guardianConsent:raw.guardianConsent === true };
}
function ageFromDate(value) {
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.valueOf()) || d.toISOString().slice(0,10) !== value) return -1;
  const now = new Date(); let age = now.getUTCFullYear() - d.getUTCFullYear();
  if (now.getUTCMonth() < d.getUTCMonth() || (now.getUTCMonth() === d.getUTCMonth() && now.getUTCDate() < d.getUTCDate())) age--;
  return age;
}
function hash(value) { return crypto.createHash("sha256").update(value).digest("hex"); }
function requestIp(request) { return request.rawRequest.ip || request.rawRequest.headers["x-forwarded-for"]?.split(",")[0]?.trim() || "unknown"; }
async function reserveRateLimits(tx, id, kind, email, ip) {
  const now = Date.now(); const day = new Date(now).toISOString().slice(0,10);
  const ipRef = db.collection("_rate_limits").doc(`ip-${hash(`${ip}|${day}`)}`);
  const emailRef = db.collection("_rate_limits").doc(`email-${hash(`${email}|${kind}|${day}`)}`);
  const ipSnap = await tx.get(ipRef);
  const emailSnap = await tx.get(emailRef);
  const ipCount = ipSnap.exists ? ipSnap.data().count : 0;
  const emailCount = emailSnap.exists ? emailSnap.data().count : 0;
  const ipLimit = kind === "contact" ? 8 : 6;
  const emailLimit = kind === "contact" ? 6 : 3;
  if (ipCount >= ipLimit || emailCount >= emailLimit) throw new HttpsError("resource-exhausted", "Too many submissions. Please try again later.");
  const expiresAt = admin.firestore.Timestamp.fromDate(new Date(now + 1000*60*60*24*35));
  tx.set(ipRef,{count:ipCount+1,expiresAt}); tx.set(emailRef,{count:emailCount+1,expiresAt});
}
async function sendEmail(templateId, params) {
  const response = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
    method:"POST", headers:{"Content-Type":"application/json"},
    body:JSON.stringify({service_id:EMAILJS_SERVICE_ID.value(),template_id:templateId,user_id:EMAILJS_PUBLIC_KEY.value(),accessToken:EMAILJS_PRIVATE_KEY.value(),template_params:params}),
    signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`EmailJS returned ${response.status}`);
}
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
async function dispatchEmails(ownerTemplate, applicantTemplate, ownerParams, applicantParams) {
  let owner=false, applicant=false;
  try { await sendEmail(ownerTemplate,ownerParams); owner=true; } catch (e) { console.error("Owner notification failed",e.message); }
  await wait(1100); // EmailJS documents a one-request-per-second send limit.
  try { await sendEmail(applicantTemplate,applicantParams); applicant=true; } catch (e) { console.error("Applicant acknowledgement failed",e.message); }
  return owner && applicant;
}
async function verifyAttachments(applicationId, attachments) {
  if (!Array.isArray(attachments) || attachments.length > 2) throw new HttpsError("invalid-argument", "Invalid document attachments.");
  const found=[]; const fields=new Set();
  for (const a of attachments) {
    if (!a || !["cv","supporting_documents"].includes(a.field) || fields.has(a.field) || a.path !== `application-uploads/${applicationId}/${a.field}.pdf`) throw new HttpsError("invalid-argument", "Invalid document attachment path.");
    fields.add(a.field);
    const [metadata] = await bucket.file(a.path).getMetadata();
    const size=Number(metadata.size||0);
    if (metadata.contentType !== "application/pdf" || size <= 0 || size > MAX_PDF_BYTES) throw new HttpsError("invalid-argument", "Attachments must be PDFs up to 5 MB.");
    found.push({field:a.field,path:a.path,name:cleanString(a.name,"filename",160)});
  }
  return found;
}
function appCheckOptions() { return {region:"asia-south1",enforceAppCheck:true,memory:"256MiB",timeoutSeconds:60,secrets}; }

exports.submitApplication = onCall(appCheckOptions(), async request => {
  const data=request.data||{};
  if (data.website) throw new HttpsError("invalid-argument","Invalid submission.");
  const kind=data.kind;
  if (!Object.hasOwn(APP_COLLECTIONS,kind)) throw new HttpsError("invalid-argument","Invalid application type.");
  const id=cleanString(data.applicationId,"application ID",40);
  if (!/^[A-Za-z0-9_-]{15,40}$/.test(id)) throw new HttpsError("invalid-argument","Invalid application reference.");
  const {values,under18,guardianConsent}=validateApplication(kind,data.application);
  const attachments=await verifyAttachments(id,data.attachments||[]);
  const collection=APP_COLLECTIONS[kind]; const ref=db.collection(collection).doc(id);
  const createdAt=admin.firestore.FieldValue.serverTimestamp(); const submittedAt=new Date().toISOString();
  const doc={...values,application_type:kind,application_status:"Received",representative_declaration:kind==="representative"&&data.representativeDeclaration===true,under_18:under18,guardian_consent:guardianConsent,privacy_consent:data.privacyConsent===true,createdAt,created_at_iso:submittedAt,attachmentPaths:attachments,notification_status:"pending"};
  await db.runTransaction(async tx=>{await reserveRateLimits(tx,id,kind,values.email,requestIp(request));tx.create(ref,doc);});
  const stamp=new Date(submittedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
  const appType=kind==="representative"?"Country Representative":"Volunteer";
  const siteUrl=SITE_BASE_URL.value().replace(/\/$/,"");
  const common={application_type:appType,application_id:id,submission_date:stamp,applicant_name:values.full_name,applicant_email:values.email,applicant_country:values.country,admin_url:`${siteUrl}/admin`,to_email:OWNER_EMAIL,reply_to:values.email};
  const mailed=await dispatchEmails(EMAILJS_OWNER_TEMPLATE_ID.value(),EMAILJS_APPLICANT_TEMPLATE_ID.value(),common,{...common,to_email:values.email,reply_to:OWNER_EMAIL});
  await ref.update({notification_status:mailed?"sent":"pending"});
  return {applicationId:id,emailNotificationsSent:mailed};
});

exports.submitContactMessage = onCall(appCheckOptions(), async request => {
  const data=request.data||{};
  if (data.website) throw new HttpsError("invalid-argument","Invalid message.");
  const kind=data.kind;
  if (!["contact","support"].includes(kind)) throw new HttpsError("invalid-argument","Invalid message type.");
  const raw=data.contact||{};
  const contact={full_name:cleanString(raw.full_name,"name",160),email:cleanString(raw.email,"email",254).toLowerCase(),subject:cleanString(raw.subject,"subject",160),message:cleanString(raw.message,"message",4000)};
  if (!contact.full_name||!contact.subject||contact.message.length<10||!/^([^\s@]+)@([^\s@]+\.[^\s@]+)$/.test(contact.email)) throw new HttpsError("invalid-argument","Complete the message form with a valid email address.");
  const ref=db.collection("contact_messages").doc(); const submittedAt=new Date().toISOString();
  await db.runTransaction(async tx=>{await reserveRateLimits(tx,ref.id,"contact",contact.email,requestIp(request));tx.create(ref,{...contact,message_type:kind,status:"Received",createdAt:admin.firestore.FieldValue.serverTimestamp(),created_at_iso:submittedAt,notification_status:"pending"});});
  let sent=false;
  try { await sendEmail(EMAILJS_CONTACT_TEMPLATE_ID.value(),{to_email:OWNER_EMAIL,reply_to:contact.email,contact_name:contact.full_name,contact_email:contact.email,subject:contact.subject,message:contact.message,message_type:kind,message_id:ref.id});sent=true; } catch(e) { console.error("Contact notification failed",e.message); }
  await ref.update({notification_status:sent?"sent":"pending"});
  return {messageId:ref.id,emailSent:sent};
});
