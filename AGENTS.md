# KI-Toolcheck Agent Rules

## Mission
`ki-toolcheck.de` wird zur DACH-Entscheidungsplattform fuer KI-Tools neu gebaut (Finder, Vergleich, DSGVO-Check, Preis-Radar) mit frueh eingefuehrtem Premium-Modell (Erfahrung aus Taktly/Dranly). Das Repo heisst historisch `IncomeAutomation`.

## Entscheidungen (2026-12-23)
- Komplett neuer Bau, WordPress ist kein Muss. Ziel: eigene Coolify-App nach Taktly/Dranly-Template (Next.js, next-intl, Better Auth, Drizzle, Stripe, Coolify-Postgres, siehe `Dranly/AGENTS.md`).
- Katalog-/Content-Daten liegen in n8n Data Tables (Prefix `kt_`). Nutzer-/Abo-Daten (Better Auth, Stripe) brauchen weiterhin Postgres auf Coolify; das ist die einzige Ausnahme.
- Nur Tools aus dem aktuellen Einsatz: n8n, Coolify, GitHub, HuggingFace, Apify, Telegram, FFmpeg-Service, Zernio, Beehiiv, Stripe, Cloudflare. Baserow wird abgeloest.
- Premium frueh: Freemium (Finder/Vergleich frei, Alerts/Stack-Export/Rabatte Premium). Stripe-Konto wird geteilt -> `metadata.app="kitc"` und `kitc_*` Lookup-Keys verwenden (Lektion aus Dranly).
- Qualitaetsregel: kein Artikel ohne menschliche Freigabe (Telegram), keine KI-Massenartikel.
- Domain: Neubau laeuft auf `ki-toolcheck.de` (WordPress wird beim Cutover abgeloest). Alte Inhalte werden NICHT migriert (veraltet); keine Redirect-Migration der 35 Posts.
- Preise wie Dranly: Monatlich 3 EUR, Jaehrlich 18 EUR, Lifetime 54 EUR (Lookup-Keys `kitc_monthly`, `kitc_yearly`, `kitc_lifetime`).

## n8n Data Tables (Projekt gt3ZfIs4gxoFTKxG, angelegt 2026-12-23)
- `kt_tools` fXCLMkEsFxkLb1hi (47 Seed-Zeilen, status=seed, dsgvo_status=unknown; Preise/DSGVO/Features NICHT erfunden, muessen per Research-Workflow + Telegram-Freigabe verifiziert werden)
- `kt_tool_features` 5dD2ilXETPJDTa6k, `kt_use_cases` vefQD8QdB3YA4pkj, `kt_content_queue` 3Y72jmbbGVTyia9q, `kt_price_history` KecCWt17PorPAT0A, `kt_clicks_daily` iNrAidROFMe3NVTF
- Klick-Rohdaten (/go/<tool>) liegen in der App-Postgres; n8n bekommt nur Tagesaggregate. Newsletter-Leads liegen in Beehiiv, nicht in n8n.

## Ist-Stand vor Relaunch (2026-12-23)
- WordPress live: 35 Posts, 16 Seiten, letzter Post 2026-07-21. Alle 13 KI-Toolcheck-n8n-Workflows inaktiv (zuletzt geaendert 2026-06-16 bis 2026-07-17).
- Baserow DB 51: `Keywords` (180, 112 Zeilen: 21 Published/25 Processing/66 Pending), `Tool Candidates` (478, 99 Zeilen), `Tools Master` (479) und `Tools` (480) sind LEER. Export: `data/baserow_export/*.json`.
- Datenqualitaet Candidates: 67 von 67 Quellen sind Hacker-News "Show HN"; 65 von 67 mit DACH-Relevanz "low", 53 ohne Preisseite. Viele Treffer sind keine echten Business-Tools (z.B. Hobbyprojekte). Die HN-Quelle taugt nicht als Hauptquelle; Kuratierung/Research noetig.
- Bestehende Reviews sind generisch (Template-Titel "Das innovative KI-Tool fuer ..."); vor Relaunch pruefen, konsolidieren oder umschreiben.
- Workflow-Spiegel: `workflows/*.n8n.json` (siehe `workflows/README.md`), Stand Juli, gesichert im Commit "Snapshot vor Relaunch".

