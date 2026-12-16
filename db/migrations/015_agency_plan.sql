-- Agency plan on the fake-door pricing section (#237): 15,000 ₸ per client account a month, sold to agencies.
-- Widens the two plan CHECKs from 011_funnel.sql. Existing 'pro' and 'business' rows stay valid. Nobody is charged.
ALTER TABLE funnel_events DROP CONSTRAINT IF EXISTS funnel_events_plan_check;
ALTER TABLE funnel_events ADD CONSTRAINT funnel_events_plan_check CHECK (plan IN ('free','pro','business','agency'));
ALTER TABLE pilot_requests DROP CONSTRAINT IF EXISTS pilot_requests_plan_check;
ALTER TABLE pilot_requests ADD CONSTRAINT pilot_requests_plan_check CHECK (plan IN ('pro','business','agency'));
