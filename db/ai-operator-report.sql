-- Restricted operator query on D1, no app endpoint. One ledger row belongs to one group.
WITH measured AS (
  SELECT day, provider, model, subscription_tier AS tier,
    CASE WHEN billing_status != 'legacy' THEN usage_pool END AS pool, status, billing_status, quota_exempt,
    CASE WHEN operation GLOB 'plan.*' THEN 'plan' WHEN operation GLOB 'fitness.*' THEN 'fitness' WHEN operation GLOB 'insights.*' THEN 'insights' END AS feature,
    CASE WHEN operation GLOB '*.sent' THEN 1 WHEN operation GLOB '*.not_sent' THEN 0 END AS dispatched,
    reserved_tokens, input_tokens, output_tokens, cache_hit_tokens, cache_miss_tokens, reasoning_tokens, total_tokens,
    CASE WHEN pricing_version IS NOT NULL THEN estimated_cost_cny_e8 END AS cost,
    CASE WHEN total_tokens IS NOT NULL OR input_tokens IS NOT NULL OR output_tokens IS NOT NULL OR cache_hit_tokens IS NOT NULL OR cache_miss_tokens IS NOT NULL OR reasoning_tokens IS NOT NULL THEN 1 ELSE 0 END AS has_usage
  FROM ai_usage
)
SELECT day,provider,model,feature,tier,pool,status,COUNT(*) AS ledger_rows,
  COUNT(*) FILTER (WHERE billing_status IN ('reserved','charged','released')) AS reservations,
  COUNT(*) FILTER (WHERE billing_status='reserved') AS unsettled,
  COUNT(*) FILTER (WHERE dispatched=1) AS dispatched_calls,
  COUNT(*) FILTER (WHERE dispatched=0) AS not_dispatched,
  COUNT(*)-COUNT(dispatched) AS unknown_dispatch,
  COUNT(*) FILTER (WHERE billing_status='charged' AND quota_exempt=0) AS product_quota_charges,
  SUM(has_usage) AS with_provider_usage, COUNT(*)-SUM(has_usage) AS unknown_usage,
  SUM(reserved_tokens) AS known_reserved_tokens,
  SUM(input_tokens) AS known_input_tokens, SUM(output_tokens) AS known_output_tokens,
  SUM(cache_hit_tokens) AS known_cache_hit_tokens, SUM(cache_miss_tokens) AS known_cache_miss_tokens,
  SUM(reasoning_tokens) AS known_reasoning_tokens, SUM(total_tokens) AS known_provider_total_tokens,
  COUNT(total_tokens) AS with_provider_total,
  COUNT(cost) AS estimated, COUNT(*)-COUNT(cost) AS unknown_estimate,
  CAST(SUM(cost) AS TEXT) AS known_estimate_cny_e8,
  CASE WHEN COUNT(cost)=COUNT(*) THEN CAST(SUM(cost) AS TEXT) END AS complete_estimate_cny_e8
FROM measured GROUP BY day,provider,model,feature,tier,pool,status
ORDER BY day,provider,model,feature,tier,pool,status;
