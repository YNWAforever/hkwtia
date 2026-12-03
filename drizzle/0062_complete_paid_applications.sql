-- A later cancellation does not undo the payment that completed the application.
UPDATE membership_applications AS application
SET status = 'completed', current_step = 'complete', updated_at = now()
FROM memberships AS membership
WHERE application.id = membership.application_id
  AND application.plan_code = membership.plan_code
  AND application.status = 'pending_payment'
  AND EXISTS (
    SELECT 1
    FROM audit_events AS activation
    WHERE activation.target_type = 'membership'
      AND activation.target_id = membership.id::text
      AND activation.action = 'stripe.webhook.processed'
      AND activation.metadata->>'status' = 'active'
  );
