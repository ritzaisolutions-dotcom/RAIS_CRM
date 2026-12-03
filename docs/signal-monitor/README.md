# Signal-Monitor v2

Die beiden Cloud-Aufgaben **RAIS LinkedIn-Signal-Monitor** (Mo 05:17) und
**RAIS Instagram-Signal-Monitor** (Mo 05:47) arbeiten mit den Prompts in diesem
Ordner. Quelle der Wahrheit sind diese Dateien; bei Änderungen den Prompt auf
der Aufgabenseite in claude.ai ersetzen.

- `linkedin.md`, `instagram.md`: vollständige Prompts (enthalten Katalog und DM-Fenster)
- `katalog.md`: Signal-Katalog, Bewertungsformat, Vorfilter
- `fenster.md`: DM-Fenster (Aktion je Status)

Datenmodell: Migration `20261203220141_signal_monitor_v2.sql`
(`sales.signals.stufe/code/beleg_zitat/hook/sicher/person_id`, `sales.people.wettbewerber`,
`public.linkedin_outreach.company_id/person_id`, `sales.outreach.aktion/faellig_am`,
`sales.recompute_heat_scores()`).
