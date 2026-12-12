/**
 * Sample data so anyone (including judges) can try Doc Drift in two clicks:
 * create these pages, then run the sample diff from the settings page.
 */

export interface DemoPage {
  title: string;
  storage: string;
}

export const DEMO_PAGES: DemoPage[] = [
  {
    title: 'Payments API guide',
    storage: `<p>The Payments API lets internal services take card payments and issue refunds. All requests and responses use JSON.</p>
<h2>Authentication</h2>
<p>Set the PAYMENTS_API_KEY environment variable before starting the service. Requests without a valid key return HTTP 401.</p>
<h2>Create a charge</h2>
<p>Send a POST request to /v1/charges with amount and currency. The amount is in dollars, for example 12.50.</p>
<ac:structured-macro ac:name="code"><ac:parameter ac:name="language">bash</ac:parameter><ac:plain-text-body><![CDATA[curl -X POST https://payments.acme.internal/v1/charges \\
  -H "Authorization: Bearer $PAYMENTS_API_KEY" \\
  -d '{"amount": 12.50, "currency": "usd"}']]></ac:plain-text-body></ac:structured-macro>
<h2>Refunds</h2>
<p>To refund a charge, send a POST request to /v1/charges/{id}/refund. Refunds return the full amount.</p>
<h2>Limits</h2>
<p>Each API key can make 100 requests per minute. Extra requests get HTTP 429.</p>
<h2>Errors</h2>
<table><tbody><tr><th>Status</th><th>Meaning</th></tr><tr><td>400</td><td>The request body is invalid.</td></tr><tr><td>401</td><td>The API key is missing or wrong.</td></tr><tr><td>429</td><td>Too many requests.</td></tr></tbody></table>`,
  },
  {
    title: 'Payments service runbook',
    storage: `<h2>Deploying</h2>
<p>Before deploying, preview database migrations with npm run migrate -- --dry-run and check the output with the on-call engineer.</p>
<p>Deploys go out from the main branch through the release pipeline. Never deploy on Fridays after 3 PM.</p>
<h2>Rotating the API key</h2>
<p>Rotate the key every 90 days by updating PAYMENTS_API_KEY in the vault, then restart the service.</p>
<h2>Common alerts</h2>
<p>If clients report 429 errors, check whether they are sending more than 100 requests per minute.</p>
<p>If refunds fail, check the /v1/charges/{id}/refund logs in the payments dashboard.</p>`,
  },
  {
    title: 'Payments changelog',
    storage: `<p>Notable changes to the Payments API, newest first.</p>
<h2>2025</h2>
<ul><li>March: added partial refund support to the dashboard.</li></ul>
<h2>2024</h2>
<ul><li>June: launched /v1/charges for card payments.</li><li>June: introduced the PAYMENTS_API_KEY environment variable.</li></ul>`,
  },
];

export const DEMO_CHANGE = {
  title: '#1 Move charges API to v2 payments',
  url: 'https://github.com/Aun-shahid/acme-payments-demo/pull/1',
};

/** The diff of the sample PR. Same change as demo/acme-payments. */
export const DEMO_DIFF = `diff --git a/src/server.js b/src/server.js
index 4f1c2a1..9b7e3d0 100644
--- a/src/server.js
+++ b/src/server.js
@@ -1,16 +1,16 @@
 const express = require('express');
 const { rateLimit } = require('./rate-limit');
-const { createCharge, refundCharge } = require('./charges');
+const { createPayment, refundPayment } = require('./payments');

 const PORT = process.env.PORT || 3000;
-const RATE_LIMIT_PER_MIN = 100;
-const apiKey = process.env.PAYMENTS_API_KEY;
+const RATE_LIMIT_PER_MIN = 60;
+const apiKey = process.env.ACME_PAYMENTS_KEY;

 const app = express();
 app.use(express.json());
 app.use(rateLimit({ perMinute: RATE_LIMIT_PER_MIN }));

-app.post('/v1/charges', auth(apiKey), createCharge);
-app.post('/v1/charges/:id/refund', auth(apiKey), refundCharge);
+app.post('/v2/payments', auth(apiKey), createPayment);
+app.post('/v2/payments/:id/refunds', auth(apiKey), refundPayment);

 app.listen(PORT, () => console.log(\`payments listening on \${PORT}\`));
diff --git a/src/charges.js b/src/payments.js
similarity index 71%
rename from src/charges.js
rename to src/payments.js
index 1a2b3c4..5d6e7f8 100644
--- a/src/charges.js
+++ b/src/payments.js
@@ -1,12 +1,13 @@
-async function createCharge(req, res) {
-  const { amount, currency } = req.body; // amount in dollars, e.g. 12.50
-  const charge = await gateway.charge(Math.round(amount * 100), currency);
-  res.status(201).json(charge);
+async function createPayment(req, res) {
+  const { amount_cents, currency } = req.body; // integer cents, e.g. 1250
+  if (!Number.isInteger(amount_cents)) return res.status(400).json({ error: 'amount_cents must be an integer' });
+  const payment = await gateway.charge(amount_cents, currency);
+  res.status(201).json(payment);
 }

-async function refundCharge(req, res) {
-  const refund = await gateway.refund(req.params.id);
+async function refundPayment(req, res) {
+  const refund = await gateway.refund(req.params.id, req.body.amount_cents);
   res.json(refund);
 }

-module.exports = { createCharge, refundCharge };
+module.exports = { createPayment, refundPayment };
diff --git a/package.json b/package.json
index 0a1b2c3..3d4e5f6 100644
--- a/package.json
+++ b/package.json
@@ -5,5 +5,5 @@
   "scripts": {
     "start": "node src/server.js",
-    "migrate": "node scripts/migrate.js --dry-run"
+    "migrate": "node scripts/migrate.js --plan"
   }
 }
`;
