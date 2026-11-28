// Run only from a trusted administrator machine with GOOGLE_APPLICATION_CREDENTIALS set.
// Create the account in Firebase Authentication first, then grant the admin custom claim.
const admin = require("firebase-admin");
const email = process.argv[2]?.trim().toLowerCase();
if (!email || !email.includes("@")) {
  console.error("Usage: node functions/grant-admin.js administrator@example.com");
  process.exit(1);
}
admin.initializeApp();
(async () => {
  const user = await admin.auth().getUserByEmail(email);
  await admin.auth().setCustomUserClaims(user.uid, { ...(user.customClaims || {}), admin: true });
  console.log(`Granted Hikari administrator access to ${email}. Have them sign out and back in.`);
  await admin.app().delete();
})().catch(error => { console.error(error.message); process.exit(1); });
