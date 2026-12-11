# v6.0 preview — Firebase connection setup

This is a separate testing build; do not overwrite the v5.6.1 production deployment yet.
All application features and the original IndexedDB key remain local-first. Test using a different localhost port/origin and sample records. If testing on an existing origin, export JSON first. Do not run two versions or multiple editing tabs on one origin at once.

## Firebase Console (https://console.firebase.google.com/)
1. Create a project, for example TRAP-LOG-Sync, using a Google account. Analytics is not required. Keep Spark/no billing for the initial test.
2. In Authentication > Sign-in method, enable Google, and choose the project support email. Under Authentication > Settings > Authorized domains, allow the exact test hostname (e.g. localhost or 127.0.0.1) and the production hostname only when ready. Do not add a URL path. For GitHub Pages the hostname is himasakul85a2-cmd.github.io.
3. Create a Cloud Firestore database in production mode. Choose a suitable region before creation (location cannot normally be changed later). In the Rules tab, paste firestore.rules from this package, and publish. Do not use public/test-mode rules. These rules restrict each user's document to their own Firebase UID. The project administrators can access data via administrative access. For a private one-person project, restrict owner() further to your own UID after it is known, without posting your UID publicly.
4. Project settings > General > Your apps > Web app (</>) > register a web app. Copy the firebaseConfig object shown under SDK setup and configuration into firebase-config.js, replacing `null` only. No service-account JSON, private key, password, or OAuth secret is needed. The web configuration identifies the project and is not a password; Firestore rules protect the data.
5. Restart Live Server on a distinct test origin, hard reload, and open 履歴・データ > クラウド同期. Log in on the test PC and press the in-page first-sync consent button (同期を開始する). Test with sample data before syncing actual records.
6. On the second device, use the same Firebase project and same sign-in method/account. Google pop-up may not work in iPhone home-screen apps. The alternative email/password method requires enabling Email/Password in Firebase Authentication and creating a user in the console. Use that same account/method on both devices; do not assume accounts created separately using different methods have the same UID. Do not enter a Google account password into the email/password field; use the dedicated Firebase account password. The app does not offer public account creation.

## Behavior and restrictions
- Local writes continue if Firebase is unconfigured or network/authentication fails. The SDK is loaded dynamically only when configured and online. Local app assets, not remote auth SDK assets, are pre-cached.
- First connection asks for consent to merge the current local data with cloud data. The device is bound to that Firebase UID after consent. Signing out does not delete local records; a different UID is blocked from synchronizing the same local store. There is no account-switch/reset UI in this preview.
- Automatic synchronization: debounced after local saving (2.5 seconds), every 30 seconds while visible, on online/foreground events, plus manual sync. No background synchronization when closed. Offline changes are synchronized after the app is open and connectivity/authentication restored.
- Record IDs are used to reconcile changes. The common baseline is retained locally, and a Firestore transaction protects concurrent remote writes. If both sides changed the same item differently, the app stops and asks which side to use for those conflicting items. This includes editing vs deleting. The other, non-conflicting data are merged. Back up JSON before choosing. No device clock is used to pick the winner.
- The active record selection is device-specific. A nonempty record received from another device appears in history; empty drafts are not shared. Existing records retain their local relative order; cross-device exact round ordering on the same date is not guaranteed in this preview.
- A single JSON cloud document is used for the initial personal-use preview. The client checks a conservative 750,000 UTF-8 byte maximum, and stops sync rather than truncating data. Firestore itself limits documents to 1 MiB. Future large-data use should migrate to separate record documents. The existing local JSON backup remains available.
- Cloud edits are only applied after local save completion and when no editor/input has focus. If changes happen while a request is underway, the next sync reconciles them. A crash between cloud commit and local checkpoint can require conflict confirmation; no silent overwrite is attempted.
- Cloud sync is not a substitute for offline backups. Existing restore/overwrite operations can propagate changes and deletions after enabling cloud sync, so use carefully.

## Verification before release
Test unconfigured local operation, Google/alternative login, independent records, editing one record from the other device, same-ID conflict, trash and restore, permanent deletion, offline changes and reconnection, account isolation, logout, restart, JSON export and offline PWA launch. The 20 local logic tests and JavaScript parsing checks passed in the development environment; real Firebase, rules deployment, browser and iPhone integration have not been tested.

Only the application files (original nine plus cloud-sync.js, sync-core.js, sync-state.js, firebase-config.js) should eventually be uploaded to GitHub Pages. firestore.rules is for the Firebase Console; this SETUP.md is for local reference.

## v6.0.1 auth fix
First-sync consent is now an in-page action; no automatic window.confirm or sign-out on initial Google auth callback. The storage key and Firebase rules are unchanged.
