# Workflow Mirror Rules

Diese Dateien sind die verbindlichen Live-Spiegel der zuletzt aus n8n eingelesenen Workflows:

- `seo_article_generator.json`
- `tools_queue_sync_v1.n8n.json`
- `target_url_builder_v1.n8n.json`
- `review_sync_v1.n8n.json`
- `candidate_deduper_v1.n8n.json`
- `tool_master_builder_v1.n8n.json`
- `content_mate_affiliate.n8n.json`
- `content_feeder_tools_master_v1.n8n.json`
- `kt_00_catalog_api.n8n.json` (Vollspiegel; oeffentliche Katalog-API, `Remove internal fields` blendet id/timestamps/commission_note/sources_json aus — `affiliate_url` + `affiliate_program` sind oeffentlich)
- `kt_01_tool_verify.n8n.json` (verbindlicher Vollspiegel inkl. Apify-Zweig; `kt_01_tool_verify.sdk.ts` deckt nur den HTTP-Pfad ab)
- `kt_04_discovery.n8n.json`
- `kt_01b_review_callback.n8n.json` (Vollspiegel; `Generate Content` hat EN-Pass fuer `*_en`-Spalten; `Load Tool Row` vor `Publish Tool Facts` haelt Affiliate-Fallback-Werte, Decide mappt affiliate_program + commission_note aus draft_json)
- `kt_02b_en_backfill.n8n.json` (Meta-Mirror; Quelle der Wahrheit ist `kt_02b_en_backfill.sdk.ts`, manueller Workflow)
- `kt_05_admin_api.n8n.json` (Vollspiegel, 20 Nodes; Admin-Webhook Actions set_status/delete/reverify/set_affiliate/get — Affiliate-Flag als eigener `Set Affiliate Flag`-Node, weil Boolean-Spalten nicht im selben Update bedingt schreibbar; `kt_05_admin_api.sdk.ts` ist der Bau-Code)
- `kt_06_reverify_check.n8n.json` (Vollspiegel; Re-Check-Workflow mit Webhook `kt-reverify` + Schedule; `kt_06_reverify_check.sdk.ts` ist der Bau-Code)

Affiliate-Erkennung: `Research and Extract` + `Extract Apify` in KT_01 UND KT_06 (4 Kopien!) scannen die rohe Homepage auf Affiliate-/Partner-Links (Regex `(affiliate|referral|partner[- ]?program|partnerprogramm)`), fetchen bis zu 3 gefundene Programmseiten in den Corpus; das SYS-Prompt liefert `affiliate_program` (bool|null) + `affiliate_note` (<=120 Z.) + `evidence.affiliate` — Uebernahme nur bei woertlicher Evidence. Bei Aenderungen am Extract-Code ALLE 4 Kopien mitziehen.

Regel:

- Wenn Workflows aus n8n eingelesen werden, wird das Repo auf diesen Live-Stand synchronisiert.
- Weitere Aenderungen muessen immer auf dem zuletzt eingelesenen Live-Stand basieren.
- Alte lokale JSON-Zwischenstaende sind nicht die Quelle der Wahrheit.

Hinweise:

- `seo_article_generator.json` bleibt aus historischen Gruenden ohne `.n8n.json` im Dateinamen.
- Nicht per MCP lesbare Workflows koennen nicht automatisch ins Repo gespiegelt werden.
