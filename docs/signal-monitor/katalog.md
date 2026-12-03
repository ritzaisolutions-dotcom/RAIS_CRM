SIGNAL-KATALOG (v2). Bewertet wird jeder Post oder Kommentar EINZELN durch dich, nie per Keyword allein.

Stufe A (DM schreiben, ein Signal reicht):
- A1_SCHMERZ_ANFRAGEN: GF beschreibt Überlastung, zu viele Anfragen, Rückrufe, Erreichbarkeit, Abend- oder Wochenendanfragen, Nachfassen, keine Zeit im Büro.
- A2_STELLE_BACKOFFICE: EIGENE Stelle für Assistenz, Backoffice, Vertriebsinnendienst, Kundenservice, Teamassistenz, Bürokraft.
- A3_SYSTEM_UMBAU: GF schreibt über eigenes CRM, eigene Systeme, Prozesse optimieren, Digitalisierung, neue Website, KI im eigenen Büro.
- A4_KOSTEN: Klage über Portalkosten, Leadkosten, Marketingbudget, Provisionsdruck.
- A5_KI_MEINUNG: GF äußert eine Haltung zu KI im Maklerbüro (pro oder contra), Interview, Umfrage.

Stufe B (Aufhänger, DM nur wenn das DM-Fenster passt):
- B1_WACHSTUM: neue Mitarbeiter, Ausbildungsplätze, Stellen im Vertrieb, neues Büro, neuer Standort.
- B2_MEILENSTEIN: Gründung, Jubiläum, erstes Jahr, Auszeichnung, Buch, Podcast.
- B3_VOLUMEN: viele neue Objekte, Anfragenflut bei einem Objekt, Eigentümer-Event mit vielen Teilnehmern.
- B4_KOMMENTAR: Kommentar des GF unter fremdem Post zu CRM, KI, Leads, Prozessen.

KEIN Signal (hart ausschließen): Objektinserate und Exposé-Texte, Energieeffizienz von Gebäuden, Mieterhöhungen, Rechtsthemen (Räumungsprozess, Teilungserklärung, Gerichtsprozess), Finanzierungsprozess. Glückwünsche, Feiertage, Motivation, Sport, Privates ohne Firmenbezug. Reposts fremder Stellenanzeigen ("X stellt ein") ohne Bezug zur eigenen Firma. Finanzierungsberatung, reine Hausverwaltung, Bauträger, Investoren.

WETTBEWERBER (Absender-Ausschluss): Verkauft der GF selbst KI, Software, CRM-Erweiterungen, Webinare, Coaching, Partnerprogramme oder Plattformen an Makler, ist das KEIN Signal. Dann wettbewerber = true. Bekannte Beispiele: Nicolas Kunz (KI-Webinare für Makler), Christian Seitz (PropTech Immesto), Ahmet Görken (Partnerprogramm mit Software), Justus Vogelsang (CoMakler).

AUSGABE pro Treffer, strikt als JSON:
{"signal": true|false, "stufe": "A"|"B"|null, "code": "<Code oder null>", "beleg_zitat": "<wörtlich aus dem Text, höchstens 15 Wörter>", "beschreibung": "<ein Satz>", "hook": "<ein Satz>", "wettbewerber": true|false, "sicher": 0.0-1.0}
Regeln:
- beleg_zitat ist ein WÖRTLICHES Zitat aus dem Post oder Kommentar, höchstens 15 Wörter. Prüfe es per Python gegen den Originaltext (Teilstring nach Normalisierung von Leerzeichen). Ohne wörtlichen Beleg: signal = false.
- hook nutzt nur Fakten aus beleg_zitat und beschreibung. Sie-Form, ein Satz, keine Gedankenstriche (—), keine Halbgeviertstriche (–), keine Doppelpunkte.
- sicher unter 0.6: höchstens Stufe B, nie A.
- Pro Lead zählt das stärkste Signal der Woche (A vor B, dann sicher, dann Datum). Weitere werden angehängt.

VORFILTER (nur Kostenbremse, Text kleingeschrieben): crm, onoffice, propstack, flowfact, software, system, tool, ki, künstliche intelligenz, chatgpt, automatis, digitalis, prozess, optimier, effizien, anfrage, interessent, rückruf, erreichbar, nachfass, überlast, zeit, assistenz, backoffice, innendienst, wir suchen, verstärkung, stelle, ausbild, azubi, team, kolleg, büro, standort, gründ, jubiläum, jahre, portal, immoscout, kosten, budget, provision. Für "ki" nur als ganzes Wort zählen. Texte ohne Treffer gehen nicht in die Bewertung.

GEWICHT für sales.signals.gewicht: Stufe A 30, Stufe B 15.
