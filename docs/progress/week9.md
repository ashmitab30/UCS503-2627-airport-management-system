# Week 9 — Operations Analytics, Congestion Forecast & Delay-Risk Scoring

**Status:** Done  
**Date (from `git log`):** 2026-12-03  
**Key Commits:** `f75c0d7` (PR #20), `ee0d9ba` (PR #21)

## Summary from Repository & Git History

- **Backend (`routes/analytics.js`, `routes/predictions.js`, `services/analyticsService.js`):**
  - `GET /analytics/summary`: computes operations KPIs (total flights, on-time %, average delay, active emergencies, average turnaround duration), IATA delay reason breakdown, and daily delay trend (`Asia/Kolkata` timezone, 15-minute on-time threshold).
  - `GET /analytics/congestion`: computes hourly terminal departure/arrival congestion forecast (`low` / `medium` / `high`).
  - `GET /predictions/delay-risk`: computes **rule-based** delay-risk scores (`0`–`100`, `low` / `medium` / `high`) using weighted inbound delay (`0.4`), historical delay rate (`0.35`), and incomplete turnaround ratio (`0.25`).
- **Frontend (`AdminAnalytics.jsx`):**
  - Admin/Ops Analytics dashboard displaying KPI cards, IATA delay reason breakdown, daily delay trend, congestion forecast, and the upcoming flight delay-risk table.
