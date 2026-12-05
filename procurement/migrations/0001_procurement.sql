CREATE TABLE premises (
  premise_code INTEGER PRIMARY KEY CHECK (premise_code > 0),
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  premise_type TEXT NOT NULL,
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  brand_id TEXT,
  retail INTEGER NOT NULL CHECK (retail IN (0,1)),
  search_text TEXT NOT NULL
);
CREATE INDEX premises_region ON premises(state, district, premise_code);
CREATE INDEX premises_brand ON premises(brand_id, state, district, premise_code);

CREATE TABLE items (
  item_code INTEGER PRIMARY KEY CHECK (item_code > 0),
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  item_group TEXT NOT NULL,
  item_category TEXT NOT NULL,
  search_text TEXT NOT NULL
);
CREATE TABLE ingredient_mapping (
  item_code INTEGER NOT NULL REFERENCES items(item_code),
  language TEXT NOT NULL CHECK (language IN ('zh','en','ms')),
  alias TEXT NOT NULL CHECK (length(alias) > 0),
  PRIMARY KEY (item_code, language, alias)
) WITHOUT ROWID;

CREATE TABLE latest_prices (
  item_code INTEGER NOT NULL REFERENCES items(item_code),
  premise_code INTEGER NOT NULL REFERENCES premises(premise_code),
  collected_on TEXT NOT NULL CHECK (date(collected_on) IS NOT NULL AND date(collected_on) = collected_on),
  price_sen INTEGER NOT NULL CHECK (typeof(price_sen) = 'integer' AND price_sen > 0),
  PRIMARY KEY (item_code, premise_code)
) WITHOUT ROWID;

CREATE TABLE regional_price_stats (
  item_code INTEGER NOT NULL REFERENCES items(item_code),
  state TEXT NOT NULL,
  district TEXT NOT NULL,
  premises_count INTEGER NOT NULL CHECK (premises_count > 0),
  min_sen INTEGER NOT NULL CHECK (min_sen > 0),
  max_sen INTEGER NOT NULL CHECK (max_sen >= min_sen),
  median_sen INTEGER NOT NULL CHECK (median_sen BETWEEN min_sen AND max_sen),
  latest_collected_on TEXT NOT NULL,
  PRIMARY KEY (item_code, state, district)
) WITHOUT ROWID;

CREATE TABLE import_runs (
  id INTEGER PRIMARY KEY,
  version TEXT NOT NULL CHECK (length(version) = 64),
  status TEXT NOT NULL CHECK (status IN ('published','failed')),
  synced_at TEXT NOT NULL,
  latest_collected_on TEXT,
  report_json TEXT NOT NULL CHECK (json_valid(report_json)),
  CHECK (status <> 'published' OR latest_collected_on IS NOT NULL)
);
CREATE UNIQUE INDEX import_runs_published_version ON import_runs(version) WHERE status = 'published';
CREATE INDEX import_runs_status ON import_runs(status,id DESC);
