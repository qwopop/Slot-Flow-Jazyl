-- Trace context of the request that enqueued a job, so the worker's span continues the same trace (#34).
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS traceparent text;
