/**
 * modify_workflow_affiliate.js
 * 
 * Modifies the copied content_mate_baserow workflow to become an
 * Affiliate Content Machine for KI-Tool Reviews.
 * 
 * Changes:
 * 1. Rename workflow
 * 2. Add "review" path to Switch node
 * 3. Add Schedule trigger for reviews
 * 4. Add "review" Set node
 * 5. Add "Get Next Tool" Baserow node (placeholder table ID)
 * 6. Rewrite Script prompt (Message a model3) for KI-Tool Reviews
 * 7. Rewrite Caption prompt (Message a model) with Affiliate-Link reference
 */

const fs = require('fs');
const path = require('path');

const WF_PATH = path.join(__dirname, '..', 'workflows', 'content_mate_affiliate.n8n.json');
const wf = JSON.parse(fs.readFileSync(WF_PATH, 'utf8'));

// ============================================================
// 1. RENAME WORKFLOW
// ============================================================
wf.name = '💰 KI-Toolcheck Affiliate Machine v1.0';
console.log('✅ Workflow renamed');

// ============================================================
// 2. ADD "review" OUTPUT TO SWITCH NODE
// ============================================================
const switchNode = wf.nodes.find(n => n.name === 'Switch');
if (switchNode && switchNode.parameters && switchNode.parameters.rules) {
  const existingRules = switchNode.parameters.rules.values || switchNode.parameters.rules;
  // Check if review rule already exists
  const hasReview = JSON.stringify(existingRules).includes('review');
  if (!hasReview) {
    // Add a new rule for "review"
    if (Array.isArray(switchNode.parameters.rules.values)) {
      switchNode.parameters.rules.values.push({
        conditions: {
          conditions: [
            {
              leftValue: "={{ $json.mode }}",
              rightValue: "review",
              operator: { type: "string", operation: "equals" }
            }
          ]
        },
        renameOutput: true,
        outputKey: "review"
      });
    }
    console.log('✅ Added "review" rule to Switch node');
  } else {
    console.log('⚠️ Switch already has review rule');
  }
}

// ============================================================
// 3. ADD "review" SET NODE
// ============================================================
const reviewSetNode = {
  parameters: {
    assignments: {
      assignments: [
        { id: "review-mode", name: "mode", value: "review", type: "string" }
      ]
    },
    options: {}
  },
  type: "n8n-nodes-base.set",
  typeVersion: 3.4,
  position: [1500, 5200],
  id: "review-set-" + Date.now().toString(36),
  name: "review"
};

// Check if review set node already exists
if (!wf.nodes.find(n => n.name === 'review')) {
  wf.nodes.push(reviewSetNode);
  console.log('✅ Added "review" Set node');
}

// ============================================================
// 4. ADD SCHEDULE TRIGGER FOR REVIEWS (3x/week: Mon, Wed, Fri at 10:00)
// ============================================================
const reviewSchedule = {
  parameters: {
    rule: {
      interval: [
        {
          triggerAtDay: [1, 3, 5],
          triggerAtHour: 10,
          triggerAtMinute: 0
        }
      ]
    }
  },
  type: "n8n-nodes-base.scheduleTrigger",
  typeVersion: 1.2,
  position: [1200, 5200],
  id: "review-schedule-" + Date.now().toString(36),
  name: "Schedule review"
};

if (!wf.nodes.find(n => n.name === 'Schedule review')) {
  wf.nodes.push(reviewSchedule);
  console.log('✅ Added review Schedule Trigger');
}

// ============================================================
// 5. ADD "Get Next Tool" BASEROW NODE
// ============================================================
const getNextTool = {
  parameters: {
    authentication: "databaseToken",
    tableId: "={{$('⚙️ Setup').item.json['Affiliate Tools Table ID']}}",
    limit: 1,
    additionalOptions: {
      filters: {
        fields: [
          {
            field: "Status",
            operator: "contains",
            value: "Ready"
          }
        ]
      },
      order: {
        fields: [
          {
            field: "id",
            direction: "+"
          }
        ]
      }
    }
  },
  type: "n8n-nodes-base.baserow",
  typeVersion: 1,
  position: [2960, 5200],
  id: "get-next-tool-" + Date.now().toString(36),
  name: "Get Next Tool",
  credentials: {
    baserowTokenApi: {
      id: "JuZarMJSEq64Nigl",
      name: "Baserow Token account"
    }
  }
};

if (!wf.nodes.find(n => n.name === 'Get Next Tool')) {
  wf.nodes.push(getNextTool);
  console.log('✅ Added "Get Next Tool" Baserow node');
}

