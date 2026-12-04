-- Radar: wöchentliche Social-Scans (LinkedIn/Instagram via Apify), KI-Bewertung
-- (Mistral) und Heat Score je Lead.
--
-- Ablauf: radar_runs (Apify-Lauf) → radar_items (Posts/Profiländerungen) →
-- radar_signals (Urteil je Item). Echte Kaufsignale landen zusätzlich in
-- sales.signals (gemeinsam mit der Lead-Engine) und setzen die Wiedervorlage
-- über sales.log_touch auf heute. Schreiben nur service_role (Server).

-- ---------------------------------------------------------------------------
-- 1. Tabellen
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sales.radar_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL CHECK (platform IN ('linkedin', 'instagram')),
  actor_id text NOT NULL,
  apify_run_id text,
  dataset_id text,
  trigger text NOT NULL CHECK (trigger IN ('weekly', 'manual')),
  targets jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'collected', 'failed')),
  item_count integer NOT NULL DEFAULT 0,
  error text CHECK (error IS NULL OR length(error) <= 2000),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS radar_runs_status_idx ON sales.radar_runs (status, started_at DESC);

CREATE TABLE IF NOT EXISTS sales.radar_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES sales.companies(id) ON DELETE CASCADE,
  run_id uuid REFERENCES sales.radar_runs(id) ON DELETE SET NULL,
  platform text NOT NULL CHECK (platform IN ('linkedin', 'instagram')),
  kind text NOT NULL CHECK (kind IN ('post', 'profile_change')),
  external_id text NOT NULL CHECK (length(external_id) <= 500),
  url text,
  posted_at timestamptz,
  text text CHECK (text IS NULL OR length(text) <= 8000),
  raw jsonb,
  analyzed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, external_id)
);
CREATE INDEX IF NOT EXISTS radar_items_pending_idx ON sales.radar_items (company_id) WHERE analyzed_at IS NULL;
CREATE INDEX IF NOT EXISTS radar_items_company_idx ON sales.radar_items (company_id, posted_at DESC);

CREATE TABLE IF NOT EXISTS sales.radar_profile_state (
  company_id uuid NOT NULL REFERENCES sales.companies(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('linkedin', 'instagram')),
  snapshot jsonb,
  last_scanned_at timestamptz,
  PRIMARY KEY (company_id, platform)
);

