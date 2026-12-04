-- Durable, once-only contextual closing notices per contract and participant.
-- The public Data API cannot read or write these acknowledgements directly.
CREATE TABLE IF NOT EXISTS public.closing_guidance_receipts (
  contract_id uuid NOT NULL REFERENCES public.lead_contracts(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.lead_intake(id) ON DELETE CASCADE,
  event_key text NOT NULL
    CHECK (length(event_key) BETWEEN 1 AND 140
      AND event_key ~ '^[a-z0-9:_-]+$'),
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (contract_id, lead_id, event_key)
);
ALTER TABLE public.closing_guidance_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.closing_guidance_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.closing_guidance_receipts TO service_role;
COMMENT ON TABLE public.closing_guidance_receipts IS
  'Per-party informational milestone acknowledgements. Do not authorize contract, guarantee, payments or signature.';
