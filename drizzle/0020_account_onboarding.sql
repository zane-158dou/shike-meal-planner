CREATE TABLE `account_onboarding` (
	`account_id` text PRIMARY KEY NOT NULL,
	`returning` integer DEFAULT false NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`state` text,
	FOREIGN KEY (`account_id`) REFERENCES `auth_accounts`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "account_onboarding_returning" CHECK("account_onboarding"."returning" IN (0,1))
);
--> statement-breakpoint
-- Freeze legacy eligibility at rollout. Missing rows always initialize as new,
-- even if the account uses a feature before its first onboarding request.
INSERT INTO account_onboarding (account_id, "returning")
SELECT a.id, 1 FROM auth_accounts a
WHERE EXISTS (SELECT 1 FROM meal_history h WHERE h.account_id=a.id)
   OR EXISTS (SELECT 1 FROM account_profiles p WHERE p.account_id=a.id AND
       (p.dietary IS NOT NULL OR json_type(CASE WHEN json_valid(p.fitness_defaults) THEN p.fitness_defaults END, '$.input')='object'))
   OR EXISTS (SELECT 1 FROM nutrition_snapshots n WHERE n.account_id=a.id)
   OR EXISTS (SELECT 1 FROM dietary_logs l WHERE l.account_id=a.id)
   OR EXISTS (SELECT 1 FROM weight_records w WHERE w.account_id=a.id)
   OR EXISTS (SELECT 1 FROM cloud_favorites f WHERE f.account_id=a.id)
   OR EXISTS (SELECT 1 FROM ai_usage u WHERE u.account_id=a.id AND u.status='ok');
