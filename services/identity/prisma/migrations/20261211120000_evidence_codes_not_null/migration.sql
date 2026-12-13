-- rdm-spec §3.1, account_recoveries: evidence_codes is NOT NULL with no default; the CHECK alone let NULL through.
ALTER TABLE account_recoveries ALTER COLUMN evidence_codes SET NOT NULL;
