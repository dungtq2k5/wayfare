-- rdm-spec §3.3, synthesis_jobs: requested_langs is NOT NULL with no default; the CHECK alone let NULL through.
ALTER TABLE synthesis_jobs ALTER COLUMN requested_langs SET NOT NULL;
