ALTER TABLE homepage_media ADD COLUMN IF NOT EXISTS street_tested_links JSONB NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(street_tested_links) = 'object');
