const fs = require('fs');
const data = JSON.parse(fs.readFileSync('config/affiliate-programs.json', 'utf8'));

const header = ['Name','Category','Website','Affiliate Link','Commission','Price','Key Features','Pros','Cons','Rating','Status'];
const rows = [header.join(';')];

data.tools.forEach(t => {
  const row = [
    t.name,
    t.category,
    t.website,
    '', // Affiliate Link
    t.commission,
    t.price,
    t.keyFeatures ? t.keyFeatures.replace(/;/g, ',') : '',
    t.pros ? t.pros.replace(/;/g, ',') : '',
    t.cons ? t.cons.replace(/;/g, ',') : '',
    t.rating,
    'Ready'
  ];
  
  // Wrap fields containing commas or quotes in double quotes
  rows.push(row.map(c => {
    let str = String(c);
    if (str.includes(';') || str.includes(',')) {
      return '"' + str + '"';
    }
    return str;
  }).join(';'));
});

fs.writeFileSync('config/baserow_import.csv', rows.join('\n'));
console.log('CSV successfully created at config/baserow_import.csv');
