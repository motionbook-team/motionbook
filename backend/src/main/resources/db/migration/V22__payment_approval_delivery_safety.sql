-- Existing orders are deliberately uncertain, irrespective of their local status.
ALTER TABLE payment_orders
 ADD COLUMN approval_send_state VARCHAR(16) NOT NULL DEFAULT 'POSSIBLE'
   CHECK (approval_send_state IN ('NEVER','NOT_SENT','POSSIBLE')),
 ADD COLUMN approval_attempt_count INTEGER NOT NULL DEFAULT 0
   CHECK (approval_attempt_count BETWEEN 0 AND 2),
 ADD COLUMN approval_token_digest VARCHAR(64),
 ADD COLUMN ready_started_at TIMESTAMPTZ,
 ADD COLUMN ready_received_at TIMESTAMPTZ;
