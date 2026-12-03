> **DRAFT: review and edit**

# Week 9 — Operations Analytics, Congestion Forecast & Delay-Risk Scoring

**Date:** 2026-12-03  
**Author:** Ashmita Bhatia (`1024240124`) | **Teammate:** Mishthi Goyal (`1024240131`)

## What I Built This Week

1. **Operations Analytics & Congestion Endpoints (`routes/analytics.js`, `services/analyticsService.js`):**
   I implemented `GET /analytics/summary` (total flights, on-time percentage using the 15-minute threshold in `Asia/Kolkata`, average delay, active emergencies, average turnaround duration, IATA delay reason breakdown, and daily delay trend) and `GET /analytics/congestion` (hourly departure/arrival congestion forecast).
2. **Rule-Based Delay-Risk Prediction (`routes/predictions.js`, `services/analyticsService.js`):**
   I implemented `GET /predictions/delay-risk` using a weighted rule-based scoring formula (`0.4` inbound delay + `0.35` historical route delay rate + `0.25` incomplete turnaround ratio) to classify upcoming flights as `low`, `medium`, or `high` risk.
3. **Admin Analytics Dashboard (`AdminAnalytics.jsx`):**
   I built the Admin/Ops Analytics page displaying the KPI cards, IATA delay reason breakdown, daily delay trend, terminal congestion forecast, and upcoming flight delay-risk table.
