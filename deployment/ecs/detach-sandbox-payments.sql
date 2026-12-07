-- Apply offline to the existing ECS database only after securing its pre-cutover snapshot.
DELETE FROM subscriptions WHERE source_order_id IN (
  SELECT id FROM payment_orders WHERE provider = 'alipay-vibe-sandbox'
);
DELETE FROM payment_events WHERE order_id IN (
  SELECT id FROM payment_orders WHERE provider = 'alipay-vibe-sandbox'
);
DELETE FROM payment_orders WHERE provider = 'alipay-vibe-sandbox';
