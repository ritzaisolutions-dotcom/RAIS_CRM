-- Signal-Monitor v2: Stufen A/B mit Beleg-Zitat, Wettbewerber-Flag,
-- Verknüpfung der DM-Liste mit sales, DM-Fenster im Outreach,
-- Heat Score ohne Notiz-Touches als Kontakt.

-- 1. sales.signals: Bewertung pro Treffer
ALTER TABLE sales.signals
  ADD COLUMN IF NOT EXISTS stufe text,
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS beleg_zitat text,
  ADD COLUMN IF NOT EXISTS hook text,
  ADD COLUMN IF NOT EXISTS sicher numeric,
  ADD COLUMN IF NOT EXISTS person_id uuid REFERENCES sales.people(id) ON DELETE SET NULL;

ALTER TABLE sales.signals DROP CONSTRAINT IF EXISTS signals_stufe_check;
ALTER TABLE sales.signals
  ADD CONSTRAINT signals_stufe_check CHECK (stufe IS NULL OR stufe IN ('A', 'B'));
ALTER TABLE sales.signals DROP CONSTRAINT IF EXISTS signals_sicher_check;
ALTER TABLE sales.signals
  ADD CONSTRAINT signals_sicher_check CHECK (sicher IS NULL OR (sicher >= 0 AND sicher <= 1));
CREATE INDEX IF NOT EXISTS signals_stufe_idx ON sales.signals (stufe, gefunden_am DESC);

-- 2. sales.people: Wettbewerber (verkauft selbst KI/Software/Coaching an Makler)
ALTER TABLE sales.people
  ADD COLUMN IF NOT EXISTS wettbewerber boolean NOT NULL DEFAULT false;
GRANT UPDATE (wettbewerber) ON sales.people TO authenticated;

-- 3. DM-Liste mit sales verknüpfen
ALTER TABLE public.linkedin_outreach
  ADD COLUMN IF NOT EXISTS company_id uuid REFERENCES sales.companies(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS person_id uuid REFERENCES sales.people(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS linkedin_outreach_company_idx ON public.linkedin_outreach (company_id);

-- 5. sales.outreach: Aktion und Fälligkeit aus dem DM-Fenster
ALTER TABLE sales.outreach
  ADD COLUMN IF NOT EXISTS aktion text,
  ADD COLUMN IF NOT EXISTS faellig_am date;
ALTER TABLE sales.outreach DROP CONSTRAINT IF EXISTS outreach_aktion_check;
ALTER TABLE sales.outreach
  ADD CONSTRAINT outreach_aktion_check
  CHECK (aktion IS NULL OR aktion IN ('tag0', 'pitch', 'fu', 'vernetzen'));

-- 4. Heat Score: nur echte Kontakte (Anruf, E-Mail, DM, SMS, Meeting) zählen
--    für Funkstille. Notizen (z. B. Import-Notizen) zählen nicht. Wettbewerber → NULL.
CREATE OR REPLACE FUNCTION sales.lead_heat(p_company_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH c AS (
    SELECT pipeline_status, relationship, icp
    FROM sales.companies
    WHERE id = p_company_id
  ),
  comp AS (
    SELECT EXISTS (
      SELECT 1 FROM sales.people pe
      WHERE pe.company_id = p_company_id AND pe.wettbewerber
    ) AS w
  ),
  sig AS (
    SELECT coalesce(sum(
      x.gewicht * CASE WHEN x.age <= 14 THEN 1.0 WHEN x.age <= 30 THEN 0.7 ELSE 0.4 END
    ), 0) AS pts
    FROM (
      SELECT s.gewicht,
        sales.business_today()
          - coalesce(s.signal_datum, (s.gefunden_am AT TIME ZONE 'Europe/Berlin')::date) AS age
      FROM sales.signals s
      WHERE s.company_id = p_company_id
    ) x
    WHERE x.age <= 60
  ),
  reply AS (
    SELECT EXISTS (
      SELECT 1 FROM sales.touchpoints t
      WHERE t.company_id = p_company_id
        AND t.voided_at IS NULL
        AND t.kanal <> 'note'::sales.touch_kanal
        AND t.occurred_at >= now() - interval '14 days'
        AND (
          t.ergebnis IN ('gespraech_ohne_termin'::sales.touch_ergebnis, 'termin_gebucht'::sales.touch_ergebnis)
          OR (t.kanal = 'email'::sales.touch_kanal AND t.notiz LIKE 'Eingehende E-Mail%')
        )
    ) AS r
  ),
  last_contact AS (
    SELECT max(t.occurred_at) AS lt
    FROM sales.touchpoints t
    WHERE t.company_id = p_company_id
      AND t.voided_at IS NULL
      AND t.kanal IN (
        'call'::sales.touch_kanal, 'email'::sales.touch_kanal, 'dm'::sales.touch_kanal,
        'sms'::sales.touch_kanal, 'meeting'::sales.touch_kanal
      )
  )
  SELECT CASE
    WHEN c.relationship IN ('Kunde'::sales.relationship, 'Ausgeschlossen'::sales.relationship)
      OR c.pipeline_status IN ('kunde'::sales.pipeline_status, 'disqualified'::sales.pipeline_status)
      OR c.icp = 'RAUS'
      OR comp.w
      THEN NULL
    ELSE greatest(0, least(100, round(
      least(sig.pts, 60)
      + CASE c.pipeline_status::text
          WHEN 'closed' THEN 30
          WHEN 'set_appointment' THEN 25
          WHEN 'callback' THEN 15
          WHEN 'kontaktiert' THEN 5
          ELSE 0
        END
      + CASE WHEN reply.r THEN 20 ELSE 0 END
      + CASE c.icp WHEN 'JA' THEN 10 WHEN 'Grenzfall' THEN 3 ELSE 0 END
      - CASE
          WHEN last_contact.lt IS NOT NULL AND last_contact.lt < now() - interval '30 days'
            THEN floor(extract(epoch FROM (now() - interval '30 days' - last_contact.lt)) / 604800)
          ELSE 0
        END
    )))::integer
  END
  FROM c, comp, sig, reply, last_contact;
$$;

GRANT EXECUTE ON FUNCTION sales.lead_heat(uuid) TO authenticated, service_role;

-- Gespeicherten Score (Lead-Engine / Cockpit) aus derselben Formel neu rechnen.
CREATE OR REPLACE FUNCTION sales.recompute_heat_scores()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH u AS (
    UPDATE sales.companies c
    SET heat_score = h.score, heat_updated_at = now()
    FROM (SELECT id, sales.lead_heat(id) AS score FROM sales.companies) h
    WHERE h.id = c.id AND c.heat_score IS DISTINCT FROM h.score
    RETURNING 1
  )
  SELECT count(*)::integer FROM u;
$$;

REVOKE ALL ON FUNCTION sales.recompute_heat_scores() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sales.recompute_heat_scores() TO service_role;
