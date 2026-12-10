# analytics — entity-relationship diagram

Generated from `services/analytics/prisma/schema.prisma`; never hand-edited. The rule behind each column is in [rdm-spec](../../rdm-spec.md).

```mermaid
erDiagram
  "consents" {
    String id "🗝️"
    String analytics_device_id
    String state
    String policy_version
    DateTime recorded_at
  }

  "events" {
    String id "🗝️"
    String analytics_device_id
    String session_id
    String event_type
    String trigger "❓"
    String place_id "❓"
    String lang "❓"
    String audio_tier "❓"
    Int listen_ms "❓"
    Json props
    String platform
    String app_version
    DateTime occurred_at
    DateTime received_at
  }

  "location_cell_hourly" {
    String cell "🗝️"
    DateTime bucket_start "🗝️"
    Int device_estimate
    DateTime computed_at
  }

  "place_daily_stats" {
    String place_id "🗝️"
    DateTime day "🗝️"
    Int narrations_started
    Int narrations_completed
    Int narrations_abandoned
    Int geofence_started
    Int tap_started
    Int qr_started
    BigInt listen_ms_sum
    Int listen_count
    Int opens
    DateTime computed_at
  }

  "runtime_activity_hourly" {
    String area_id "🗝️"
    DateTime bucket_start "🗝️"
    Int active_estimate
    DateTime computed_at
  }

  "activity_daily_stats" {
    DateTime day "🗝️"
    String lang "🗝️"
    String platform "🗝️"
    Int sessions
    Int active_devices_estimate
    Int narrations_started
    Int narrations_completed
    Int tier1_narrations
    Int tier1_5_narrations
    Int tier2_narrations
    Int tier3_narrations
    Int pack_installs
    Int searches
    DateTime computed_at
  }

  "rollup_days" {
    DateTime day "🗝️"
    DateTime computed_at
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

```
