-- Radar v2: der Signal-Monitor läuft im CRM (statt Claude-Routinen).
-- Stufen A/B, Beleg-Zitat, Hook, LinkedIn-Kommentare, DM-Fenster mit
-- „Als kontaktiert markieren“ direkt aus dem Radar-Tab.

-- 1. Kommentare als eigene Item-Art
ALTER TABLE sales.radar_items DROP CONSTRAINT IF EXISTS radar_items_kind_check;
ALTER TABLE sales.radar_items
  ADD CONSTRAINT radar_items_kind_check CHECK (kind IN ('post', 'comment', 'profile_change'));

-- 2. Urteil v2
ALTER TABLE sales.radar_signals
  ADD COLUMN IF NOT EXISTS stufe text,
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS beleg_zitat text,
  ADD COLUMN IF NOT EXISTS hook text,
  ADD COLUMN IF NOT EXISTS wettbewerber boolean NOT NULL DEFAULT false;
ALTER TABLE sales.radar_signals DROP CONSTRAINT IF EXISTS radar_signals_stufe_check;
ALTER TABLE sales.radar_signals
  ADD CONSTRAINT radar_signals_stufe_check CHECK (stufe IS NULL OR stufe IN ('A', 'B'));
ALTER TABLE sales.radar_signals DROP CONSTRAINT IF EXISTS radar_signals_text_len;
ALTER TABLE sales.radar_signals
  ADD CONSTRAINT radar_signals_text_len CHECK (
    (code IS NULL OR length(code) <= 80)
    AND (beleg_zitat IS NULL OR length(beleg_zitat) <= 400)
    AND (hook IS NULL OR length(hook) <= 600)
  );

-- 3. Kandidaten v2: Wettbewerber raus, DM-Liste disqualifiziert/Termin raus,
--    Entscheider bevorzugt.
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
          LEFT JOIN public.linkedin_outreach lo ON lo.person_id = pe.id
          WHERE pe.company_id = c.id
            AND nullif(trim(pe.linkedin_url), '') IS NOT NULL
            AND NOT pe.wettbewerber
            AND coalesce(lo.status, '') NOT IN ('disqualified', 'termin_gesetzt')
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
    AND NOT EXISTS (
      SELECT 1 FROM sales.people w WHERE w.company_id = b.company_id AND w.wettbewerber
    )
    AND (
      (p_company_ids IS NOT NULL AND b.company_id = ANY (p_company_ids))
      OR (
        p_company_ids IS NULL
        AND b.relationship NOT IN ('Kunde'::sales.relationship, 'Ausgeschlossen'::sales.relationship)
        AND b.pipeline_status NOT IN (
          'kunde'::sales.pipeline_status, 'disqualified'::sales.pipeline_status,
          'set_appointment'::sales.pipeline_status
        )
        AND b.icp IN ('JA', 'Grenzfall', 'offen')
      )
    )
  ORDER BY st.last_scanned_at NULLS FIRST, b.company_id
  LIMIT greatest(1, least(coalesce(p_limit, 200), 2000));
$$;

REVOKE ALL ON FUNCTION sales.radar_candidates(integer, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sales.radar_candidates(integer, uuid[]) TO service_role;

-- 4. Outreach lesen (App-Nutzer). Schreiben weiter nur über RPCs / Server.
--    (RLS-Policies der Lead-Engine erlauben authenticated bereits select/insert/update.)

-- 5. „Als kontaktiert markieren“ / „Verwerfen“ aus dem Radar-Tab.
--    SOP: Tag 0 → erstkontakt +7, Pitch → follow_up_1 +3, FU1 → follow_up_2 +4,
--    Vernetzen → connection_sent. Nichts wird versendet.
CREATE OR REPLACE FUNCTION sales.radar_outreach_done(p_outreach_id uuid, p_status text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  o sales.outreach%ROWTYPE;
  lo_id uuid;
  lo_status text;
  v_today date := sales.business_today();
BEGIN
  IF NOT sales.is_app_user() THEN
    RAISE EXCEPTION 'Nicht autorisiert' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('versendet', 'verworfen') THEN
    RAISE EXCEPTION 'Ungültiger Status' USING ERRCODE = '22023';
  END IF;

  UPDATE sales.outreach
  SET status = p_status, updated_at = now()
  WHERE id = p_outreach_id AND status IN ('entwurf', 'freigegeben')
  RETURNING * INTO o;

  IF o.id IS NULL THEN
    RETURN jsonb_build_object('ok', false);
  END IF;

  IF p_status = 'versendet' THEN
    SELECT l.id, l.status INTO lo_id, lo_status
    FROM public.linkedin_outreach l
    WHERE (o.person_id IS NOT NULL AND l.person_id = o.person_id)
       OR (o.person_id IS NULL AND l.company_id = o.company_id)
    ORDER BY l.updated_at DESC
    LIMIT 1;

    IF lo_id IS NOT NULL THEN
      IF o.aktion = 'tag0' THEN
        UPDATE public.linkedin_outreach
        SET status = 'erstkontakt', touch_stufe = 1, next_touch_date = v_today + 7
        WHERE id = lo_id;
      ELSIF o.aktion = 'pitch' THEN
        UPDATE public.linkedin_outreach
        SET status = 'follow_up_1', touch_stufe = 2, next_touch_date = v_today + 3
        WHERE id = lo_id;
      ELSIF o.aktion = 'fu' AND lo_status = 'follow_up_1' THEN
        UPDATE public.linkedin_outreach
        SET status = 'follow_up_2', touch_stufe = 3, next_touch_date = v_today + 4
        WHERE id = lo_id;
      ELSIF o.aktion = 'fu' THEN
        UPDATE public.linkedin_outreach SET next_touch_date = v_today + 4 WHERE id = lo_id;
      ELSIF o.aktion = 'vernetzen' THEN
        UPDATE public.linkedin_outreach
        SET status = 'connection_sent', touch_stufe = 0, next_touch_date = NULL
        WHERE id = lo_id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object('ok', true, 'linkedin_outreach_id', lo_id);
END;
$$;

REVOKE ALL ON FUNCTION sales.radar_outreach_done(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sales.radar_outreach_done(uuid, text) TO authenticated, service_role;
