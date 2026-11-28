/* Firebase web configuration is public by design. Restrict the project with
   Firestore/Storage Rules, App Check and authorized domains. */
window.HIKARI_CONFIG = {
  siteUrl: "",
  firebase: {
    apiKey: "",
    authDomain: "",
    projectId: "",
    storageBucket: "",
    appId: "",
    measurementId: ""
  },
  appCheckSiteKey: ""
};
