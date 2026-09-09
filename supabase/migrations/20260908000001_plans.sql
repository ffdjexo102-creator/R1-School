-- R1 University Plans + Entitlements
-- Creates user_subscriptions as server-side source of truth.
-- Launch trial is NOT a persisted subscription — it is a time-window overlay.

-- Enum checks via CHECK constraints (avoid enum type churn)
CREATE TABLE IF NOT EXISTS public.user_subscriptions (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan TEXT NOT NULL CHECK (plan IN ('FREE','MAX','X-MAX','ULTRA MAX')) DEFAULT 'FREE',
  billing_period TEXT NOT NULL CHECK (billing_period IN ('monthly','3months','yearly')) DEFAULT 'monthly',
  status TEXT NOT NULL CHECK (status IN ('active','trial','expired')) DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION public.handle_user_subscriptions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_subscriptions_updated_at ON public.user_subscriptions;
CREATE TRIGGER trg_user_subscriptions_updated_at
  BEFORE UPDATE ON public.user_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.handle_user_subscriptions_updated_at();

-- Enable RLS
ALTER TABLE public.user_subscriptions ENABLE ROW LEVEL SECURITY;

-- Users can read their own subscription
DROP POLICY IF EXISTS user_subscriptions_select_own ON public.user_subscriptions;
CREATE POLICY user_subscriptions_select_own
  ON public.user_subscriptions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- No direct INSERT/UPDATE/DELETE for anon/authenticated — only service_role via API
-- (intentionally no policies for INSERT/UPDATE/DELETE for authenticated)
-- Service role bypasses RLS, so API using service_role can manage rows

-- Grant SELECT to authenticated (needed for policy)
GRANT SELECT ON public.user_subscriptions TO authenticated;
-- No grants for INSERT/UPDATE/DELETE to anon/authenticated

-- Index for lookups
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_plan ON public.user_subscriptions(plan);

-- Comment
COMMENT ON TABLE public.user_subscriptions IS 'Server-side source of truth for plan entitlements. Launch trial is a time-window overlay, not a persisted plan.';
