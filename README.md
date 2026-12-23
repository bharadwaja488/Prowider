# Prowider · Service request routing

An AI-assisted internship assignment using Next.js, TypeScript and PostgreSQL. Each request goes to a group of eligible providers. A rotating queue distributes work and holds requests when providers reach their quotas.

**Technical focus.** The [database function](schema.sql) stores the rotation so restarting the server does not reset who goes next. The [tests](tests) document the expected behaviour. Payments and notifications are simulated.

[Request a service](https://prowider-red.vercel.app/request-service) · [Dashboard](https://prowider-red.vercel.app/dashboard) · [Test tools](https://prowider-red.vercel.app/test-tools)

Use fictional details only. The two operations pages share one evaluator login over HTTPS. Obtain the password privately from the owner. Close the private browsing session when done. Payments and notices are simulations. No money or messages are sent.

## Walkthrough

1. Select a service before submitting. This is an assumption because eligibility depends on the service. Next.js validates the form and converts Indian numbers with optional +91, 91 or 0 prefixes to ten digits. PostgreSQL enforces uniqueness per number and service.
2. The API calls one PostgreSQL function. Think of a queue where the last chosen provider moves to the back. For Service 1, the first three groups are 1/2/3, 1/4/2 and 1/3/4. The position survives server restarts.
3. Open the dashboard in a second tab. Generate a lead in Test tools and watch the dashboard update within the next polling cycle. Search by customer, mobile, city, description or provider. Each page shows eight enquiries.
4. Generate 20 Service 1 leads with full quotas. Provider 1 reaches ten. The rest wait with a reason. Create a pending payment for Provider 1 and simulate success. Retry allocations. Other providers may also need renewal. To test notification recovery, tick Fail notifications before generating one eligible lead, then retry notifications twice.

Codex generated the implementation and automated checks from the assignment requirements. This is an AI-assisted internship demo.

## Setup and deployment

Use Node 24, npm and an empty Supabase project. Run npm ci. Run schema.sql once in the Supabase SQL editor. Keep the prow schema private. Only the public RPC needs Data API access.

Create .env.local with these five server-only variables. Never commit this file.

- SUPABASE_URL is the project HTTPS origin without a trailing slash.
- SUPABASE_KEY is its publishable key.
- DB_TOKEN, WEBHOOK_SECRET and EVALUATOR_PASSWORD are three independent random strings. Generate each with the command below.

    node -p "require('node:crypto').randomBytes(32).toString('hex')"

Compute the DB_TOKEN digest locally.

    node --env-file=.env.local -p "require('node:crypto').createHash('sha256').update(process.env.DB_TOKEN).digest('hex')"

Insert the resulting digest in SQL Editor.

    insert into prow.auth(hash) values ('REPLACE_WITH_DIGEST');

Run npm run dev and open http://localhost:3000/request-service. Basic auth uses review and EVALUATOR_PASSWORD. For production, import this repository into Vercel as Next.js or run npx vercel link. Configure the same five production variables in project settings, then run npx vercel deploy --prod. Redeploy after rotating credentials. Keep preview databases separate.

## Database and recovery

| Service | Required | Select in rotation |
|---|---|---|
|1|1|Two from 2, 3, 4|
|2|5|Two from 6, 7, 8|
|3|1 and 4|One from 2, 3, 5, 6, 7, 8|

Services stores the required IDs, eligible pool and last pick. Providers stores active status, month and shared usage. Leads stores customer details and pending reasons. Assignments has unique lead/provider and lead/slot pairs, three possible slots, notification state and a failure counter.

The RPC checks the server token, then takes the same transaction-scoped advisory lock for all operations. This simple serialization suits eight providers. Under PostgreSQL READ COMMITTED each waiting request sees previous commits before choosing. Inactive and exhausted providers are skipped. A missing mandatory provider or insufficient pool saves a pending lead without advancing rotation or spending quota. Otherwise three rows, usage increments and cursor changes commit together. Unexpected SQL errors roll back. Notifications run in a second transaction so a crash leaves queued work. Retry skips sent rows. Allocation retry processes pending leads oldest first.

Usage resets on the first operation of each calendar month in Asia/Kolkata. Active status persists. A successful simulated renewal activates the provider and immediately restores ten available slots across all services, even mid-month. Historical assignments remain. Failed payments are terminal and require a new payment. Payments and signed events have UUID keys. The first terminal event wins. Repeated event IDs and new events for completed payments cannot reset usage. Invalid signatures are rejected before database access.

## JSON API

| Method and path | Request and result |
|---|---|
|POST /api/leads|Public. Send name, mobile, city, service (integer 1–3), description. Returns 201 assigned or pending, 409 duplicate, 400 invalid.|
|GET /api/state|Evaluator. Returns providers and leads, including assignment IDs by provider, unsent count and pending reason.|
|POST /api/subscribe|Evaluator. Send provider (1–8). Returns 201 with pending payment ID.|
|POST /api/webhook/payment-success|Send payment and event UUIDs and status success or failed. Set x-signature to lowercase hex HMAC-SHA256 of the exact JSON body using WEBHOOK_SECRET. Returns 401 for bad signature, otherwise success, failed or ignored for valid known payments.|
|POST /api/tools|Evaluator. Send action generate with count 1, 10 or 20, service and optional fail boolean. Actions retry and notify recover work. Actions success, failed, duplicate and invalid take payment UUID and exercise the same callback handler.|

The dashboard polls every five seconds and filters the complete result locally. This is suitable for small synthetic datasets. The public form has no anti-spam service. Use a separate system with individual accounts and abuse controls before accepting real customer data.

## Verification

Run npm run lint, npm run typecheck, npm run build and npm start -- -p 3188. Run npm test in another terminal. TEST_URL overrides the default localhost port 3188. Only point it at your own trusted installation because it receives evaluator credentials.

Set RUN_FIXTURES=1 for the write suite against a fresh empty test database. It creates persistent fixtures. Run tests/database.sql in an isolated migrated project to check inactive providers, all six Service 3 turns, repeat allocation and month rollover within a rolled-back transaction. For optional UI testing install playwright-core locally without saving it, install Chrome, set TEST_URL and run node --env-file=.env.local tests/browser.mjs against a clean test deployment. It adds 20 leads.

On 22 December 2026, local and deployed API suites passed, including normalized duplicate rejection, cross-service reuse, protected routes, exact rotation, exhaustion, signature validation, failed and repeated payments, and retry safety. Local SQL assertions passed. A separate live burst of 20 concurrent HTTP submissions assigned 10 and left 10 pending. Renewal and retry assigned all ten. Chrome verified polling, search, service filtering and pagination. After recovery, 72 synthetic enquiries each had three distinct providers and no outstanding notices. Simulated renewals restored all eight quotas for evaluation.
