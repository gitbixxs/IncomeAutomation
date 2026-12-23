const fs = require('fs');

function updateWorkflow(filePath) {
  if (!fs.existsSync(filePath)) return;
  
  const wf = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  let updated = 0;
  
  wf.nodes.forEach(n => {
    if (n.type === 'n8n-nodes-base.baserow' && n.parameters) {
      // Check if tableId uses the expression pointing to the Setup node for Affiliate Tools
      if (n.parameters.tableId === '={{$(\'⚙️ Setup\').item.json[\'Affiliate Tools Table ID\']}}') {
        n.parameters.tableId = 177;
        updated++;
      }
    }
  });
  
  if (updated > 0) {
    fs.writeFileSync(filePath, JSON.stringify(wf, null, 2));
    console.log(`✅ Updated ${updated} nodes in ${filePath} to use hardcoded Table ID 177`);
  } else {
    console.log(`ℹ️ No nodes needed updating in ${filePath}`);
  }
}

updateWorkflow('workflows/content_mate_affiliate.n8n.json');
updateWorkflow('workflows/seo_article_generator.json');
