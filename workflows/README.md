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
- `kt_01_tool_verify.n8n.json` (verbindlicher Vollspiegel inkl. Apify-Zweig; `kt_01_tool_verify.sdk.ts` deckt nur den HTTP-Pfad ab)
- `kt_04_discovery.n8n.json`
- `kt_01b_review_callback.n8n.json` (Vollspiegel; `Generate Content` hat EN-Pass fuer `*_en`-Spalten)
- `kt_02b_en_backfill.n8n.json` (Meta-Mirror; Quelle der Wahrheit ist `kt_02b_en_backfill.sdk.ts`, manueller Workflow)
- `kt_05_admin_api.n8n.json` (Vollspiegel; Admin-Webhook set_status/delete/reverify; `kt_05_admin_api.sdk.ts` ist der Bau-Code)
- `kt_06_reverify_check.n8n.json` (Vollspiegel; Re-Check-Workflow mit Webhook `kt-reverify` + Schedule; `kt_06_reverify_check.sdk.ts` ist der Bau-Code)

Regel:

- Wenn Workflows aus n8n eingelesen werden, wird das Repo auf diesen Live-Stand synchronisiert.
- Weitere Aenderungen muessen immer auf dem zuletzt eingelesenen Live-Stand basieren.
- Alte lokale JSON-Zwischenstaende sind nicht die Quelle der Wahrheit.

Hinweise:

- `seo_article_generator.json` bleibt aus historischen Gruenden ohne `.n8n.json` im Dateinamen.
- Nicht per MCP lesbare Workflows koennen nicht automatisch ins Repo gespiegelt werden.
