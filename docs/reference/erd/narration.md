# narration — entity-relationship diagram

Generated from `services/narration/prisma/schema.prisma`; never hand-edited. The rule behind each column is in [rdm-spec](../../rdm-spec.md).

```mermaid
erDiagram
  "synthesis_jobs" {
    String id "🗝️"
    String target_type
    String target_id "❓"
    String trigger
    String source_content_hash
    String[] requested_langs
    Boolean include_audio
    Int priority
    String status
    Int total_tasks
    Int completed_tasks
    Int failed_tasks
    String requested_by_user_id "❓"
    String requested_by_device_id "❓"
    DateTime heartbeat_at "❓"
    DateTime started_at "❓"
    DateTime finished_at "❓"
    String cancelled_by_id "❓"
    String error_summary "❓"
    DateTime created_at
    DateTime updated_at
  }

  "synthesis_tasks" {
    String id "🗝️"
    String job_id
    String target_type
    String target_id "❓"
    String lang
    String source_content_hash
    String stage
    String status
    Int attempts
    String translation_provider "❓"
    String speech_provider "❓"
    String voice_id "❓"
    String cache_key "❓"
    String audio_asset_id "❓"
    String coalesced_into_task_id "❓"
    Boolean rerun_after_leader
    String last_error "❓"
    String failure_reason "❓"
    Int provider_waits
    DateTime provider_down_since "❓"
    DateTime next_attempt_at "❓"
    DateTime started_at "❓"
    DateTime finished_at "❓"
    DateTime created_at
    DateTime updated_at
  }

  "audio_assets" {
    String id "🗝️"
    String cache_key
    String lang
    String voice_id
    String provider
    String format
    String object_path
    String sha256
    Int bytes
    Int duration_ms
    Int ssml_chars
    DateTime created_at
    DateTime last_referenced_at
  }

  "translation_cache" {
    String cache_key "🗝️"
    String source_lang
    String target_lang
    String translated_text
    String provider
    Int source_chars
    DateTime created_at
    DateTime last_used_at
  }

  "pronunciation_entries" {
    String id "🗝️"
    String term
    String target_lang "❓"
    String replacement_type
    String replacement
    String alphabet "❓"
    String note "❓"
    Boolean is_active
    String created_by_id
    String updated_by_id
    DateTime created_at
    DateTime updated_at
  }

  "localization_overrides" {
    String id "🗝️"
    String target_type
    String target_id
    String lang
    String source_content_hash
    String name
    String description "❓"
    String status
    String edited_by_id
    String reverted_by_id "❓"
    DateTime created_at
    DateTime updated_at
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

  "ui_bundles" {
    String id "🗝️"
    String namespace
    String locale
    String source_hash
    String status
    String origin
    Json messages "❓"
    String[] failed_keys
    DateTime created_at
    DateTime updated_at
  }

  "synthesis_tasks" }o--|| "synthesis_jobs" : "job"
  "synthesis_tasks" }o--|o "audio_assets" : "audioAsset"
  "synthesis_tasks" }o--|o "synthesis_tasks" : "coalescedInto"
```
