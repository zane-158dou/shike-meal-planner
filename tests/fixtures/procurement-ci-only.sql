-- SYNTHETIC TEST ONLY: never use this fixture or its database in preview/production.
INSERT INTO procurement_datasets VALUES ('test-ci-only','2025-01-01T00:00:00Z','{"status":"test-fixture"}');
INSERT INTO procurement_premises(dataset_version,source,country_code,source_premise_code,raw_fields,name,normalized_name,address,raw_premise_type,normalized_category,eligible,state,district,quality_flags) VALUES
('test-ci-only','pricecatcher','MY',1,'{}','CI ONLY TEST MARKET','ci only test market','Example Road, Sepang','Pasar Basah','wet_market',1,'Selangor','Sepang','[]'),
('test-ci-only','pricecatcher','MY',2,'{}','CI ONLY EXCLUDED RESTAURANT','ci only excluded restaurant','Example Road, Sepang','Restoran Cina','restaurant',0,'Selangor','Sepang','[]');
INSERT INTO procurement_active VALUES ('pricecatcher','test-ci-only');
