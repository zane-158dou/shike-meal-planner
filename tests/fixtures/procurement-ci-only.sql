-- SYNTHETIC TEST ONLY: never use this fixture or its database in preview/production.
INSERT INTO procurement_datasets VALUES ('c100000000000000000000000000000000000000000000000000000000000000','2025-01-01T00:00:00Z','{"status":"success","datasetVersion":"c100000000000000000000000000000000000000000000000000000000000000","validRows":2,"eligibleProcurementRows":1}');
INSERT INTO procurement_premises(dataset_version,source,country_code,source_premise_code,raw_fields,name,normalized_name,address,raw_premise_type,normalized_category,eligible,state,district,quality_flags) VALUES
('c100000000000000000000000000000000000000000000000000000000000000','pricecatcher','MY',1,'{}','CI ONLY TEST MARKET','ci only test market','Example Road, Sepang','Pasar Basah','wet_market',1,'Selangor','Sepang','[]'),
('c100000000000000000000000000000000000000000000000000000000000000','pricecatcher','MY',2,'{}','CI ONLY EXCLUDED RESTAURANT','ci only excluded restaurant','Example Road, Sepang','Restoran Cina','restaurant',0,'Selangor','Sepang','[]');
INSERT INTO procurement_active VALUES ('pricecatcher','c100000000000000000000000000000000000000000000000000000000000000');
