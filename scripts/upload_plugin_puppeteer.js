const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new' });
  const page = await browser.newPage();
  
  try {
    console.log('Navigating to login...');
    await page.goto('https://ki-toolcheck.de/wp-admin/plugin-install.php', { waitUntil: 'networkidle2' });
    
    console.log('Logging in...');
    await page.type('#user_login', 'BizPunk72');
    await page.type('#user_pass', 'f^vA0PUd$lFzAqeBDd');
    await page.click('#wp-submit');
    await page.waitForNavigation({ waitUntil: 'networkidle2' });
    
    console.log('Navigating to upload page...');
    await page.goto('https://ki-toolcheck.de/wp-admin/plugin-install.php?tab=upload', { waitUntil: 'networkidle2' });
    
    console.log('Uploading zip...');
    const fileInput = await page.$('input[type="file"]');
    await fileInput.uploadFile('C:\\Users\\Administrator\\Documents\\GitHub\\IncomeAutomation\\kitc-hero-injector.zip');
    
    console.log('Clicking Install Now...');
    await page.click('#install-plugin-submit');
    await page.waitForNavigation({ waitUntil: 'networkidle2' });
    
    console.log('Activating Plugin or Replacing...');
    try {
      const replaceButton = await page.$('.button-primary[value="Replace current with uploaded"], .button-primary[value="Aktuelle Version mit hochgeladener ersetzen"]');
      if (replaceButton) {
        console.log('Found replace button, clicking...');
        await replaceButton.click();
        await page.waitForNavigation({ waitUntil: 'networkidle2' });
      }
    } catch (e) { console.log('No replace button found.'); }

    try {
      await page.click('a.button-primary[href*="action=activate"]');
      await page.waitForNavigation({ waitUntil: 'networkidle2' });
    } catch (e) {
      console.log('Could not click activate directly. It might already be activated or require manual activation.');
    }
    
    console.log('Success!');
  } catch (err) {
    console.error('Error:', err);
    await page.screenshot({ path: 'puppeteer_error.png' });
  } finally {
    await browser.close();
  }
})();