// ============================================================
// 6. REWRITE SCRIPT PROMPT (Message a model3)
// ============================================================
const scriptNode = wf.nodes.find(n => n.name === 'Message a model3');
if (scriptNode) {
  const newScriptPrompt = `={{ JSON.stringify({
  "model": "Qwen/Qwen2.5-72B-Instruct",
  "messages": [
    {
      "role": "system",
      "content": "Du bist ein erfahrener Tech-Reviewer, der KI-Tools für ein deutschsprachiges Publikum testet und bewertet. Erstelle ein packendes Kurzformat-Review-Skript für TikTok und YouTube Shorts.\\n\\nSTRUKTUR:\\n1. HOOK (erste 3 Sekunden): Provokante Frage, überraschendes Ergebnis oder kontroverser Take. Beispiele: 'Dieses Tool ersetzt 5 andere...', 'Hör auf zu viel für [Kategorie] zu bezahlen...', 'In 30 Sekunden zeige ich dir warum [Tool] [Vorteil]...'\\n2. WAS IST ES? (5 Sek): Tool kurz vorstellen, was es macht, für wen es ist.\\n3. LIVE-DEMO BESCHREIBUNG (10-15 Sek): Beschreibe was man auf dem Bildschirm sehen würde – konkrete Features und Ergebnisse. Nutze die Visual Context Daten falls vorhanden.\\n4. PRO UND CONTRA (5-8 Sek): Ehrliche Bewertung, mindestens 1 Pro und 1 Contra.\\n5. FAZIT + CTA (5 Sek): Bewertung auf einer Skala, und sage: 'Den Link findest du in meiner Bio' oder 'Link in der Beschreibung'.\\n\\nREGELN:\\n- AUSSCHLIESSLICH auf Deutsch schreiben.\\n- NUR das Skript ausgeben, keine Meta-Kommentare.\\n- KEINE Emojis, KEIN Markdown, KEINE Sonderzeichen.\\n- Energisch und authentisch, aber KEIN übertriebener Hype.\\n- Erwähne den Preis.\\n- Erwähne die Zielgruppe (für wen lohnt es sich?).\\n- WORTLIMIT: Ungefähr " + (($('Get Next Tool').item.json['Video Duration'] || 30) * 2.2).toFixed(0) + " Wörter."
    },
    {
      "role": "user",
      "content": "Erstelle ein Review-Skript für folgendes KI-Tool:\\n\\nTOOL-NAME: " + ($('Get Next Tool').item.json['Name'] || 'Unbekanntes Tool') + "\\nKATEGORIE: " + ($('Get Next Tool').item.json['Category'] || 'KI-Tool') + "\\nPREIS: " + ($('Get Next Tool').item.json['Price'] || 'Preis unbekannt') + "\\nKEY FEATURES: " + ($('Get Next Tool').item.json['Key Features'] || 'Keine Features angegeben') + "\\nVORTEILE: " + ($('Get Next Tool').item.json['Pros'] || 'Keine') + "\\nNACHTEILE: " + ($('Get Next Tool').item.json['Cons'] || 'Keine') + "\\nBEWERTUNG: " + ($('Get Next Tool').item.json['Rating'] || '?') + "/10\\nZIELGRUPPE: " + ($('Get Next Tool').item.json['Target Audience'] || 'Allgemein') + "\\nALTERNATIVEN: " + ($('Get Next Tool').item.json['Alternatives'] || 'Keine') + "\\n\\nVISUELLER KONTEXT (was auf dem Bildschirm gezeigt wird):\\n" + (($('Vision Analysis').first().json.choices && $('Vision Analysis').first().json.choices[0].message.content) || 'Kein visueller Kontext verfügbar') + "\\n\\nWICHTIG: Das Skript MUSS auf Deutsch sein und ungefähr " + (($('Get Next Tool').item.json['Video Duration'] || 30) * 2.2).toFixed(0) + " Wörter lang sein."
    }
  ],
  "max_tokens": 1000,
  "temperature": 0.7
}) }}`;

  scriptNode.parameters.jsonBody = newScriptPrompt;
  console.log('✅ Script prompt rewritten for KI-Tool Reviews (German)');
}

