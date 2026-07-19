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
**Security → Authentication → Get started → Sign-in method** tab → click **Anonymous** → **Enable** → Save.
(This just gives each device/browser a random ID so Firestore can tell requests apart — no email, password, or personal info involved.)

### 4. Get your web config
**Project settings** (gear icon, top left) → scroll to **Your apps** → click the **</>** (web) icon → register the app (any nickname) → it'll show a `firebaseConfig` object.

### 5. Paste it into index.html
Open `index.html`, find `FIREBASE_CONFIG` near the top of the `<script type="module">`, and replace the placeholder values with your real ones. Commit and push — GitHub Pages redeploys automatically.

### 6. Add Firestore security rules
Back in the Firebase console: **Firestore Database → Rules** tab, replace everything with:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /budgets/{budgetId} {
      allow read, write: if request.auth != null;
      match /transactions/{txnId} {
        allow read, write: if request.auth != null;
      }
      match /presence/{deviceId} {
        allow read, write: if request.auth != null;
      }
      match /devices/{deviceId} {
        allow read, write: if request.auth != null;
      }
      match /archive/{entryId} {
        allow read, write: if request.auth != null;
      }
    }
  }
}
```

Click **Publish**.

> This allows anyone who is signed in (anonymously) to read/write a budget **if they know its 6-character code** — the code itself is what keeps a budget private, the same way a shared Google Doc link works. Don't post codes publicly.

## Using it

- Open the app → **Start a shared budget** → set your total/period → you'll get a 6-character code → tap **Copy** and send it to your partner.
- Your partner opens the app → **Join with a code** → enters it → both devices now update in real time.
- Settings → **Unlink this device** stops syncing and keeps a local copy, without deleting anything from Firestore.
- If you never fill in `FIREBASE_CONFIG`, none of the below appears — the app just quietly runs local-only.

## Costs
Firestore's free tier (Spark plan) is generous for this usage pattern. Cloud Functions (for real background push, see below) need the Blaze plan, but the free monthly quota (2M invocations) means actual cost stays at $0 for two people logging expenses.

## Feature set

- **Categories** — quick-select chips plus a "+ New" option for your own. Synced across partners.
- **Edit or delete any expense** — inline amount + note editing, with a 5-second "Undo" toast on delete. Swipe a row right for a quick edit shortcut too.
- **Budget screen** — organic "Left" card, starting-budget/date-range card, days-left ring, avg spend/day vs. budgeted rate, per-category breakdown.
- **Rest (rollover)**, **CSV export**, **first-launch tip**.

### Wallets (multiple budgets)
Settings → **Wallets** lets you keep more than one budget going — e.g. a shared household one and a personal one. Each wallet is fully independent (own budget, transactions, categories, recurring rules, sync status). **+ Add another wallet** reuses the same setup/join flow as the first one. Tap a wallet to switch, rename or remove from the same screen (removing only forgets it on this device — shared Firestore data isn't deleted).

If you were already using the app before this update, your existing budget was automatically migrated into a wallet called "My Budget" — nothing was lost.

### Recurring expenses
Settings → **Recurring expenses → + Add**. Label, amount, day of month (1–28). Auto-added (tagged 🔁) each month on that day, next time the app is opened or during its periodic background check. Synced on shared wallets.

### Partner presence
On a shared wallet, Settings shows a **Partner** row: "🟢 Partner active now" or "last seen Xm/Xh ago". Each device pings presence every 20 seconds while open.

### Past budgets
Settings → **Past budgets** — every finished period for the current wallet, archived automatically when you tap "Start a new budget" on the finish screen.

### Real background push notifications
The **Daily reminder** / over-budget alert toggles work out of the box, but only while the app is open or recently active — browsers don't allow silent background wake-ups without extra setup. For *true* background push (arrives with the app fully closed):

1. Firebase console → **Project settings → Cloud Messaging → Web Push certificates** → generate a key pair.
2. Paste it into `VAPID_KEY` near the top of `index.html`'s `<script type="module">`, under `FIREBASE_CONFIG`.
3. `cd functions && npm install`, then from the project root `firebase deploy --only functions` (needs `firebase-tools` + the Blaze plan). If you don't have a `firebase.json` yet, copy `functions/firebase.json.example` to `firebase.json` at your project root first.
4. Redeploy the static site. Turning on the reminder toggle now also registers this device for real push.

Two functions are included: one pushes "partner added an expense" to every other linked device the moment anyone adds one; the other runs every 15 minutes sending the daily reminder to whichever devices' chosen time falls in that window, computed server-side from the real budget data.

Skip this section entirely and everything else still works exactly the same — it's purely additive.
