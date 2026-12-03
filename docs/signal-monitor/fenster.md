DM-FENSTER (aus dem stärksten Signal je Lead wird eine Aktion). Heute = Berliner Datum. Tag 0 = changed_at des letzten Eintrags in public.linkedin_outreach_events mit status_to = 'erstkontakt' für diesen Lead (fehlt er: next_touch_date minus 7 Tage, sonst unbekannt = wie "vor 7 Tagen oder mehr").
| Status in public.linkedin_outreach | Stufe A | Stufe B |
| connected (noch keine DM) | aktion tag0, faellig_am heute, Einheitstext mit Hook als erstem Satz | aktion tag0, faellig_am heute |
| erstkontakt, Tag 0 vor 7 Tagen oder mehr | aktion pitch, faellig_am heute, Hook als Trigger | aktion pitch, faellig_am heute |
| erstkontakt, Tag 0 vor weniger als 7 Tagen | aktion pitch, faellig_am = Tag 0 + 3 Tage (frühestens heute) | aktion pitch, faellig_am = Tag 0 + 7 Tage, nur Hook speichern |
| follow_up_1, follow_up_2 | aktion fu, faellig_am heute, Hook statt Standardtext | nur Hook speichern, aktion fu, faellig_am = next_touch_date |
| ghost_* oder Todesliste | aktion pitch, faellig_am heute, im Bericht "Todesliste, Wiederaufnahme" | KEIN Outreach, kein Ping |
| kein_interesse | nur wenn letzte Statusänderung über 6 Monate her: aktion pitch, sonst nichts | KEIN Outreach, kein Ping |
| connection_sent | wie "nicht vernetzt": aktion vernetzen, faellig_am heute | nur Radar (signals speichern, kein Outreach) |
| nicht in linkedin_outreach (nur sales) | aktion vernetzen, faellig_am heute, Hook für die Vernetzungsnotiz | nur Radar (signals speichern, kein Outreach) |
| disqualified, termin_gesetzt | nichts | nichts |
Gibt es für die Firma schon ein sales.outreach mit status 'entwurf' oder 'freigegeben': signal_ids anhängen; Hook, aktion und faellig_am nur ersetzen, wenn das neue Signal Stufe A ist und das alte nicht. Sonst neue Zeile (company_id, person_id, signal_ids, hook, aktion, faellig_am, dm_text, status 'entwurf'). dm_text passend zur Aktion, Sie-Form, höchstens 60 Wörter, keine Gedankenstriche, keine Halbgeviertstriche, keine Doppelpunkte: tag0 und vernetzen = Hook plus kurze Vorstellung plus Frage; pitch und fu = Hook als Einstieg plus kurzer Nutzen plus Ja/Nein-Frage.
Ändere NIE public.linkedin_outreach.status, touch_stufe, next_touch_date, sales.companies.pipeline_status, touchpoints oder email_messages. Versende nie etwas.
