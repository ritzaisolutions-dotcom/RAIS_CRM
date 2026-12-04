-- Radar-Tab „Heute anschreiben“: offene Outreach-Entwürfe mit stärkstem Signal
-- und DM-Status. Nur für App-Nutzer, liest public.linkedin_outreach mit.
CREATE OR REPLACE FUNCTION sales.radar_outreach_queue()
RETURNS TABLE (
  id uuid,
  company_id uuid,
  firma text,
  stadt text,
  person_name text,
  linkedin_url text,
  aktion text,
  faellig_am date,
  hook text,
  dm_text text,
  stufe text,
  code text,
  beleg_zitat text,
  beschreibung text,
  quelle text,
  signal_url text,
  signal_datum date,
  dm_status text,
  heat_score integer,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT sales.is_app_user() THEN
    RAISE EXCEPTION 'Nicht autorisiert' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    o.id, o.company_id, c.name, c.stadt, p.name, p.linkedin_url,
    o.aktion, o.faellig_am, o.hook, o.dm_text,
    s.stufe, s.code, s.beleg_zitat, s.beschreibung, s.quelle, s.url,
    coalesce(s.signal_datum, (s.gefunden_am AT TIME ZONE 'Europe/Berlin')::date),
    lo.status,
    sales.lead_heat(o.company_id),
    o.created_at
  FROM sales.outreach o
  JOIN sales.companies c ON c.id = o.company_id
  LEFT JOIN sales.people p ON p.id = o.person_id
  LEFT JOIN LATERAL (
    SELECT sg.* FROM sales.signals sg
    WHERE sg.id = ANY (o.signal_ids)
    ORDER BY sg.stufe NULLS LAST, sg.sicher DESC NULLS LAST, sg.signal_datum DESC NULLS LAST
    LIMIT 1
  ) s ON true
  LEFT JOIN LATERAL (
    SELECT l.status FROM public.linkedin_outreach l
    WHERE (o.person_id IS NOT NULL AND l.person_id = o.person_id)
       OR (o.person_id IS NULL AND l.company_id = o.company_id)
    ORDER BY l.updated_at DESC LIMIT 1
  ) lo ON true
  WHERE o.status IN ('entwurf', 'freigegeben')
    AND NOT EXISTS (SELECT 1 FROM sales.people w WHERE w.company_id = o.company_id AND w.wettbewerber)
  ORDER BY coalesce(s.stufe, 'Z'), o.faellig_am NULLS LAST, o.created_at
  LIMIT 300;
END;
$$;

REVOKE ALL ON FUNCTION sales.radar_outreach_queue() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION sales.radar_outreach_queue() TO authenticated, service_role;
