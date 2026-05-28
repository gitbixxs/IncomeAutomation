const fs = require('fs');
const path = require('path');

const keywordsPath = path.join(__dirname, '..', 'config', 'keywords.json');
const data = JSON.parse(fs.readFileSync(keywordsPath, 'utf8'));

const header = ['Keyword', 'Tool Name', 'Article Type', 'Volume', 'Difficulty', 'Priority', 'Status', 'Published URL', 'Published Date'];
const rows = [header.join(';')];

data.keywords.forEach(k => {
  const row = [
    k.keyword,
    k.toolName,
    k.articleType,
    k.volume || '',
    k.difficulty || '',
    k.priority || 1,
    'Pending',
    '', // Published URL
    ''  // Published Date
  ];
  
  rows.push(row.map(c => {
    let str = String(c);
    if (str.includes(';') || str.includes(',')) {
      return '"' + str + '"';
    }
    return str;
  }).join(';'));
});

const outputPath = path.join(__dirname, '..', 'config', 'keywords_import.csv');
fs.writeFileSync(outputPath, rows.join('\n'));
console.log('CSV successfully created at:', outputPath);
