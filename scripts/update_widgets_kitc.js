const https = require('https');
const fs = require('fs');
const path = require('path');

function loadEnvFromFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function requestJson(method, url, headers, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const bodyStr = body ? JSON.stringify(body) : null;
    const req = https.request(
      {
        method,
        hostname: u.hostname,
        path: u.pathname + u.search,
        headers: {
          ...headers,
          ...(bodyStr ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bodyStr) } : {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(JSON.parse(text));
            } catch (e) {
              reject(new Error(`Parse error (${res.statusCode}): ${text.slice(0, 200)}`));
            }
            return;
          }
          reject(new Error(`HTTP ${res.statusCode}: ${text.slice(0, 400)}`));
        });
      }
    );
    req.on('error', reject);
    req.setTimeout(60000, () => req.destroy(new Error('Timeout')));
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function updateWidget(id, content) {
  const wpAuth = process.env.WP_AUTH;
  if (!wpAuth) throw new Error('WP_AUTH missing in .env');
  const url = `https://ki-toolcheck.de/wp-json/wp/v2/widgets/${id}?context=edit`;
  return requestJson('PUT', url, { Authorization: wpAuth }, { instance: { raw: { content } } });
}

async function run() {
  loadEnvFromFile(path.join(__dirname, '..', '.env'));

  const getArg = (name) => {
    const prefix = `--${name}=`;
    const found = process.argv.find((a) => a.startsWith(prefix));
    return found ? found.slice(prefix.length) : null;
  };

  async function autoFindMediaUrl(search) {
    try {
      const url = `https://ki-toolcheck.de/wp-json/wp/v2/media?search=${encodeURIComponent(search)}&per_page=10`;
      const res = await requestJson('GET', url, {}, null);
      if (!Array.isArray(res) || res.length === 0) return null;
      const sorted = res
        .slice()
        .sort((a, b) => String(b.date_gmt || b.date || '').localeCompare(String(a.date_gmt || a.date || '')));
      const hit = sorted[0];
      return hit && hit.source_url ? String(hit.source_url) : null;
    } catch (e) {
      return null;
    }
  }

  const heroUrl =
    getArg('hero-url') ||
    (await autoFindMediaUrl('kitc-hero-2560x900')) ||
    (await autoFindMediaUrl('tc-hero')) ||
    'https://ki-toolcheck.de/wp-content/uploads/2024/01/blog-07.webp';

  const heroMobileUrl =
    getArg('hero-mobile-url') ||
    (await autoFindMediaUrl('kitc-hero-mobile-1080x1350')) ||
    (await autoFindMediaUrl('tc-hero-mobile')) ||
    heroUrl;

  const headerCss =
    '<!-- wp:html -->\n' +
    '<style>' +
    '.bs-headthree.six{position:relative}' +
    '*,*::before,*::after{border-radius:0!important}' +
    '.rounded,.rounded-3,.rounded-5{border-radius:0!important}' +
    'body:not(.dark){background-color:#f8fafc;background-image:radial-gradient(1200px 520px at 12% 18%,rgba(5,117,230,.14) 0%,rgba(5,117,230,0) 62%),radial-gradient(1200px 520px at 86% 26%,rgba(0,242,96,.11) 0%,rgba(0,242,96,0) 62%),linear-gradient(180deg,rgba(255,255,255,1) 0%,rgba(248,250,252,1) 100%);background-repeat:no-repeat;background-attachment:fixed;background-size:cover}' +
    'body.home:not(.dark){background-image:radial-gradient(1400px 620px at 12% 18%,rgba(5,117,230,.22) 0%,rgba(5,117,230,0) 64%),radial-gradient(1400px 620px at 86% 26%,rgba(0,242,96,.18) 0%,rgba(0,242,96,0) 64%),linear-gradient(180deg,rgba(255,255,255,1) 0%,rgba(248,250,252,1) 100%)}' +
    'body.single:not(.dark),body.page:not(.dark),body.archive:not(.dark),body.category:not(.dark),body.search:not(.dark){background-image:radial-gradient(1100px 480px at 12% 18%,rgba(5,117,230,.10) 0%,rgba(5,117,230,0) 62%),radial-gradient(1100px 480px at 86% 26%,rgba(0,242,96,.08) 0%,rgba(0,242,96,0) 62%),linear-gradient(180deg,rgba(255,255,255,1) 0%,rgba(248,250,252,1) 100%)}' +
    'body.dark{background-color:#0b1220;background-image:radial-gradient(1200px 520px at 12% 18%,rgba(5,117,230,.14) 0%,rgba(5,117,230,0) 62%),radial-gradient(1200px 520px at 86% 26%,rgba(0,242,96,.10) 0%,rgba(0,242,96,0) 62%),linear-gradient(180deg,rgba(2,6,23,1) 0%,rgba(11,18,32,1) 100%);background-repeat:no-repeat;background-attachment:fixed;background-size:cover}' +
    'body.page-id-6 .page-entry-title-box,body.page-id-7 .page-entry-title-box,body.page-id-741 .page-entry-title-box,body.page-id-742 .page-entry-title-box{display:none!important}' +
    'body.page-id-6 .page-entry-title,body.page-id-7 .page-entry-title,body.page-id-741 .page-entry-title,body.page-id-742 .page-entry-title{text-align:left!important}' +
    'body.page-id-6 .page-entry-title .bs-breadcrumb-section nav[aria-label=\"breadcrumb\"],body.page-id-7 .page-entry-title .bs-breadcrumb-section nav[aria-label=\"breadcrumb\"],body.page-id-741 .page-entry-title .bs-breadcrumb-section nav[aria-label=\"breadcrumb\"],body.page-id-742 .page-entry-title .bs-breadcrumb-section nav[aria-label=\"breadcrumb\"]{width:100%!important;display:flex!important;justify-content:flex-start!important}' +
    'body.page-id-6 .page-entry-title .bs-breadcrumb-section .breadcrumb,body.page-id-7 .page-entry-title .bs-breadcrumb-section .breadcrumb,body.page-id-741 .page-entry-title .bs-breadcrumb-section .breadcrumb,body.page-id-742 .page-entry-title .bs-breadcrumb-section .breadcrumb{justify-content:flex-start!important}' +
    'body.page-id-6 .page-entry-title .bs-breadcrumb-section .breadcrumb-trail,body.page-id-7 .page-entry-title .bs-breadcrumb-section .breadcrumb-trail,body.page-id-741 .page-entry-title .bs-breadcrumb-section .breadcrumb-trail,body.page-id-742 .page-entry-title .bs-breadcrumb-section .breadcrumb-trail{justify-content:flex-start!important}' +
    '.bs-headthree.six .bs-header-main{position:relative;overflow:hidden;padding:34px 0 22px}' +
    `.bs-headthree.six .bs-header-main::before{content:\"\";position:absolute;inset:0;` +
    `background-image:radial-gradient(1100px 420px at 10% 18%,rgba(5,117,230,.38) 0%,rgba(5,117,230,0) 64%),radial-gradient(1100px 420px at 84% 26%,rgba(0,242,96,.32) 0%,rgba(0,242,96,0) 64%),linear-gradient(180deg,rgba(255,255,255,.86) 0%,rgba(255,255,255,.56) 100%),url(\"${heroUrl}\")!important;` +
    `background-size:auto,auto,auto,cover!important;background-position:center,center,center,center!important;background-repeat:no-repeat!important;filter:saturate(1.20) contrast(1.10);transform:scale(1.04);z-index:0;pointer-events:none}` +
    `body.dark .bs-headthree.six .bs-header-main::before{background-image:radial-gradient(1100px 420px at 10% 18%,rgba(5,117,230,.26) 0%,rgba(5,117,230,0) 64%),radial-gradient(1100px 420px at 84% 26%,rgba(0,242,96,.22) 0%,rgba(0,242,96,0) 64%),linear-gradient(180deg,rgba(2,6,23,.86) 0%,rgba(2,6,23,.58) 100%),url(\"${heroUrl}\")!important;filter:saturate(1.10) contrast(1.08) brightness(.92)}` +
    '.bs-headthree.six .bs-header-main .inner,.bs-headthree.six .bs-header-main .container,.bs-headthree.six .bs-header-main .row{position:relative;z-index:1}' +
    '.bs-headthree.six .site-logo .navbar-brand{margin-right:18px!important}' +
    '.bs-headthree.six .site-logo .navbar-brand img.custom-logo{height:128px!important;width:auto!important;border-radius:22px;filter:drop-shadow(0 16px 30px rgba(2,6,23,.18))}' +
    '.bs-headthree.six .site-branding-text .site-title a,.bs-headthree.six .site-branding-text .site-title a:visited{color:#0f172a!important;font-weight:900!important;letter-spacing:-.02em;line-height:1.05;text-transform:none}' +
    '.bs-headthree.six .site-branding-text .site-title{margin-bottom:6px}' +
    '.bs-headthree.six .site-branding-text .site-description{color:rgba(15,23,42,.78)!important;max-width:66ch;font-size:1.02rem;line-height:1.55;margin:0}' +
    '.bs-headthree.six .bs-social.info-left a{background:rgba(255,255,255,.72);border:1px solid rgba(15,23,42,.10);border-radius:12px;box-shadow:0 10px 24px rgba(2,6,23,.06)}' +
    '.bs-headthree.six .bs-social.info-left i{color:#0f172a}' +
    '.bs-headthree.six .bs-menu-full{background:rgba(255,255,255,.68);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-top:1px solid rgba(15,23,42,.08);border-bottom:1px solid rgba(15,23,42,.06);box-shadow:0 10px 24px rgba(2,6,23,.06)}' +
    'body.dark .bs-headthree.six .bs-menu-full{background:rgba(15,23,42,.58);border-top:1px solid rgba(148,163,184,.18);border-bottom:1px solid rgba(148,163,184,.14);box-shadow:0 10px 24px rgba(0,0,0,.45)}' +
    '.bs-headthree.six .navbar-wp .nav>li>a.nav-link{font-weight:800;letter-spacing:.01em}' +
    '.kitc-rating-box .kitc-badge{margin-bottom:12px}' +
    '.kitc-toc{background:rgba(255,255,255,.80);border:1px solid rgba(15,23,42,.08);border-radius:18px;padding:16px 18px;margin:18px 0 28px;box-shadow:0 10px 24px rgba(2,6,23,.05)}' +
    'body.dark .kitc-toc{background:rgba(15,23,42,.55);border:1px solid rgba(148,163,184,.16);box-shadow:0 10px 24px rgba(0,0,0,.35)}' +
    '.kitc-toc-title{font-weight:900;margin:0 0 10px;font-size:1.05rem}' +
    '.kitc-toc ol{margin:0;padding-left:1.2rem}' +
    '.kitc-toc li{margin:0 0 8px!important;padding:0!important;line-height:1.35!important}' +
    '.kitc-toc a{display:block;text-decoration:none}' +
    `@media(max-width:992px){.bs-headthree.six .bs-header-main{padding:18px 0 12px;min-height:160px}.bs-headthree.six .bs-header-main::before{background-image:radial-gradient(1100px 420px at 10% 18%,rgba(5,117,230,.38) 0%,rgba(5,117,230,0) 64%),radial-gradient(1100px 420px at 84% 26%,rgba(0,242,96,.32) 0%,rgba(0,242,96,0) 64%),linear-gradient(180deg,rgba(255,255,255,.86) 0%,rgba(255,255,255,.56) 100%),url(\"${heroMobileUrl}\")!important;background-size:auto,auto,auto,cover!important;background-position:center,center,center,center!important;background-repeat:no-repeat!important;filter:saturate(1.20) contrast(1.10)}body.dark .bs-headthree.six .bs-header-main::before{background-image:radial-gradient(1100px 420px at 10% 18%,rgba(5,117,230,.26) 0%,rgba(5,117,230,0) 64%),radial-gradient(1100px 420px at 84% 26%,rgba(0,242,96,.22) 0%,rgba(0,242,96,0) 64%),linear-gradient(180deg,rgba(2,6,23,.86) 0%,rgba(2,6,23,.58) 100%),url(\"${heroMobileUrl}\")!important;background-size:auto,auto,auto,cover!important;background-position:center,center,center,center!important;background-repeat:no-repeat!important;filter:saturate(1.10) contrast(1.08) brightness(.92)}.bs-headthree.six .bs-menu-full>.container{padding-left:8px!important;padding-right:8px!important}.bs-headthree.six .m-header{gap:6px}.bs-headthree.six .navbar-toggler{padding:6px 6px!important;margin-right:4px!important}.bs-headthree.six .navbar-toggler .icon-bar{width:20px;height:2px;margin:4px 0}.bs-headthree.six .right-nav{margin-left:4px!important}.bs-headthree.six .right-nav a{padding:6px 6px!important}.bs-headthree.six .navbar-header{display:flex;flex:1 1 auto;align-items:center;min-width:0}.bs-headthree.six .site-logo .navbar-brand{margin-right:8px!important;margin-bottom:0!important}.bs-headthree.six .site-logo .navbar-brand img.custom-logo{height:40px!important;border-radius:14px}.bs-headthree.six .site-branding-text{min-width:0}.bs-headthree.six .site-branding-text .site-title{margin:0!important;line-height:1.05}.bs-headthree.six .site-branding-text .site-title a{display:block;max-width:none!important;font-size:clamp(16px,5.2vw,22px)!important;white-space:nowrap;letter-spacing:-.02em}.bs-headthree.six .site-branding-text .site-description{display:none!important}}` +
    '</style>\n' +
    '<!-- /wp:html -->\n' +
    '<!-- wp:html -->\n' +
    '<script>' +
    '(function(){' +
    'if(!document.body) return;' +
    'function dedupeHomeH1(){' +
    'try{' +
    'if(!document.body.classList.contains(\"home\")) return;' +
    'var h1s=Array.prototype.slice.call(document.querySelectorAll(\"h1\"));' +
    'if(h1s.length<2) return;' +
    'var keep=null;' +
    'for(var i=0;i<h1s.length;i++){' +
    'var t=(h1s[i].textContent||\"\").replace(/\\s+/g,\" \").trim();' +
    'if(t.toLowerCase()===\"ki-toolcheck\"){keep=h1s[i];break;}' +
    '}' +
    'if(!keep) keep=h1s[0];' +
    'for(var j=0;j<h1s.length;j++){' +
    'if(h1s[j]===keep) continue;' +
    'var txt=(h1s[j].textContent||\"\").replace(/\\s+/g,\" \").trim();' +
    'if(txt.toLowerCase()!==\"ki-toolcheck\") continue;' +
    'var p=document.createElement(\"p\");' +
    'p.className=h1s[j].className||\"\";' +
    'p.innerHTML=h1s[j].innerHTML;' +
    'h1s[j].parentNode.replaceChild(p,h1s[j]);' +
    '}' +
    '}catch(e){}' +
    '}' +
    'function fitSiteTitle(){' +
    'try{' +
    'var isMobile=window.matchMedia&&window.matchMedia(\"(max-width: 992px)\").matches;' +
    'if(!isMobile) return;' +
    'var a=document.querySelector(\".bs-headthree.six .site-branding-text .site-title a\");' +
    'if(!a) return;' +
    'a.style.whiteSpace=\"nowrap\";' +
    'a.style.overflow=\"visible\";' +
    'a.style.textOverflow=\"clip\";' +
    'a.style.maxWidth=\"none\";' +
    'var base=26;' +
    'var min=14;' +
    'var i=0;' +
    'while(i<24){' +
    'a.style.fontSize=base+\"px\";' +
    'var fits=a.scrollWidth<=a.clientWidth+1;' +
    'if(fits) break;' +
    'base-=1;' +
    'if(base<min) break;' +
    'i++;' +
    '}' +
    '}catch(e){}' +
    '}' +
    'function init(){' +
    'if(!document.body.classList.contains(\"single\")) return;' +
    'if(document.querySelector(\".kitc-floating-cta\")) return;' +
    'var source=document.querySelector(\".kitc-rating-box .kitc-cta\");' +
    'if(!source||!source.getAttribute(\"href\")) return;' +
    'var a=document.createElement(\"a\");' +
    'a.className=\"kitc-floating-cta\";' +
    'a.href=source.href;' +
    'a.target=\"_blank\";' +
    'a.rel=\"noopener noreferrer\";' +
    'a.textContent=source.textContent||\"Tool testen\";' +
    'var isDesktop=window.matchMedia&&window.matchMedia(\"(min-width: 992px)\").matches;' +
    'var css=\"position:fixed;bottom:16px;z-index:99999;display:none;background:#0f172a;color:#fff;text-decoration:none;font-weight:900;box-shadow:0 18px 40px rgba(2,6,23,.28);border:1px solid rgba(255,255,255,.10);\";' +
    'if(isDesktop){css+=\"right:66px;left:auto;transform:none;padding:8px 10px;font-size:13px;\";}else{css+=\"left:50%;transform:translateX(-50%);right:auto;padding:14px 18px;font-size:16px;\";}' +
    'a.style.cssText=css;' +
    'if(document.body.classList.contains(\"dark\")) a.style.background=\"#e2e8f0\",a.style.color=\"#0b1220\";' +
    'document.body.appendChild(a);' +
    'document.body.style.paddingBottom=\"84px\";' +
    'function onScroll(){' +
    'var y=window.scrollY||document.documentElement.scrollTop||0;' +
    'var show=y>420;' +
    'a.style.display=show?\"inline-flex\":\"none\";' +
    '}' +
    'window.addEventListener(\"scroll\",onScroll,{passive:true});' +
    'onScroll();' +
    '}' +
    'if(document.readyState===\"loading\"){document.addEventListener(\"DOMContentLoaded\",function(){dedupeHomeH1();fitSiteTitle();init();});}else{dedupeHomeH1();fitSiteTitle();init();}' +
    'window.addEventListener(\"resize\",function(){fitSiteTitle();},{passive:true});' +
    '})();' +
    '</script>\n' +
    '<!-- /wp:html -->\n';

  const aboutContent =
    headerCss +
    '<!-- wp:group -->\n' +
    '<div class="wp-block-group"><!-- wp:heading -->\n' +
    '<h2 class="wp-block-heading">About Us</h2>\n' +
    '<!-- /wp:heading -->\n\n' +
    '<!-- wp:paragraph -->\n' +
    '<p>KI-ToolCheck ist deine unabhängige Plattform für praxisnahe KI-Tool-Tests. Wir vergleichen Features, Preise und Workflows und zeigen dir, welche Tools sich wirklich lohnen – damit du schneller bessere Entscheidungen fürs Business triffst.</p>\n' +
    '<!-- /wp:paragraph -->\n\n' +
    '<!-- wp:spacer {"height":"20px"} -->\n' +
    '<div style="height:20px" aria-hidden="true" class="wp-block-spacer"></div>\n' +
    '<!-- /wp:spacer -->\n\n' +
    '<!-- wp:heading {"level":5,"style":{"elements":{"link":{"color":{"text":"var:preset|color|white"}}}},"textColor":"white"} -->\n' +
    '<h5 class="wp-block-heading has-white-color has-text-color has-link-color">Follow Us</h5>\n' +
    '<!-- /wp:heading -->\n\n' +
    '<!-- wp:social-links {"openInNewTab":true,"showLabels":true,"layout":{"type":"flex","justifyContent":"left","orientation":"horizontal"}} -->\n' +
    '<ul class="wp-block-social-links has-visible-labels"><!-- wp:social-link {"url":"https://www.facebook.com/profile.php?id=61563874821494","service":"facebook","label":"Facebook"} /-->\n\n' +
    '<!-- wp:social-link {"url":"https://x.com/bixxs","service":"x","label":"X"} /-->\n\n' +
    '<!-- wp:social-link {"url":"https://www.youtube.com/@AIandTechnologyNews","service":"youtube","label":"YouTube"} /-->\n\n' +
    '<!-- wp:social-link {"url":"https://www.instagram.com/bizpunk72/","service":"instagram","label":"Instagram"} /-->\n\n' +
    '<!-- wp:social-link {"url":"https://t.me/Bixxs","service":"telegram","label":"Telegram"} /-->\n\n' +
    '<!-- wp:social-link {"url":"https://at.pinterest.com/nilsmeier2012/","service":"pinterest","label":"Pinterest"} /--></ul>\n' +
    '<!-- /wp:social-links --></div>\n' +
    '<!-- /wp:group -->';

  const coverContent =
    `<!-- wp:cover {"url":"${heroUrl}","dimRatio":50,"overlayColor":"black","className":"rounded-3","layout":{"type":"constrained"}} -->\n` +
    `<div class="wp-block-cover rounded-3"><span aria-hidden="true" class="wp-block-cover__background has-black-background-color has-background-dim"></span><img class="wp-block-cover__image-background" alt="" src="${heroUrl}" data-object-fit="cover"/><div class="wp-block-cover__inner-container"><!-- wp:heading {"textAlign":"center","level":4,"style":{"elements":{"link":{"color":{"text":"var:preset|color|white"}}},"typography":{"fontSize":"28px"}},"textColor":"white"} -->\n` +
    '<h4 class="wp-block-heading has-text-align-center has-white-color has-text-color has-link-color" style="font-size:28px">Finde das beste KI-Tool für deinen Workflow</h4>\n' +
    '<!-- /wp:heading --></div></div>\n' +
    '<!-- /wp:cover -->';

  await updateWidget('block-14', aboutContent);
  await updateWidget('block-15', coverContent);

  process.stdout.write('Widgets updated: block-14, block-15\n');
}

run().catch((e) => {
  process.stderr.write(String(e && e.stack ? e.stack : e) + '\n');
  process.exit(1);
});

