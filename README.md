# daily-report-demo

```bash
npm run check
npm run verify
npm run build
PORT=3000 DAILY_REPORT_DATA_FILE=data/reports.json npm start
```

- Web UI: http://127.0.0.1:3000
- Feature map: [FEATURE_MAP.md](FEATURE_MAP.md)
- `GET /health`
- `POST /api/reports` / `PUT /api/reports`
- `GET /api/reports?date=&member=&hasBlocker=`
- `GET /api/reports/summary?date=YYYY-MM-DD`
