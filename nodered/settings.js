// Minimal Node-RED settings for the RoseGuard gateway.
// Run from this folder:  npm install && npm start
//   editor     -> http://localhost:1880/
//   dashboard  -> http://localhost:1880/dashboard/roseguard
//   ingest     -> POST http://localhost:1880/roseguard
module.exports = {
  uiPort: process.env.PORT || 1880,
  flowFile: 'flows.json',
  flowFilePretty: true,
  credentialSecret: process.env.NODE_RED_CREDENTIAL_SECRET || false,
  logging: { console: { level: 'info', metrics: false, audit: false } },
  editorTheme: { projects: { enabled: false } },
}
