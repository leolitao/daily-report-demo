# daily-report-demo

```bash
npm run check
npm run verify
npm run build
PORT=3000 DAILY_REPORT_DATA_FILE=data/reports.json npm start
```

- `GET /health`
- `POST /api/reports` / `PUT /api/reports`
- `GET /api/reports?date=&member=&hasBlocker=`
- `GET /api/reports/summary?date=YYYY-MM-DD`