- KT_02b_EN_Backfill dhYeAVpKxhPjVBjF (manuell, inaktiv): uebersetzt belegte DE-Felder aller verified Tools ohne content_en_json ins Englische. kt_tools hat EN-Spalten: tagline_en, best_for_en, pros_en_json, cons_en_json, content_en_json (App faellt bei leer auf DE zurueck).

## n8n-Hinweise
- Data Tables existieren bereits fuer SF/TTS-Projekte (`sf_*`, `tts_*`). Der MCP kann Tabellen/Spalten anlegen und Zeilen hinzufuegen/lesen, aber NICHT Zeilen aendern/loeschen und keine Tabellen loeschen -> Updates/Deletes ueber Workflows (Data-Table-Node). Testtabellen vermeiden, da nicht loeschbar.
- Namensschema neu: `KT_*` Workflows, `kt_*` Tabellen.
- LEKTION Code-Node: `this.helpers.httpRequest` liefert NUR den Body — keine Header, keine Redirects (Optionen wie followRedirect/returnFullResponse werden ignoriert). Fuer Redirect-Aufloesung/Header IMMER echten HTTP-Request-Node nehmen (HEAD, options.redirect.redirect.followRedirects=false, response.response.fullResponse+neverError). dataTable-Node-Filter kennt kein `contains` -> alle Zeilen laden und im Code-Node filtern. `new URL`/`searchParams` ist im Code-Node-Sandbox kaputt -> URLs per String/Regex bereinigen. Telegram-Node braucht parse_mode='HTML' + Escapes fuer & und < (Markdown-Default bricht an `_` in Workflow-Namen).
- 2026-12-23 KT_04_Discovery Nhlj9fniUtFmpRtc VEROEFFENTLICHT (activeVersion 2f6ea64d, SDK workflows/kt_04_discovery.sdk.ts + Vollspiegel kt_04_discovery.n8n.json, Schedule taeglich 07:30): PH GraphQL (Env PH_TOKEN auf Coolify-n8n) + GitHub Awesome-Lists (mahseema/awesome-ai-tools, e2b-dev/awesome-ai-agents, Regex auf Markdown-Links, cap 80) -> Dedupe Slug/Name -> HEAD-Resolve /r/-Links (onError continueErrorOutput auf Node-Ebene gegen DNS-Fehler) -> Domain-Dedupe + Name<->Domain-Sanity-Check bei GitHub-Quellen (verhindert Fehlzuordnungen) -> LLM-Filter Qwen2.5-72B in 40er-Chunks, max_tokens 4000 (Chunk-Fehler -> _error-Item, kein stiller Verlust) -> If-Nodes auf _error routen an Notify Error, Shortener-Blocklist, Affiliate-Subdomains (get./try./affiliate.) auf Apex gemappt, insert status=seed -> Telegram (parse_mode HTML, retry+continueRegularOutput). PH-Token wurde im Chat gepostet -> Rotation empfohlen.
- 2026-12-23 KT_01_Tool_Verify P5USmmP9fZ8TLnT3 republished (activeVersion bd227338 — enthaelt needs_review-Fix: war beim MCP-Paste faelschlich 'needs_review: false' statt 'grounded > 0' -> Lauf #16638 ohne Telegram; Tools per KT_Fix_Pending_Review (archiviert) auf seed zurueckgesetzt; SDK kt_01_tool_verify.sdk.ts ist NUR der HTTP-Pfad — Vollspiegel inkl. Apify-Zweig in kt_01_tool_verify.n8n.json). activeVersion 73eb18ac: content_key jetzt 'v'+t<id|slug<=40>+'-'+yyyymmdd statt 'v-<voller slug>-<datum>' activeVersion 7f5028c9 (2026-12-26; f4236f5a + UI-Normalisierung nachpublishiert): Load Seed Tools limit 3->10, Research and Extract parallelisiert (3 Worker, deadline 52s) und verarbeitet bis 3 pending_review erreicht sind (weitere Items bleiben 'seed' -> 'Kontingent erreicht'); bei corpus<400 Jina-Reader-Fallback (https://r.jina.ai/<url>, kostenlos ohne Key, rendert JS-SPAs; Cloudflare-403-Hosts wie claude.ai bleiben needs_manual). LLM-Timeout 90s->30s (60s Node-Limit). — LEKTION: Telegram callback_data max 64 Bytes, lange Discovery-Slugs (UUID im Slug) brachen 'kt:a:v-<slug>-<datum>' -> BUTTON_DATA_INVALID, Send Review Request 400 in Lauf #16687; Fix-Lauf KT_Fix_Queue_16687 (archiviert) setzte 3 Tools auf seed + Queue-Rows auf rejected, Neulauf #16689 gruen: Research auf bis zu 13 URLs (Pricing + /privacy, /datenschutz, /legal, /dpa, /security, /trust), corpus 34000, corpus_excerpt 16000 in draft_json, frankfurter.app FX (fxCache, Waehrung validiert /^[A-Z]{3}$/, Guard price>0, EUR -> price_from_eur sonst price_note "ab X USD pro Monat (ca. Y EUR)"). LEKTION: setNodeParameter /jsCode ersetzt den GESAMTEN Node-Code — immer erst Live-Stand pullen und mergen (Privacy-URLs + corpus_excerpt gingen beim Pricing-Push kurz verloren, jetzt in beiden Extract-Nodes drin).

## Roadmap
- Phase 0 (erledigt 2026-12-23): Repo-Snapshot committet, `.gitignore` fuer tmp/audit, Baserow-Export, diese Datei.
- Live 2026-12-23: KT_00_Catalog_API l2GMRedmN6b5dtfJ (aktiv), KT_01_Tool_Verify P5USmmP9fZ8TLnT3 (veroeffentlicht, activeVersion 7f5028c9, Schedule 09:00, bis 10 Seeds/Lauf, min. 3 Reviews/Tag), KT_01b_Review_Callback upJgQsNq0ynj7Wvc (aktiv, activeVersion 402d702f — EN-Pass in eigenem Node 'Translate EN' zwischen Generate Content und Publish Tool Content ausgelagert, weil zwei sequentielle LLM-Calls das 60s-Task-Timeout sprengten (Fehllauf #16690); Publish Tool Content schreibt *_en-Spalten, Confirm meldet en_ok von Translate EN; Bot-Credential WuX91vmTZgePE2LM, Chat-ID 376793850). Repo github.com/gitbixxs/KI-Toolcheck (privat). Coolify: App ki-toolcheck 3abimt6y1qlt61vhdsedp3cc (Staging sslip.io), DB kitc-db 3rlsrwxgrhi8ipgdulvsqlq3 (running, Backup taeglich).
- Erkenntnis Verify-Test: Grounding (nur woertlich belegte Fakten) funktioniert; ChatGPT/Claude/Gemini/Perplexity/Le Chat sind per einfachem HTTP nicht lesbar (JS-SPA/403). Dafuer JS-Rendering (Apify Website Content Crawler) ergaenzen, bevor der Schedule aktiviert wird. Getestete 6 Tools stehen auf needs_manual.
- Phase 1 (begonnen 2026-12-23: Tabellen + Seed-Liste fertig; offen: Verify-Workflow, Publish-Workflow): Data Tables (`kt_tools`, `kt_tool_features`, `kt_use_cases`, `kt_content_queue`, `kt_leads`, `kt_clicks`), Verify-/Publish-Workflows mit Telegram-Freigabe, kuratierte Tool-Startliste (50 DACH-relevante Tools).
- Phase 2: Neue Coolify-App (Template Dranly): Startseite, Tool-Karten, Vergleich.
- Phase 3: Finder-Quiz, `/go/<tool>`-Redirect mit Tracking, Beehiiv-Anbindung, Stripe-Premium.
- Phase 4: Preis-Radar, Shorts aus Tool-Daten, Wochenreport.

## Regeln
- Secrets nie in Chat oder Commits.
- Erst committen nach Review/Verify; Push nur auf Anweisung bzw. End-of-Day-Sync.
