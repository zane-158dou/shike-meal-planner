CREATE TABLE dietary_logs (
  account_id text NOT NULL REFERENCES auth_accounts(id) ON DELETE cascade,
  log_date text NOT NULL,
  meal text NOT NULL,
  version integer NOT NULL,
  payload text NOT NULL,
  result text NOT NULL,
  updated_at text NOT NULL,
  PRIMARY KEY(account_id, log_date, meal)
);
