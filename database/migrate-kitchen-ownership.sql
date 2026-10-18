-- TridentCafe kitchen ownership migration (run once on the existing trident_cafe database).
-- Adds a persistent Chef assignment to each order and backfills existing in-progress orders.
ALTER TABLE orders
  ADD COLUMN kitchen_claimed_by INT UNSIGNED NULL AFTER notes,
  ADD COLUMN kitchen_claimed_at TIMESTAMP NULL DEFAULT NULL AFTER kitchen_claimed_by,
  ADD CONSTRAINT fk_orders_kitchen_claimed_by FOREIGN KEY (kitchen_claimed_by) REFERENCES users(id) ON DELETE SET NULL;

-- Attribute older in-progress/finished orders to the first Chef recorded as starting preparation.
UPDATE orders o
SET o.kitchen_claimed_by = (
      SELECT h.changed_by
      FROM order_status_history h
      JOIN users chef ON chef.id = h.changed_by AND chef.role = 'kitchen'
      WHERE h.order_id = o.id AND h.status = 'preparing' AND h.changed_by IS NOT NULL
      ORDER BY h.changed_at ASC, h.id ASC
      LIMIT 1
    ),
    o.kitchen_claimed_at = (
      SELECT h.changed_at
      FROM order_status_history h
      JOIN users chef ON chef.id = h.changed_by AND chef.role = 'kitchen'
      WHERE h.order_id = o.id AND h.status = 'preparing' AND h.changed_by IS NOT NULL
      ORDER BY h.changed_at ASC, h.id ASC
      LIMIT 1
    )
WHERE o.kitchen_claimed_by IS NULL
  AND o.status IN ('preparing','ready','served','completed')
  AND EXISTS (
      SELECT 1 FROM order_status_history h
      JOIN users chef ON chef.id = h.changed_by AND chef.role = 'kitchen'
      WHERE h.order_id = o.id AND h.status = 'preparing' AND h.changed_by IS NOT NULL
  );
