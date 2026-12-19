# Finance Dashboard Pro

A static finance dashboard with Firebase Authentication, Cloud Firestore, portfolio tracking, savings goals and a Gemini-powered assistant.

## Firebase setup

The repository includes `firebase.json`, `.firebaserc` and `firestore.rules`.

The rules are designed for the data paths currently used by the app:

- `users/{uid}` — dashboard transactions, budgets and investments
- `users/{uid}/transactions/{transactionId}` — portfolio ledger
- `extras/{uid}` — savings goals and recurring bills

Each signed-in user can access only documents under their own UID. All other Firestore paths are denied by default.

### Deploy Firestore rules

From the repository root, with the Firebase CLI installed and authenticated:

```bash
npm install -g firebase-tools
firebase login
firebase use my-finance-a73ea
firebase deploy --only firestore:rules
```

**Important:** Adding the rules file to GitHub does not publish it to Firebase. Deploy the rules after reviewing them. Existing app data is not changed by a rules deployment, but any other Firestore paths not listed above will be denied.

## AI assistant

The browser sends authenticated Firebase ID tokens to the Cloudflare Worker configured in `ai.js`. Keep the Gemini API key in the Worker as a server-side secret; never place it in browser JavaScript or commit it to Git.

## Deployment

The current site is published through GitHub Pages. The Firebase CLI configuration above is for Firestore rules only; it does not change GitHub Pages hosting.
