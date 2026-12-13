# billing — entity-relationship diagram

Generated from `services/billing/prisma/schema.prisma`; never hand-edited. The rule behind each column is in [rdm-spec](../../rdm-spec.md).

```mermaid
erDiagram
  "plans" {
    String id "🗝️"
    String code
    String name
    String stripe_product_id "❓"
    Boolean is_active
    Int sort_order
    Int max_places
    Boolean auto_narration
    String narration_language_scope
    Int max_photos_per_place
    Int max_menu_items_per_place
    Int discovery_boost_slots
    Int ai_credits_per_day
    String analytics_level
    Boolean can_sell_vouchers
    Int voucher_commission_bps "❓"
    DateTime created_at
    DateTime updated_at
    DateTime deleted_at "❓"
    String deleted_by_id "❓"
  }

  "plan_prices" {
    String id "🗝️"
    String plan_id
    String stripe_price_id
    String billing_interval
    Int amount_minor
    String currency
    Boolean is_active
    DateTime created_at
    DateTime updated_at
  }

  "billing_accounts" {
    String id "🗝️"
    String owner_user_id
    String stripe_customer_id "❓"
    String plan_id
    String plan_price_id "❓"
    String stripe_subscription_id "❓"
    String subscription_status
    DateTime current_period_start "❓"
    DateTime current_period_end "❓"
    Boolean cancel_at_period_end
    DateTime last_stripe_event_at "❓"
    DateTime last_invoice_event_at "❓"
    DateTime dunning_started_at "❓"
    DateTime checkout_open_until "❓"
    Boolean entitlements_pinned
    Int max_places
    Boolean auto_narration
    String narration_language_scope
    Int max_photos_per_place
    Int max_menu_items_per_place
    Int discovery_boost_slots
    Int ai_credits_per_day
    String analytics_level
    Boolean can_sell_vouchers
    Int voucher_commission_bps "❓"
    BigInt entitlements_version
    DateTime created_at
    DateTime updated_at
  }

  "discovery_boosts" {
    String id "🗝️"
    String billing_account_id
    String place_id
    Int weight
    DateTime starts_at
    DateTime ends_at "❓"
    String ended_reason "❓"
    DateTime created_at
  }

  "billing_events" {
    String id "🗝️"
    String stripe_event_id
    String endpoint
    Boolean livemode
    String event_type
    DateTime stripe_created_at
    String stripe_account_id "❓"
    String billing_account_id "❓"
    Json payload
    String status
    String error_log "❓"
    DateTime received_at
    DateTime processed_at "❓"
  }

  "outbox_events" {
    String id "🗝️"
    String subject
    Json payload
    String aggregate_id
    String trace_parent "❓"
    DateTime created_at
    DateTime published_at "❓"
    Int attempts
    String last_error "❓"
  }

  "processed_events" {
    String consumer "🗝️"
    String event_id "🗝️"
    DateTime processed_at
  }

  "job_runs" {
    String job_name "🗝️"
    DateTime last_started_at "❓"
    DateTime last_succeeded_at "❓"
    DateTime last_failed_at "❓"
    Int consecutive_failures
    Int last_duration_ms "❓"
    String last_error "❓"
    DateTime updated_at
  }

  "plan_prices" }o--|| "plans" : "plan"
  "billing_accounts" }o--|| "plans" : "plan"
  "billing_accounts" }o--|o "plan_prices" : "planPrice"
  "discovery_boosts" }o--|| "billing_accounts" : "billingAccount"
  "billing_events" }o--|o "billing_accounts" : "billingAccount"
```
