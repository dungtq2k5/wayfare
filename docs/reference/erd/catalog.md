# catalog — entity-relationship diagram

Generated from `services/catalog/prisma/schema.prisma`; never hand-edited. The rule behind each column is in [rdm-spec](../../rdm-spec.md).

```mermaid
erDiagram
  "places" {
    String id "🗝️"
    String kind
    String owner_user_id "❓"
    String public_code
    String category_id
    String area_id
    String name_vi
    String description_vi
    String content_hash
    Geography location
    String address_vi "❓"
    Int trigger_radius_m
    Int narration_priority
    Boolean auto_narration_enabled
    Int discovery_boost
    DateTime discovery_boost_changed_at "❓"
    Int price_band "❓"
    String menu_currency
    String phone "❓"
    String website_url "❓"
    String status
    DateTime status_changed_at
    String inactive_reason "❓"
    DateTime activation_requested_at "❓"
    DateTime published_at "❓"
    BigInt sync_version
    String created_by_id
    DateTime created_at
    DateTime updated_at
    DateTime deleted_at "❓"
    String deleted_by_id "❓"
  }

  "place_submissions" {
    String id "🗝️"
    String kind
    String place_id "❓"
    String owner_user_id
    String status
    Json payload
    Int payload_schema_version
    String base_editable_hash "❓"
    Json base_snapshot "❓"
    String category_code_override "❓"
    DateTime submitted_at
    DateTime reviewed_at "❓"
    String reviewed_by_id "❓"
    String decision_note "❓"
    String internal_note "❓"
    DateTime created_at
    DateTime updated_at
  }

  "categories" {
    String id "🗝️"
    String code
    String applies_to
    String icon
    Int sort_order
    Boolean is_active
    DateTime created_at
    DateTime updated_at
  }

  "areas" {
    String id "🗝️"
    String code
    String name_vi
    Geography boundary
    Geography center
    Int default_zoom
    Boolean is_active
    Int sort_order
    DateTime created_at
    DateTime updated_at
  }

  "place_localizations" {
    String place_id "🗝️"
    String lang "🗝️"
    String name
    String description
    String source_content_hash
    String translation_source
    String audio_status
    String audio_source_content_hash "❓"
    String audio_asset_id "❓"
    String audio_object_path "❓"
    String audio_sha256 "❓"
    Int audio_bytes "❓"
    Int audio_duration_ms "❓"
    String voice_id "❓"
    DateTime created_at
    BigInt sync_version
    DateTime updated_at
  }

  "place_photos" {
    String id "🗝️"
    String place_id
    Int sort_order
    Json variants
    String original_sha256
    String alt_text_vi "❓"
    String uploaded_by_id
    DateTime created_at
    DateTime updated_at
  }

  "menu_items" {
    String id "🗝️"
    String place_id
    String name_vi
    String description_vi "❓"
    String content_hash
    Int price_minor "❓"
    Int sort_order
    Boolean is_available
    DateTime created_at
    DateTime updated_at
  }

  "menu_item_localizations" {
    String menu_item_id "🗝️"
    String lang "🗝️"
    String name
    String description "❓"
    String source_content_hash
    String translation_source
    BigInt sync_version
    DateTime updated_at
  }

  "tours" {
    String id "🗝️"
    String public_code
    String area_id
    String title_vi
    String description_vi
    String content_hash
    Json cover_variants "❓"
    Int estimated_minutes
    Int distance_m
    Boolean is_premium
    String status
    String inactive_reason "❓"
    DateTime activation_requested_at "❓"
    BigInt sync_version
    String created_by_id
    DateTime created_at
    DateTime updated_at
    DateTime deleted_at "❓"
    String deleted_by_id "❓"
  }

  "tour_localizations" {
    String tour_id "🗝️"
    String lang "🗝️"
    String title
    String description
    String source_content_hash
    String translation_source
    BigInt sync_version
    DateTime updated_at
  }

  "tour_stops" {
    String tour_id "🗝️"
    Int position "🗝️"
    String place_id
  }

  "public_codes" {
    String code "🗝️"
    String target_type
    String target_id
  }

  "pending_uploads" {
    String id "🗝️"
    String purpose
    String uploader_user_id
    String object_path
    String declared_content_type
    Int max_bytes
    DateTime expires_at
    DateTime confirmed_at "❓"
    DateTime confirm_claimed_at "❓"
    String sniffed_content_type "❓"
    Int bytes "❓"
    String sha256 "❓"
    Json variants "❓"
    DateTime consumed_at "❓"
    DateTime created_at
  }

  "place_qr_scans_daily" {
    String place_id "🗝️"
    DateTime day "🗝️"
    Int scans
  }

  "place_opening_hours" {
    String id "🗝️"
    String place_id
    Int weekday "❓"
    DateTime specific_date "❓"
    DateTime opens_at "❓"
    DateTime closes_at "❓"
    Boolean is_closed
  }

  "orphaned_objects" {
    String object_path "🗝️"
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

  "owner_entitlements" {
    String owner_user_id "🗝️"
    BigInt entitlements_version
    Boolean auto_narration
    String narration_language_scope
    Int max_places
    DateTime updated_at
  }

  "favorites" {
    String device_id "🗝️"
    String place_id "🗝️"
    String user_id "❓"
    DateTime created_at
  }

  "map_packs" {
    String id "🗝️"
    String area_id
    Int version
    String status
    String pmtiles_object_path
    String pmtiles_sha256
    BigInt pmtiles_bytes
    String pack_sha256
    String style_object_path
    String dark_style_object_path "❓"
    Json assets
    String source
    DateTime source_date
    Int min_zoom
    Int max_zoom
    String build_tool
    DateTime objects_deleted_at "❓"
    DateTime published_at "❓"
    DateTime retired_at "❓"
    String created_by_id
    DateTime created_at
    DateTime updated_at
  }

  "places" }o--|| "categories" : "category"
  "places" }o--|| "areas" : "area"
  "place_submissions" }o--|o "places" : "place"
  "place_localizations" }o--|| "places" : "place"
  "place_photos" }o--|| "places" : "place"
  "menu_items" }o--|| "places" : "place"
  "menu_item_localizations" }o--|| "menu_items" : "menuItem"
  "tours" }o--|| "areas" : "area"
  "tour_localizations" }o--|| "tours" : "tour"
  "tour_stops" }o--|| "tours" : "tour"
  "tour_stops" }o--|| "places" : "place"
  "place_qr_scans_daily" }o--|| "places" : "place"
  "place_opening_hours" }o--|| "places" : "place"
  "favorites" }o--|| "places" : "place"
  "map_packs" }o--|| "areas" : "area"
```
