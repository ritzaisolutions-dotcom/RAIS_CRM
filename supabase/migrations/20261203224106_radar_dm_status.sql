-- DM-Status je Firma für das DM-Fenster (Server, service_role).
-- Tag 0 = letzter Wechsel auf „erstkontakt“, status_seit = letzte Statusänderung.
CREATE OR REPLACE FUNCTION sales.radar_dm_status(p_company_ids uuid[])
RETURNS TABLE (
  company_id uuid,
  id uuid,
  status text,
  next_touch_date date,
  status_seit date,
  tag0 date
)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT DISTINCT ON (coalesce(l.company_id, p.company_id))
    coalesce(l.company_id, p.company_id) AS company_id,
    l.id,
    l.status,
    l.next_touch_date,
    (SELECT (max(e.changed_at) AT TIME ZONE 'Europe/Berlin')::date
       FROM public.linkedin_outreach_events e WHERE e.lead_id = l.id) AS status_seit,
    (SELECT (max(e.changed_at) AT TIME ZONE 'Europe/Berlin')::date
       FROM public.linkedin_outreach_events e
       WHERE e.lead_id = l.id AND e.status_to = 'erstkontakt') AS tag0
  FROM public.linkedin_outreach l
  LEFT JOIN sales.people p ON p.id = l.person_id
  WHERE coalesce(l.company_id, p.company_id) = ANY (p_company_ids)
  ORDER BY coalesce(l.company_id, p.company_id),
    (l.person_id IS NOT NULL AND p.ist_entscheider) DESC,
    l.updated_at DESC;
$$;

REVOKE ALL ON FUNCTION sales.radar_dm_status(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION sales.radar_dm_status(uuid[]) TO service_role;
