-- Acquisition funnel (#39) and pricing intent (#38). No personal data: visitors are a random browser id, bots are
-- identified by project id only, and the only free-text field is the contact an owner types into the pilot form.
CREATE TABLE funnel_events (
  id bigserial PRIMARY KEY,
  event text NOT NULL CHECK (event IN ('landing_view','pricing_click','bot_created','channel_connected','first_customer_reply','active_d1','active_d3','active_d7')),
  visitor_id text CHECK (visitor_id ~ '^[A-Za-z0-9_-]{16,64}$'),
  -- No foreign key on purpose: deleting an inactive bot (90 days) must not erase it from the funnel history.
  project_id uuid,
  plan text CHECK (plan IN ('free','pro','business')),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Each bot reaches a milestone once.
CREATE UNIQUE INDEX funnel_events_once_per_project ON funnel_events (project_id, event) WHERE project_id IS NOT NULL;
CREATE INDEX funnel_events_event_time ON funnel_events (event, created_at);

-- "Join the pilot" requests from the fake-door pricing section. Nobody is charged.
CREATE TABLE pilot_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan text NOT NULL CHECK (plan IN ('pro','business')),
  contact text NOT NULL,
  visitor_id text CHECK (visitor_id ~ '^[A-Za-z0-9_-]{16,64}$'),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The first real channel of a bot (anything but the dashboard test chat and the landing demo) is the "channel connected"
-- milestone. A trigger records it in one place instead of in the six channel adapters.
CREATE FUNCTION funnel_channel_connected() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.type NOT IN ('test', 'demo') THEN
    INSERT INTO funnel_events (event, project_id) VALUES ('channel_connected', NEW.project_id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER channels_funnel AFTER INSERT ON channels FOR EACH ROW EXECUTE FUNCTION funnel_channel_connected();