CREATE TABLE IF NOT EXISTS sales.radar_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES sales.companies(id) ON DELETE CASCADE,
  item_id uuid NOT NULL UNIQUE REFERENCES sales.radar_items(id) ON DELETE CASCADE,
  is_buying_signal boolean NOT NULL,
  signal_type text CHECK (signal_type IS NULL OR length(signal_type) <= 80),
  confidence integer NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 100),
  gewicht integer NOT NULL DEFAULT 0 CHECK (gewicht BETWEEN 0 AND 100),
  summary text CHECK (summary IS NULL OR length(summary) <= 2000),
  dm_opener text CHECK (dm_opener IS NULL OR length(dm_opener) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  dismissed_at timestamptz,
  dismissed_by uuid
);
CREATE INDEX IF NOT EXISTS radar_signals_company_idx ON sales.radar_signals (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS radar_signals_created_idx ON sales.radar_signals (created_at DESC);

-- ---------------------------------------------------------------------------
-- 2. RLS: lesen für App-Nutzer, schreiben nur service_role
-- ---------------------------------------------------------------------------
ALTER TABLE sales.radar_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.radar_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.radar_profile_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.radar_signals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS radar_runs_select ON sales.radar_runs;
CREATE POLICY radar_runs_select ON sales.radar_runs
  FOR SELECT TO authenticated USING ((SELECT sales.is_app_user()));
DROP POLICY IF EXISTS radar_items_select ON sales.radar_items;
CREATE POLICY radar_items_select ON sales.radar_items
  FOR SELECT TO authenticated USING ((SELECT sales.is_app_user()));
DROP POLICY IF EXISTS radar_profile_state_select ON sales.radar_profile_state;
CREATE POLICY radar_profile_state_select ON sales.radar_profile_state
  FOR SELECT TO authenticated USING ((SELECT sales.is_app_user()));
DROP POLICY IF EXISTS radar_signals_select ON sales.radar_signals;
CREATE POLICY radar_signals_select ON sales.radar_signals
  FOR SELECT TO authenticated USING ((SELECT sales.is_app_user()));

GRANT SELECT ON sales.radar_runs, sales.radar_items, sales.radar_profile_state, sales.radar_signals
  TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON sales.radar_runs, sales.radar_items, sales.radar_profile_state, sales.radar_signals
  TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Kandidaten für einen Scan: ein Profil-Link je Plattform und Lead,
--    zuletzt gescannte zuletzt. Ohne p_company_ids nur aktive Leads.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION sales.radar_candidates(
  p_limit integer,
  p_company_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (company_id uuid, platform text, url text, last_scanned_at timestamptz)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  WITH base AS (
    SELECT
      c.id AS company_id,
      'linkedin'::text AS platform,
      nullif(trim(coalesce(
        (SELECT pe.linkedin_url FROM sales.people pe
          WHERE pe.company_id = c.id AND nullif(trim(pe.linkedin_url), '') IS NOT NULL
          ORDER BY pe.ist_entscheider DESC, pe.created_at LIMIT 1),
        c.linkedin_url
      )), '') AS url,
      c.relationship, c.pipeline_status, c.icp
    FROM sales.companies c
    UNION ALL
    SELECT c.id, 'instagram'::text, nullif(trim(c.instagram_url), ''),
      c.relationship, c.pipeline_status, c.icp
    FROM sales.companies c
  )
  SELECT b.company_id, b.platform, b.url, st.last_scanned_at
  FROM base b
  LEFT JOIN sales.radar_profile_state st
    ON st.company_id = b.company_id AND st.platform = b.platform
  WHERE b.url IS NOT NULL
    AND (
      (b.platform = 'linkedin' AND b.url ILIKE '%linkedin.com/%')
      OR (b.platform = 'instagram' AND b.url ILIKE '%instagram.com/%')
    )
    AND (
      (p_company_ids IS NOT NULL AND b.company_id = ANY (p_company_ids))
      OR (
        p_company_ids IS NULL
        AND b.relationship NOT IN ('Kunde'::sales.relationship, 'Ausgeschlossen'::sales.relationship)
        AND b.pipeline_status NOT IN ('kunde'::sales.pipeline_status, 'disqualified'::sales.pipeline_status)
        AND b.icp <> 'RAUS'
      )
    )
  ORDER BY st.last_scanned_at NULLS FIRST, b.company_id
  LIMIT greatest(1, least(coalesce(p_limit, 200), 2000));
$$;

REVOKE ALL ON FUNCTION sales.radar_candidates(integer, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sales.radar_candidates(integer, uuid[]) TO service_role;

-- ---------------------------------------------------------------------------
-- 4. Signal verwerfen (App-Nutzer): Urteil bleibt sichtbar als verworfen,
--    der Beitrag zum Heat Score fällt weg. Die Wiedervorlage bleibt (append-only).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION sales.radar_dismiss_signal(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_item uuid;
BEGIN
  IF NOT sales.is_app_user() THEN
    RAISE EXCEPTION 'Nicht autorisiert' USING ERRCODE = '42501';
  END IF;

  UPDATE sales.radar_signals
  SET dismissed_at = now(), dismissed_by = auth.uid()
  WHERE id = p_id AND dismissed_at IS NULL
  RETURNING item_id INTO v_item;

  IF v_item IS NULL THEN
    RETURN;
  END IF;

  DELETE FROM sales.signals WHERE hash = 'radar:' || v_item::text;
END;
$$;

REVOKE ALL ON FUNCTION sales.radar_dismiss_signal(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sales.radar_dismiss_signal(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Heat Score (0–100) aus Signalen, Status, Reaktion, ICP und Funkstille.
--    Kunden / Kein Interesse / ICP raus → NULL.
-- ---------------------------------------------------------------------------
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
  FROM c, sig, reply, last_contact;
$$;

GRANT EXECUTE ON FUNCTION sales.lead_heat(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. v_leads + v_leads_by_list um heat_score erweitern (nur am Ende anhängen)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW sales.v_leads WITH (security_invoker = true) AS
 SELECT s.company_id,
    s.name AS firma,
    p.id AS person_id,
    p.name AS entscheider,
    s.stadt,
    s.crm_system AS crm,
    s.anfragen_pro_woche AS "anfragen/woche",
    s.naechster_touch,
    c.pipeline_status AS status,
    s.relationship,
    c.kategorie,
    s.tage_seit_touch,
    s.letzter_touch_at AS letzter_touch_am,
    s.letzter_kanal,
    lk.kanal AS letzter_kontakt_kanal,
    lk.occurred_at AS letzter_kontakt_am,
    pk.kanal AS vorheriger_kontakt_kanal,
    p.telefon AS tel,
    c.telefon AS firma_telefon,
    p.email,
    p.linkedin_url AS person_linkedin_url,
    s.company_linkedin_url AS linkedin_company_url,
    COALESCE(p.linkedin_url, s.company_linkedin_url) AS linkedin_url,
    s.inserate_aktiv,
    s.mitarbeiterzahl,
    s.meta_ads,
    c.website,
    c.instagram_url,
    c.facebook_url,
    c.xing_url,
    c.youtube_url,
    c.tiktok_url,
    c.quelle,
    c.quell_url,
    c.created_at,
    sales.contact_attempts(c.id) AS kontaktversuche,
    opp.stage AS opp_stage,
    c.icp,
    c.notion_id,
    sales.lead_heat(c.id) AS heat_score
   FROM sales.v_company_status s
     JOIN sales.companies c ON c.id = s.company_id
     LEFT JOIN LATERAL ( SELECT pe.id, pe.company_id, pe.name, pe.rolle, pe.email, pe.telefon,
            pe.linkedin_url, pe.ist_entscheider, pe.created_at, pe.notion_id
           FROM sales.people pe
          WHERE pe.company_id = s.company_id
          ORDER BY pe.ist_entscheider DESC, pe.created_at
         LIMIT 1) p ON true
     LEFT JOIN LATERAL ( SELECT t.kanal, t.occurred_at
           FROM sales.touchpoints t
          WHERE t.company_id = s.company_id AND t.voided_at IS NULL
            AND t.kanal = ANY (ARRAY['call'::sales.touch_kanal, 'email'::sales.touch_kanal, 'dm'::sales.touch_kanal, 'sms'::sales.touch_kanal, 'meeting'::sales.touch_kanal])
          ORDER BY t.occurred_at DESC
         LIMIT 1) lk ON true
     LEFT JOIN LATERAL ( SELECT t.kanal
           FROM sales.touchpoints t
          WHERE t.company_id = s.company_id AND t.voided_at IS NULL
            AND t.kanal = ANY (ARRAY['call'::sales.touch_kanal, 'email'::sales.touch_kanal, 'dm'::sales.touch_kanal, 'sms'::sales.touch_kanal, 'meeting'::sales.touch_kanal])
          ORDER BY t.occurred_at DESC
         OFFSET 1
         LIMIT 1) pk ON true
     LEFT JOIN LATERAL ( SELECT o.stage
           FROM sales.opportunities o
          WHERE o.company_id = s.company_id AND (o.stage = ANY (ARRAY['offen'::sales.opp_stage, 'angebot_raus'::sales.opp_stage]))
          ORDER BY o.created_at DESC
         LIMIT 1) opp ON true;

CREATE OR REPLACE VIEW sales.v_leads_by_list WITH (security_invoker = true) AS
 SELECT v.company_id, v.firma, v.person_id, v.entscheider, v.stadt, v.crm, v."anfragen/woche",
    v.naechster_touch, v.status, v.relationship, v.kategorie, v.tage_seit_touch, v.letzter_touch_am,
    v.letzter_kanal, v.letzter_kontakt_kanal, v.letzter_kontakt_am, v.vorheriger_kontakt_kanal,
    v.tel, v.firma_telefon, v.email, v.person_linkedin_url, v.linkedin_company_url, v.linkedin_url,
    v.inserate_aktiv, v.mitarbeiterzahl, v.meta_ads, v.website, v.instagram_url, v.facebook_url,
    v.xing_url, v.youtube_url, v.tiktok_url, v.quelle, v.quell_url, v.created_at, v.kontaktversuche,
    v.opp_stage,
    m.list_id,
    v.icp,
    v.notion_id,
    v.heat_score
   FROM sales.v_leads v
     JOIN sales.lead_list_members m ON m.company_id = v.company_id;

GRANT SELECT ON sales.v_leads TO authenticated;
GRANT SELECT ON sales.v_leads_by_list TO authenticated;
