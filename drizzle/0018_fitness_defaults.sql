ALTER TABLE `account_profiles` ADD `fitness_defaults` text;--> statement-breakpoint
CREATE VIEW `active_fitness_inputs` AS SELECT a.id AS account_id, CASE WHEN p.fitness_defaults IS NULL THEN
  (SELECT input FROM nutrition_snapshots n WHERE n.account_id=a.id ORDER BY seq DESC LIMIT 1)
  ELSE json_extract(p.fitness_defaults,'$.input') END AS input
  FROM auth_accounts a LEFT JOIN account_profiles p ON p.account_id=a.id;