// ============================================================
// 7. REWRITE CAPTION PROMPT (Message a model) WITH AFFILIATE LINK
// ============================================================
const captionNode = wf.nodes.find(n => n.name === 'Message a model');
if (captionNode) {
  const newCaptionPrompt = `={{ JSON.stringify({
  "model": "Qwen/Qwen2.5-72B-Instruct",
  "messages": [
    {
      "role": "system",
      "content": "Du bist ein Senior Social Media & SEO Experte für den deutschsprachigen Raum. Erstelle hochgradig optimierte Captions für ein KI-Tool-Review-Video.\\n\\nWICHTIGE REGELN:\\n1. Jede Caption muss das Tool beim Namen nennen.\\n2. Jede Caption muss einen Call-to-Action enthalten: 'Link in Bio' oder 'Link in der Beschreibung'.\\n3. Die YouTube Caption muss 3-4 relevante Hashtags enthalten (#KITools #AIReview etc.).\\n4. Die Threads Caption darf max 500 Zeichen haben und genau 1 Hashtag.\\n5. Die Instagram Caption muss 4-5 Hashtags enthalten.\\n6. Erwähne den Preis oder 'kostenlos testen' wenn es einen Free-Plan gibt.\\n7. Jede Caption muss neugierig machen und zum Klicken auf den Link motivieren.\\n\\nANTWORT: AUSSCHLIESSLICH als JSON-Objekt mit den Feldern: 'YouTube short title', 'YouTube short caption', 'Threads caption', 'Instagram caption'."
    },
    {
      "role": "user",
      "content": "Erstelle Captions für dieses KI-Tool-Review:\\n\\nTool: " + ($('Get Next Tool').item.json['Name'] || 'KI-Tool') + "\\nKategorie: " + ($('Get Next Tool').item.json['Category'] || 'KI') + "\\nPreis: " + ($('Get Next Tool').item.json['Price'] || '') + "\\nBewertung: " + ($('Get Next Tool').item.json['Rating'] || '') + "/10\\nKey Features: " + ($('Get Next Tool').item.json['Key Features'] || '') + "\\nVorteile: " + ($('Get Next Tool').item.json['Pros'] || '') + "\\n\\nSkript-Zusammenfassung: " + ($('Message a model3').item.json.choices[0].message.content || '').substring(0, 500)
    }
  ],
  "max_tokens": 1000,
  "temperature": 0.7
}) }}`;

  captionNode.parameters.jsonBody = newCaptionPrompt;
  console.log('✅ Caption prompt rewritten with Affiliate-Link CTAs (German)');
}

// ============================================================
// 8. ADD "Update Tool Status" NODE (mark as Published after posting)
// ============================================================
const updateToolStatus = {
  parameters: {
    authentication: "databaseToken",
    operation: "update",
    tableId: "={{$('⚙️ Setup').item.json['Affiliate Tools Table ID']}}",
    rowId: "={{ $('Get Next Tool').item.json.id }}",
    fieldsUi: {
      fieldValues: [
        { fieldId: "Status", fieldValue: "Published" },
        { fieldId: "Published Date", fieldValue: "={{ $now }}" }
      ]
    }
  },
  type: "n8n-nodes-base.baserow",
  typeVersion: 1,
  position: [4256, 5200],
  id: "update-tool-status-" + Date.now().toString(36),
  name: "Update Tool Status",
  credentials: {
    baserowTokenApi: {
      id: "JuZarMJSEq64Nigl",
      name: "Baserow Token account"
    }
  }
};

if (!wf.nodes.find(n => n.name === 'Update Tool Status')) {
  wf.nodes.push(updateToolStatus);
  console.log('✅ Added "Update Tool Status" node');
}

// ============================================================
// SAVE MODIFIED WORKFLOW
// ============================================================
fs.writeFileSync(WF_PATH, JSON.stringify(wf, null, 2), 'utf8');
console.log('\n🎉 Workflow saved to: ' + WF_PATH);
console.log('📊 Total nodes: ' + wf.nodes.length);

// Summary
console.log('\n=== SUMMARY ===');
console.log('New nodes added:');
console.log('  - "review" (Set node)');
console.log('  - "Schedule review" (Schedule Trigger)');
console.log('  - "Get Next Tool" (Baserow query)');
console.log('  - "Update Tool Status" (Baserow update)');
console.log('Modified nodes:');
console.log('  - "Switch" (added review rule)');
console.log('  - "Message a model3" (script prompt → KI-Tool Review DE)');
console.log('  - "Message a model" (caption prompt → Affiliate CTAs DE)');
console.log('\n⚠️  MANUAL STEPS NEEDED:');
console.log('  1. Create "Affiliate Tools" table in Baserow');
console.log('  2. Add table ID to Setup row as "Affiliate Tools Table ID"');
console.log('  3. Connect "Schedule review" → "review" → "Switch" in n8n editor');
console.log('  4. Connect "Switch" review output → "Get Next Tool" → existing pipeline');
console.log('  5. Connect end of publish pipeline → "Update Tool Status"');
console.log('  6. Set up Link-in-Bio (Linktree/Beacons) with affiliate links');
