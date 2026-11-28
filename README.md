# Hikari Foundations — The Living Atlas

A responsive, editorial website for Hikari Foundations. The supplied logo and photographs are embedded from the provided development brief and used as documentary assets. The homepage follows the Living Atlas sequence; `/about/founder` is a dedicated founder story with a pinned portrait and a scroll-linked gold line.

## Site routes

- `/` — Atlas reveal, chapter stories, impact, leadership, participation, contact.
- `/about` and `/about/founder` — organisation and founder.
- `/impact`, `/leadership`, `/chapters`, `/chapters/india`, `/chapters/bangladesh`, `/chapters/indonesia`.
- `/volunteer`, `/country-representative`, `/contact`, `/support`, `/privacy-policy`, `/terms`.
- `/admin` — Firebase Authentication sign-in; application access requires the `admin: true` custom claim.

The support page is an enquiry only. It does not collect payments or imply charitable status; the source brief did not include verified payment instructions or charitable registration. Images, project copy, people and impact figures are kept in replaceable project files. The four impact values are centralised in `src/main.js` under `IMPACT_METRICS` and remain identified as owner-supplied figures.

## Local preview

The frontend is static; `scripts/build-preview.mjs` assembles its deployable bundle. Run `node scripts/build-preview.mjs`, then serve `public-preview/` with Firebase Hosting's local emulator or a static server configured to rewrite unknown paths to `index.html`. Firebase Hosting also serves only this public bundle; server-side function code and original PNG sources are kept outside its root. Firebase's modular browser SDK and GSAP are loaded from their official/CDN hosts; a network connection is needed for Firebase-backed features and the full scroll choreography. With blank Firebase settings, the page explains that submission is unavailable and does not display a fake receipt.

For Firebase Hosting:

```powershell
npm install --global firebase-tools
firebase login
firebase use --add
npm --prefix functions install
node scripts/build-preview.mjs
firebase emulators:start --only hosting,functions,firestore,auth,storage
```

## Firebase project setup

1. Create a Firebase project and register a web app. Enable Firestore, Cloud Storage, Firebase Authentication (Email/Password for administrators only), Cloud Functions and App Check.
2. Add the Firebase web app's `apiKey`, `authDomain`, `projectId`, `storageBucket`, and `appId` to `firebase-config.js`. Set `siteUrl` to the final HTTPS site URL. Set `appCheckSiteKey` to a reCAPTCHA v3 site key registered in Firebase App Check.
3. Deploy `firestore.rules` and `storage.rules`. The callable functions use the Admin SDK to write submissions; the browser cannot read or write application data. Authenticated users also need the `admin: true` custom claim to read applications or private files.
4. In Firebase App Check, enforce App Check for Cloud Functions, Firestore and Cloud Storage after the reCAPTCHA v3 site key is configured. Keep local emulator configuration separate from production.
5. Configure an EmailJS service and three templates: owner application notification, applicant acknowledgement and contact/support notification. The owner template should use `{{to_email}}` as the recipient. Configure the templates with the variables shown below. The function always sets the owner recipient to `darsh.10.mishra@gmail.com`; applicants only receive the acknowledgement template.
6. Set Cloud Functions secrets (the CLI prompts for each value):

```powershell
firebase functions:secrets:set EMAILJS_SERVICE_ID
firebase functions:secrets:set EMAILJS_PUBLIC_KEY
firebase functions:secrets:set EMAILJS_PRIVATE_KEY
firebase functions:secrets:set EMAILJS_OWNER_TEMPLATE_ID
firebase functions:secrets:set EMAILJS_APPLICANT_TEMPLATE_ID
firebase functions:secrets:set EMAILJS_CONTACT_TEMPLATE_ID
firebase functions:secrets:set SITE_BASE_URL
```

`SITE_BASE_URL` is the production HTTPS origin; the function adds `/admin` to produce the authenticated review link. EmailJS credentials stay in Secret Manager and are never shipped to the browser.

Application email template variables: `to_email`, `reply_to`, `application_type`, `application_id`, `submission_date`, `applicant_name`, `applicant_email`, `applicant_country`, `admin_url`. Set the owner notification subject to `New Hikari Foundations — {{application_type}} Application`; the `application_type` value is `Volunteer` or `Country Representative`. Contact template variables: `to_email`, `reply_to`, `contact_name`, `contact_email`, `subject`, `message`, `message_type`, `message_id`.

7. Deploy the backend and rules, then Hosting:

```powershell
firebase deploy --only functions,firestore:rules,storage
firebase deploy --only hosting
```

8. Create administrator user accounts in Firebase Authentication. Grant the custom claim from a trusted machine with the service-account credentials supplied through `GOOGLE_APPLICATION_CREDENTIALS`:

```powershell
npm --prefix functions install
$env:GOOGLE_APPLICATION_CREDENTIALS = 'C:\secure\firebase-admin-service-account.json'
node functions/grant-admin.js admin@example.com
```

Do not put a service-account JSON file in the site workspace or deploy it. The administrator must sign out and in again after the claim is added so Firebase refreshes the ID token.

9. Generate the sitemap after the permanent domain is known:

```powershell
node scripts/generate-sitemap.mjs https://your-production-domain
```

The script writes `public/sitemap.xml` and adds its URL to `public/robots.txt`.

## Data handling and operations

- `submitApplication` and `submitContactMessage` are callable Cloud Functions with enforced App Check, allow-listed/sanitised fields, age and consent checks, document MIME/type/size validation, and server-side IP/email submission limits.
- Application records are written to `volunteer_applications` and `country_representative_applications`; contact and support messages are in `contact_messages`. Administrator notes use private `admin_notes` subcollections. `_rate_limits` holds hashed IP/email keys and should have a Firestore TTL policy on `expiresAt` (35 days).
- Applicant attachments are uploaded to `application-uploads/{applicationId}/` before the callable submission. Only 5 MB PDFs are accepted. The storage object remains private to administrators. A rejected request after upload may leave an orphan object; periodically remove unlinked objects using a trusted admin process.
- A receipt is shown only after Firebase confirms the write. If EmailJS fails, the receipt says that email delivery could not be confirmed. Owner and applicant emails are sent separately. The function waits between EmailJS sends to respect its published send rate limit.
- Hikari has not provided a data-retention period. The privacy page describes how applicants can request access, correction or deletion at the published email address; set and document the retention schedule before production.
- Do not add public read access to application collections, rate-limit documents, notes or attachment storage. Keep App Check enforced, review Firebase Auth accounts, and rotate EmailJS/Firebase credentials if exposed.

## Content and asset updates

Replace the source images under `public/images/` while preserving the filenames or update references in `src/main.js`. The supplied Bangladesh chapter set has three activity photos; the Indonesia materials have two project images, so the third activity uses a labelled placeholder. Representative and founder roles, chapter wording and metrics are centrally maintained in `src/main.js`.

## Production configuration boundary

Firebase project values, EmailJS service/template IDs, a real deployment domain, App Check configuration and authorised administrator accounts were not included in the supplied files. Therefore real database storage, uploads, email notifications and administrator access remain disabled until the steps above are completed. Do not describe the website as production-ready until deployment configuration and live acceptance checks are complete.
