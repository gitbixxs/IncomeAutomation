const fs = require('fs');
const https = require('https');
const path = require('path');

const WP_URL = 'https://ki-toolcheck.de/wp-json/wp/v2';
const WP_AUTH = 'Basic ' + Buffer.from('BizPunk72:ZB9c 3ows RSki MQ8A JIvU Ind5').toString('base64');
const LOGO_PATH = 'C:/Users/Administrator/.gemini/antigravity/brain/e2367067-c7c6-4374-88f4-a94430764ca2/ki_toolcheck_logo_perfect_transparent.png';

async function uploadMedia(filePath) {
  return new Promise((resolve, reject) => {
    const fileData = fs.readFileSync(filePath);
    const filename = path.basename(filePath);
    
    const req = https.request(`${WP_URL}/media`, {
      method: 'POST',
      headers: {
        'Authorization': WP_AUTH,
        'Content-Type': 'image/png',
        'Content-Disposition': `attachment; filename="${filename}"`
      }
    }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch(e) {
          reject(new Error('Failed to parse response: ' + data));
        }
      });
    });
    
    req.on('error', reject);
    req.write(fileData);
    req.end();
  });
}

async function updateSettings(logoId) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      site_logo: logoId,
      site_icon: logoId
    });
    
    const req = https.request(`${WP_URL}/settings`, {
      method: 'POST',
      headers: {
        'Authorization': WP_AUTH,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, res => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch(e) {
          reject(new Error('Failed to parse response: ' + data));
        }
      });
    });
    
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

async function run() {
  try {
    console.log('Uploading logo to WordPress Media Library...');
    const media = await uploadMedia(LOGO_PATH);
    
    if (!media.id) {
      throw new Error('Upload failed: ' + JSON.stringify(media));
    }
    
    console.log(`✅ Uploaded successfully! Media ID: ${media.id}`);
    console.log('Setting as Site Logo and Favicon (Site Icon)...');
    
    const result = await updateSettings(media.id);
    console.log(`✅ Settings updated!`);
    console.log(result);
  } catch(e) {
    console.error('Error:', e);
  }
}

run();
