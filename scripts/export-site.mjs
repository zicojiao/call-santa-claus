import { readFile, writeFile, mkdir } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const read = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const en = await read('src/locales/en.json'), site = await read('src/lib/site.json');
const write = (path, value) => writeFile(new URL(`public/${path}`, root), value);
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
if (!/^https:\/\/[^/]+$/.test(site.origin)) throw new Error('Expected trusted HTTPS root origin');
await mkdir(new URL('public/docs/', root), {recursive:true});
const locales = Object.keys(await read("src/lib/ui-locales.json"));
const segment = locale => locale.toLowerCase();
const hreflang = locale => ({'zh-CN': 'zh-Hans', 'zh-TW': 'zh-Hant'})[locale] ?? locale;
const localPath = (locale, path) => locale === 'en' ? path : `/${segment(locale)}${path === '/' ? '' : path}`;
const abs = (locale, path) => new URL(localPath(locale, path), site.origin).href;
const dictionaries = Object.fromEntries(await Promise.all(locales.map(async l => [l, l === 'en' ? en : await read(`src/locales/${l}.json`)])));
const indexable = Object.values(en.seo).filter(p => p.index);
await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${indexable.flatMap(p => locales.map(locale => `  <url>\n    <loc>${escape(abs(locale, p.path))}</loc>\n    <lastmod>${site.pageUpdated?.[p.path] ?? site.contentUpdated}</lastmod>\n${[...locales.map(l => `    <xhtml:link rel="alternate" hreflang="${hreflang(l)}" href="${escape(abs(l, p.path))}"/>`), `    <xhtml:link rel="alternate" hreflang="x-default" href="${escape(abs('en', p.path))}"/>`].join('\n')}\n  </url>`)).join('\n')}\n</urlset>\n`);
// Translated pages keep the same no-trailing-slash canonical form as English.
await write('_redirects', ['/index.html / 308', ...locales.flatMap(l => indexable.map(p => p.path === '/' && l === 'en' ? null : `${localPath(l, p.path)}/ ${localPath(l, p.path)} 308`)).filter(Boolean)].join('\n') + '\n');
await write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${site.origin}/sitemap.xml\n`);
const guide = en.publicContent, machine = en.machineReadable;
const referralHref = content => {
  const url = new URL(site.recipesUrl);
  for (const key of ['source', 'medium', 'campaign']) url.searchParams.set(`utm_${key}`, site.referral[key]);
  url.searchParams.set('utm_content', content);
  return url.href;
};
const product = content => `# ${en.common.callSantaClaus}\n\n${guide.intro}\n\n## ${guide.howTitle}\n\n${guide.steps.map((s,i)=>`${i+1}. **${s.title}** — ${s.body}`).join('\n')}\n\n## ${guide.faqTitle}\n\n${guide.faq.map(f=>`### ${f.question}\n\n${f.answer}`).join('\n\n')}\n\n## ${machine.links}\n\n- [${machine.website}](${site.origin}/)\n- [${machine.help}](${site.origin}/how-it-works)\n- [${machine.privacy}](${site.origin}/privacy)\n- [${machine.terms}](${site.origin}/terms)\n- ${machine.contact}: ${site.contactEmail}\n- [${machine.recipesCatalog}](${referralHref(content)}) — ${machine.recipesStatus}\n\n${machine.updated}: ${site.contentUpdated}. ${machine.publicNotice}\n`;
await write('docs/product.md', product('product_docs'));
// One Markdown summary per translation, linked from each translated help page.
const localizedProduct = locale => {
  const d = dictionaries[locale], g = d.publicContent;
  return `# ${d.common.callSantaClaus}\n\n${g.intro}\n\n## ${g.howTitle}\n\n${g.steps.map((s,i)=>`${i+1}. **${s.title}** — ${s.body}`).join('\n')}\n\n## ${g.faqTitle}\n\n${g.faq.map(f=>`### ${f.question}\n\n${f.answer}`).join('\n\n')}\n\n## ${d.footer.navigation}\n\n- [${d.seo.home.title}](${abs(locale, '/')})\n- [${d.seo.how.title}](${abs(locale, '/how-it-works')})\n- [${d.legal.privacy.title}](${abs(locale, '/privacy')})\n- [${d.legal.terms.title}](${abs(locale, '/terms')})\n- [English](${site.origin}/docs/product.md)\n\n${d.legal.updated.replace('{{date}}', site.contentUpdated)}\n`;
};
for (const locale of locales.slice(1)) await write(`docs/product.${segment(locale)}.md`, localizedProduct(locale));
const languagesSection = `## ${machine.otherLanguages}\n\n${machine.otherLanguagesDescription}\n\n${locales.slice(1).map(l => `- [${dictionaries[l].seo.home.title}](${abs(l, '/')}) (${l}): [${dictionaries[l].seo.how.title}](${abs(l, '/how-it-works')}) · [Markdown](${site.origin}/docs/product.${segment(l)}.md)`).join('\n')}\n`;
await write('llms-full.txt', `${product('llms_full')}\n${languagesSection}`);
await write('llms.txt', `# ${en.common.callSantaClaus}\n\n> ${en.seo.home.description}\n\n${guide.intro}\n\n## ${machine.productInformation}\n\n- [${machine.howItWorks}](${site.origin}/how-it-works): ${machine.howDescription}\n- [${machine.publicDocumentation}](${site.origin}/docs/product.md): ${machine.publicDescription}\n- [${machine.fullContext}](${site.origin}/llms-full.txt): ${machine.fullDescription}\n- [${machine.privacy}](${site.origin}/privacy): ${machine.privacyDescription}\n- [${machine.terms}](${site.origin}/terms): ${machine.termsDescription}\n\n## ${machine.limitationsTitle}\n\n${machine.limitations}\n\n${languagesSection}`);
const manifest = await read('public/manifest.webmanifest');
manifest.description=en.seo.home.description;
manifest.start_url='/';
manifest.id='/';
delete manifest.shortcuts;
manifest.icons=manifest.icons.filter(i=>i.src!='/brand/maskable-192.png');
manifest.icons.push({src:'/brand/maskable-192.png',sizes:'192x192',type:'image/png',purpose:'maskable'});
await write('manifest.webmanifest', JSON.stringify(manifest,null,2)+'\n');
// The service worker serves this page for any failed navigation; pick the language from the URL prefix.
const offlineText = Object.fromEntries(locales.slice(1).map(l => [segment(l), {lang: l, ...dictionaries[l].offline}]));
const offlineLocalizer = `(function(){var m=${JSON.stringify(offlineText).replace(/</g, '\\u003c')}[location.pathname.split('/')[1]];if(!m)return;var seg='/'+location.pathname.split('/')[1];document.documentElement.lang=m.lang;document.title=m.pageTitle;document.querySelector('h1').textContent=m.title;var p=document.getElementById('network');p.dataset.online=m.online;p.dataset.offline=m.description;p.textContent=m.description;document.getElementById('retry').textContent=m.retry;var a=document.querySelector('main a');a.textContent=m.home;a.href=seg;document.querySelector('small').textContent=m.privacy})();`;
await write('offline.html', `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="robots" content="noindex"><meta name="theme-color" content="#123d2f"><title>${escape(en.offline.pageTitle)}</title><style>*{box-sizing:border-box}body{margin:0;background:#fff9ee;color:#123d2f;font:18px/1.6 system-ui;min-height:100svh;min-height:100dvh;display:grid;place-items:center}main{width:min(100%,38rem);padding:max(32px,env(safe-area-inset-top)) max(24px,env(safe-area-inset-right)) max(32px,env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left))}img{border-radius:24px}h1{font:700 clamp(2rem,7vw,2.75rem)/1.15 Georgia}p{margin:1.5rem 0}button{font:inherit;display:block;width:100%;background:#a5253b;color:white;padding:.8rem 1.25rem;border:0;border-radius:40px;cursor:pointer;touch-action:manipulation}a{display:block;color:#123d2f;text-align:center;margin-top:12px;padding:12px;touch-action:manipulation}small{display:block;margin-top:2rem;color:#53684f}:focus-visible{outline:3px solid #007e9e;outline-offset:4px}</style></head><body><main><img src="/brand/icon-128.png" width="96" height="96" alt=""><h1>${escape(en.offline.title)}</h1><p id="network" role="status" data-online="${escape(en.offline.online)}" data-offline="${escape(en.offline.description)}">${escape(en.offline.description)}</p><button id="retry" type="button">${escape(en.offline.retry)}</button><a href="/">${escape(en.offline.home)}</a><small>${escape(en.offline.privacy)}</small></main><script>${offlineLocalizer}document.getElementById('retry').addEventListener('click',function(){location.reload()});function network(){var p=document.getElementById('network');p.textContent=navigator.onLine?p.dataset.online:p.dataset.offline}window.addEventListener('online',network);window.addEventListener('offline',network);</script></body></html>\n`);
console.log('Exported sitemap, robots, public AI documentation, manifest and offline page.');

const placements = Object.entries(site.referral.pages).flatMap(([path, page]) =>
  (path === '/gift' ? ['header'] : ['header', 'footer']).map(placement => ({ page: new URL(path, site.origin).href, content: `${page}_${placement}` }))
);
placements.push({ page: `${site.origin}/docs/product.md`, content: 'product_docs' }, { page: `${site.origin}/llms-full.txt`, content: 'llms_full' });
await writeFile(new URL('docs/referral-utm.json', root), JSON.stringify(placements.map(({page, content}) => ({
  page, destination: site.recipesUrl, source: site.referral.source, medium: site.referral.medium,
  campaign: site.referral.campaign, content, url: referralHref(content),
})), null, 2) + '\n');
