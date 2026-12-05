-- Operator-only legacy plan metrics. Buckets are aggregates, never identifiers.
-- See ai-operator-report.sql for the non-overlapping dimensional breakdown. Units: 10^-8 CNY.
WITH calls AS (
  SELECT *, CASE WHEN operation IN ('generate','replace') THEN operation
                 WHEN operation GLOB '*.generate.*' THEN 'generate' WHEN operation GLOB '*.replace.*' THEN 'replace' END AS action,
            CASE WHEN pricing_version IS NOT NULL THEN estimated_cost_cny_e8 END AS cost
  FROM ai_usage
), successful_plans AS (
  -- Include failed attempts and replacements in the lifetime cost of a plan
  -- that has at least one successful generation, not just its successful call.
  SELECT plan_id, CASE WHEN COUNT(cost) = COUNT(*) THEN SUM(cost) END AS cost,
         SUM(cost) AS known_cost
  FROM calls WHERE plan_id IS NOT NULL GROUP BY plan_id
  HAVING MAX(CASE WHEN action = 'generate' AND status = 'ok' THEN 1 ELSE 0 END) = 1
), samples(metric, bucket, cost, known_cost) AS (
  SELECT COALESCE(action, 'legacy') || '_request', status, cost, cost FROM calls
  UNION ALL SELECT 'daily_generation', day, cost, cost FROM calls WHERE action = 'generate'
  UNION ALL SELECT 'successful_plan', 'all', cost, known_cost FROM successful_plans
  UNION ALL SELECT 'failed_request', 'all', cost, cost FROM calls WHERE status NOT IN ('ok', 'pending')
  UNION ALL SELECT 'pending_request', 'all', cost, cost FROM calls WHERE status = 'pending'
)
SELECT metric, bucket, COUNT(*) AS samples, COUNT(cost) AS fully_priced,
       COUNT(*) - COUNT(cost) AS unknown_samples, SUM(known_cost) AS known_subtotal_cny_e8,
       CASE WHEN COUNT(*) = COUNT(cost) THEN SUM(cost) END AS total_cny_e8,
       CASE WHEN COUNT(*) = COUNT(cost) THEN AVG(cost) END AS average_cny_e8
FROM samples GROUP BY metric, bucket ORDER BY metric, bucket;
