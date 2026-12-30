# FEATURE_MAP

| Feature | Implementation | Route / UI | Tests | `npm run verify` |
| --- | --- | --- | --- | --- |
| Health check | `src/health.ts`, `src/server.ts` | `GET /health` | `src/health.test.ts`, `src/reports.test.ts` | `verify health` |
| Submit / same-member same-day upsert | `src/report.ts`, `src/store.ts`, `src/server.ts` | `POST /api/reports`, `PUT /api/reports` | `src/reports.test.ts` | `verify submit`, `verify upsert` |
| List and filter reports | `src/report.ts`, `src/store.ts`, `src/server.ts` | `GET /api/reports?date=&member=&hasBlocker=` | `src/reports.test.ts` | `verify filter` |
| Daily Markdown summary | `src/summary.ts`, `src/server.ts` | `GET /api/reports/summary?date=YYYY-MM-DD` | `src/reports.test.ts` | `verify summary` |
| Invalid input `400` | `src/report.ts`, `src/server.ts` | report write/list/summary routes | `src/reports.test.ts` | `verify invalid` |
| Static page hosting | `src/static.ts`, `src/server.ts`, `public/index.html` | `GET /` | `src/web.test.ts` | `verify page` |
| Static JS / CSS | `src/static.ts`, `public/app.js`, `public/styles.css` | `GET /app.js`, `GET /styles.css` | `src/web.test.ts` | `verify asset` |
| Path whitelist / traversal `404` | `src/static.ts`, `src/server.ts` | unknown or illegal static paths | `src/web.test.ts` | — |
| Report form + same-day edit | `public/index.html`, `public/app.js` | `#report-form`, click `.report-card` | `src/web.test.ts` | `verify page` |
| List filters | `public/index.html`, `public/app.js` | `#filter-form`, `#filter-date`, `#filter-member`, `#filter-blocker` | `src/web.test.ts` | `verify page` |
| Blocker highlight | `public/app.js`, `public/styles.css` | `.report-card.has-blocker`, `.blocker-text` | `src/web.test.ts` | `verify asset` |
| Summary preview + copy | `public/index.html`, `public/app.js` | `#summary-preview`, `#copy-summary` | `src/web.test.ts` | `verify page` |
| CI gates | `package.json`, `.github/workflows/ci.yml` | job `lint, typecheck, and test` | `src/ci/gates.test.ts` | CI runs `npm run verify` after `npm run check` |
