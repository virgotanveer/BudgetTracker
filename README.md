# Groat — real-time shared budgets

This app works two ways:

- **No setup at all**: it runs fully local, single-device, saved to the browser's storage. This is the default until you do the steps below.
- **With Firebase configured**: two people can share one budget and see each other's expenses appear live.

## Enabling shared/synced budgets

### 1. Create a Firebase project
Go to https://console.firebase.google.com → **Add project** → give it any name → you can skip Google Analytics.

### 2. Turn on Firestore
In the left sidebar: **Build → Firestore Database → Create database**. Choose a region close to you. "Start in production mode" is fine — we'll paste in rules below.

### 3. Turn on Anonymous sign-in
**Build → Authentication → Get started → Sign-in method** tab → click **Anonymous** → **Enable** → Save.
(This just gives each device/browser a random ID so Firestore can tell requests apart — no email, password, or personal info involved.)

### 4. Get your web config
**Project settings** (gear icon, top left) → scroll to **Your apps** → click the **</>** (web) icon → register the app (any nickname) → it'll show a `firebaseConfig` object like:

```js
const firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  storageBucket: "your-project.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};
```

### 5. Paste it into index.html
Open `index.html`, find this block near the top of the `<script type="module">`:

```js
const FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
```

Replace the placeholder values with your real ones. Commit and push — GitHub Pages will redeploy automatically.

### 6. Add Firestore security rules
Back in the Firebase console: **Build → Firestore Database → Rules** tab, replace everything with:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /budgets/{budgetId} {
      allow read, write: if request.auth != null;
      match /transactions/{txnId} {
        allow read, write: if request.auth != null;
      }
    }
  }
}
```

Click **Publish**.

> This allows anyone who is signed in (anonymously) to read/write a budget **if they know its 6-character code** — the code itself is what keeps a budget private, the same way a shared Google Doc link works. Don't post codes publicly.

## Using it

- Open the app → **Start a shared budget** → set your total/period → you'll get a 6-character code → tap **Copy** and send it to your partner (text, WhatsApp, whatever).
- Your partner opens the app → **Join with a code** → enters it → both devices now update in real time.
- Either person can add, edit, or delete expenses, and change the budget/end date/currency in Settings — it syncs to the other device within a second or two.
- Settings → **Unlink this device** stops syncing and keeps a local copy, without deleting anything from Firestore.
- If you never fill in `FIREBASE_CONFIG`, none of the above appears — the app just quietly runs local-only like before.

## Costs
Firestore's free tier (Spark plan) is generous — for two people logging a handful of expenses a day, you will not come close to hitting it.

## Feature set

- **Categories** — quick-select chips (Groceries, Transport, Entertainment, Cafe, Health) when adding an expense, plus a "+ New" option for your own (custom label + emoji). Synced across both partners when sharing a budget.
- **Edit or delete any expense** — tap a row to open the popover, edit the amount/note directly, or delete it. Deleting shows a 5-second "Undo" toast before it's gone for good.
- **Swipe-to-edit** — swipe a history row right to reveal an edit shortcut, in addition to tapping.
- **Budget screen** — an organic "Left" card showing % of budget remaining, a starting-budget/date-range card, a days-left ring, your average spend/day so far vs. the flat budgeted rate, and a per-category spending breakdown.
- **Rest (rollover)** — toggle in Settings; when on, unspent money from a finished period is offered as the starting amount for your next one.
- **Export to CSV** — every expense, including its category, as a downloadable spreadsheet.
- **Daily reminder + over-budget alert** — opt-in in Settings. Uses the Notifications API.
  **Known limitation:** since this app has no backend push server, notifications only fire while the app is open or was recently opened in the background tab — not truly "while your phone is locked," the way a native app's push notifications work. A real always-on push would need a small server (e.g. Firebase Cloud Messaging + a Cloud Function) — happy to add that as a follow-up if it matters to you.
- **First-launch tip** — a one-time dismissible banner explaining why the daily number moves.

## Deliberately not included yet

- **Multiple budgets/wallets** (e.g. separate "Groceries" vs. "Fun money" budgets, or independent personal budgets alongside the shared one) — this needs a real data-model change (switching between budget documents, a "which budget is active" concept) rather than a bolt-on, so it's being kept as a dedicated next step instead of rushed in alongside everything else here.
- **Recurring expenses** (rent, subscriptions auto-added on a schedule) — same reasoning, staged for later.
- **Partner presence** ("🟢 partner online") and **past-period history browsing** — contained, but intentionally left for a follow-up pass so this update stays easy to review and test.
