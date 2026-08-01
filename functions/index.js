/**
 * Groat — optional Cloud Functions for real background push notifications.
 *
 * These are what make notifications arrive even when the app is fully closed —
 * the client-side notifications in index.html only fire while the app is open
 * or was recently active. This is the piece that covers "phone locked, app closed."
 *
 * Requires the Blaze (pay-as-you-go) plan to deploy Cloud Functions at all, even
 * though actual usage for two people logging a few expenses a day will sit
 * comfortably inside the free monthly quota (2M invocations, so effectively $0).
 *
 * Deploy:
 *   1. npm install -g firebase-tools   (if you don't have it already)
 *   2. cd into this functions/ folder, run: npm install
 *   3. From the project root (one level up): firebase deploy --only functions
 *   4. Back in index.html, set VAPID_KEY (Firebase console → Project settings →
 *      Cloud Messaging → Web Push certificates → generate one) and redeploy the
 *      static site. Push notifications activate automatically once that's set.
 */

const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const admin = require("firebase-admin");

admin.initializeApp();
const db = admin.firestore();
const messaging = admin.messaging();

function fmt(n) {
  if (isNaN(n)) n = 0;
  const neg = n < 0;
  n = Math.abs(n);
  let s = n.toFixed(2);
  if (s.endsWith(".00")) s = s.slice(0, -3);
  else if (s.endsWith("0")) s = s.slice(0, -1);
  return (neg ? "-" : "") + s;
}
function todayISO() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function daysBetweenInclusive(aISO, bISO) {
  const a = new Date(aISO), b = new Date(bISO);
  return Math.round((b - a) / 86400000) + 1;
}

/**
 * Fires whenever any device adds an expense. Notifies every *other* linked
 * device on that budget — this is the "your partner just spent €12" push.
 */
exports.onExpenseAdded = onDocumentCreated(
  "budgets/{budgetId}/transactions/{txnId}",
  async (event) => {
    const budgetId = event.params.budgetId;
    const txn = event.data.data();

    const [devicesSnap, budgetDoc] = await Promise.all([
      db.collection("budgets").doc(budgetId).collection("devices").get(),
      db.collection("budgets").doc(budgetId).get(),
    ]);
    if (!budgetDoc.exists) return;
    const budget = budgetDoc.data();

    const tokens = [];
    devicesSnap.forEach((d) => {
      const dev = d.data();
      if (dev.token && dev.deviceId !== txn.deviceId) tokens.push(dev.token);
    });
    if (!tokens.length) return;

    const currency = budget.currency || "$";
    const label = txn.comment ? txn.comment : "an expense";
    const body = `Partner added ${currency}${fmt(txn.amount)} — ${label}`;

    await messaging.sendEachForMulticast({
      tokens,
      notification: { title: "Groat", body },
      webpush: { fcmOptions: { link: "/" } },
    });
  }
);

/**
 * Runs every 15 minutes. For every device that's opted into a daily reminder
 * and whose chosen time falls in the current 15-minute window, computes that
 * budget's actual remaining-today figure and sends it — this is the piece
 * that works even if the app has been closed all day.
 */
exports.dailyReminder = onSchedule("every 15 minutes", async () => {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = now.getMinutes();
  const windowStart = Math.floor(mm / 15) * 15;
  const hhmmWindow = hh + ":" + String(windowStart).padStart(2, "0");

  const devicesSnap = await db
    .collectionGroup("devices")
    .where("reminderEnabled", "==", true)
    .get();

  const sends = [];
  for (const deviceDoc of devicesSnap.docs) {
    const dev = deviceDoc.data();
    if (!dev.reminderTime || !dev.token) continue;
    // Match if the stored time falls in this 15-min window (covers slight clock drift).
    const [rh, rm] = dev.reminderTime.split(":").map((n) => parseInt(n, 10));
    const remWindow = String(rh).padStart(2, "0") + ":" + String(Math.floor(rm / 15) * 15).padStart(2, "0");
    if (remWindow !== hhmmWindow) continue;

    const budgetRef = deviceDoc.ref.parent.parent; // budgets/{budgetId}
    const budgetDoc = await budgetRef.get();
    if (!budgetDoc.exists) continue;
    const budget = budgetDoc.data();
    if (budget.finished) continue;

    const today = todayISO();
    const txnsSnap = await budgetRef.collection("transactions").get();
    let spentTotal = 0, spentToday = 0;
    txnsSnap.forEach((t) => {
      const v = t.data();
      spentTotal += v.amount;
      if (v.date === today) spentToday += v.amount;
    });

    // Prefer the value the app itself has already established for today (kept in
    // sync with the client via the same atomic transaction) so the push notification
    // never disagrees with what's on screen. Only compute our own as a fallback for
    // the rare case nobody's opened the app yet today.
    let remainingToday;
    if (budget.dayStartDate === today && typeof budget.dayStartBudget === "number") {
      remainingToday = budget.dayStartBudget - spentToday;
    } else {
      const daysLeft = Math.max(daysBetweenInclusive(today, budget.endDate), 1);
      const remainingOverall = budget.budget - (spentTotal - spentToday);
      const dayBudget = remainingOverall / daysLeft;
      remainingToday = dayBudget - spentToday;
    }
    const currency = budget.currency || "$";

    sends.push(
      messaging.send({
        token: dev.token,
        notification: {
          title: "Groat",
          body: `You have ${currency}${fmt(remainingToday)} left to spend today.`,
        },
        webpush: { fcmOptions: { link: "/" } },
      }).catch(() => {})
    );
  }
  await Promise.all(sends);
});
