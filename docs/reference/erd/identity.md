# identity — entity-relationship diagram

Generated from `services/identity/prisma/schema.prisma`; never hand-edited. The rule behind each column is in [rdm-spec](../../rdm-spec.md).

```mermaid
erDiagram
  "users" {
    String id "🗝️"
    String email
    Boolean is_email_verified
    String password_hash "❓"
    String full_name "❓"
    String preferred_locale
    DateTime owner_verified_at "❓"
    Boolean is_locked
    DateTime locked_until "❓"
    String lock_reason "❓"
    DateTime tokens_valid_after "❓"
    DateTime credentials_changed_at "❓"
    DateTime email_bounced_at "❓"
    DateTime last_login_at "❓"
    DateTime created_at
    DateTime updated_at
    DateTime deleted_at "❓"
    String deleted_by_id "❓"
    DateTime erased_at "❓"
  }

  "devices" {
    String id "🗝️"
    String secret_hash
    String user_id "❓"
    DateTime claimed_at "❓"
    String platform
    String app_version
    String os_version "❓"
    String content_locale
    String ui_locale "❓"
    String push_token "❓"
    DateTime last_seen_at
    DateTime revoked_at "❓"
    DateTime created_at
    DateTime updated_at
  }

  "device_packs" {
    String device_id "🗝️"
    String area_id "🗝️"
    DateTime created_at
  }

  "area_pack_pushes" {
    String area_id "🗝️"
    Int map_pack_version "❓"
    BigInt content_version
    DateTime pushed_at
  }

  "sessions" {
    String id "🗝️"
    String user_id
    String device_id "❓"
    String family_id
    String refresh_token_hash
    String client
    String ip "❓"
    String user_agent "❓"
    DateTime expires_at
    DateTime rotated_at "❓"
    DateTime revoked_at "❓"
    String revoked_reason "❓"
    DateTime created_at
  }

  "roles" {
    String id "🗝️"
    String code
    String name
    String description "❓"
    Boolean is_system
    DateTime created_at
    DateTime updated_at
  }

  "permissions" {
    String code "🗝️"
    String group
    String description
    Boolean is_retired
    DateTime created_at
    DateTime updated_at
  }

  "user_roles" {
    String user_id "🗝️"
    String role_id "🗝️"
    DateTime created_at
  }

  "role_permissions" {
    String role_id "🗝️"
    String permission_code "🗝️"
  }

  "legal_acceptances" {
    String id "🗝️"
    String user_id "❓"
    String device_id "❓"
    String document
    String version
    DateTime accepted_at
    String ip "❓"
  }

  "action_tokens" {
    String id "🗝️"
    String user_id
    String purpose
    String token_hash
    String target_email
    DateTime expires_at
    DateTime used_at "❓"
    DateTime invalidated_at "❓"
    String ip "❓"
    String user_agent "❓"
    DateTime created_at
  }

  "user_identities" {
    String id "🗝️"
    String user_id
    String provider
    String subject
    String email_at_link
    DateTime created_at
  }

  "email_deliveries" {
    String id "🗝️"
    String template
    String recipient_user_id "❓"
    String event_id
    String to_email_masked "❓"
    String to_email_hash "❓"
    String provider
    String provider_message_id "❓"
    String status
    String bounce_type "❓"
    DateTime status_changed_at
    DateTime created_at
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

  "audit_logs" {
    String id "🗝️"
    String event_id
    DateTime occurred_at
    String service
    String actor_type
    String actor_user_id "❓"
    String actor_device_id "❓"
    String action
    String resource_type
    String resource_id "❓"
    Json metadata
    String ip "❓"
    String user_agent "❓"
    DateTime created_at
  }

  "notifications" {
    String id "🗝️"
    String recipient_user_id
    String type
    Json data
    String event_id
    DateTime read_at "❓"
    DateTime created_at
    DateTime expires_at
  }

  "owner_registrations" {
    String id "🗝️"
    String user_id
    String status
    String business_name
    String business_address
    String business_registration_no "❓"
    String contact_name
    String contact_phone
    String national_id_ciphertext "❓"
    String national_id_last4 "❓"
    String applicant_note "❓"
    DateTime submitted_at
    DateTime reviewed_at "❓"
    String reviewed_by_id "❓"
    String decision_note "❓"
    String internal_note "❓"
    DateTime pii_redacted_at "❓"
    DateTime created_at
    DateTime updated_at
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

  "account_recoveries" {
    String id "🗝️"
    String user_id
    String status
    String requested_email
    String[] evidence_codes
    String support_reference
    String opened_by_id
    String approved_by_id "❓"
    String decision_note "❓"
    DateTime hold_until "❓"
    String cancel_token_hash "❓"
    DateTime expires_at
    DateTime completed_at "❓"
    DateTime created_at
    DateTime updated_at
  }

  "users" }o--|o "users" : "deletedBy"
  "devices" }o--|o "users" : "user"
  "device_packs" }o--|| "devices" : "device"
  "sessions" }o--|| "users" : "user"
  "sessions" }o--|o "devices" : "device"
  "user_roles" }o--|| "users" : "user"
  "user_roles" }o--|| "roles" : "role"
  "role_permissions" }o--|| "roles" : "role"
  "role_permissions" }o--|| "permissions" : "permission"
  "legal_acceptances" }o--|o "users" : "user"
  "legal_acceptances" }o--|o "devices" : "device"
  "action_tokens" }o--|| "users" : "user"
  "user_identities" }o--|| "users" : "user"
  "email_deliveries" }o--|o "users" : "recipientUser"
  "audit_logs" }o--|o "users" : "actorUser"
  "notifications" }o--|| "users" : "recipient"
  "owner_registrations" }o--|| "users" : "user"
  "owner_registrations" }o--|o "users" : "reviewedBy"
  "account_recoveries" }o--|| "users" : "user"
  "account_recoveries" }o--|| "users" : "openedBy"
  "account_recoveries" }o--|o "users" : "approvedBy"
```
