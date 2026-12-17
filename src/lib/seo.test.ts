import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { pageHead } from './seo';
import en from '../locales/en.json';
import { site } from './site';
import { supportedLocales, loadLocaleResources } from '../i18n';
import { absoluteUrl } from './seo';
import fr from '../locales/fr.json';
const publicFile = (name:string) => readFileSync(new URL(`../../public/${name}`,import.meta.url),'utf8');
describe('public discovery and private page boundaries',()=>{
  it('uses one trusted canonical and share origin for every page',()=>{
    for(const key of Object.keys(en.seo) as (keyof typeof en.seo)[]){
      const head=pageHead(key);
      expect(head.links.find(link=>link.rel==='canonical')?.href).toBe(new URL(en.seo[key].path,site.origin).href);
      expect(head.meta.find(meta=>'name' in meta && meta.name==='robots')?.content).toBe(en.seo[key].index?'index, follow':'noindex, follow');
      expect(head.meta.find(meta=>'property' in meta && meta.property==='og:image')?.content).toBe(`${site.origin}/brand/og/en.jpg?v=santa-video-gift-v2`);
    }
  });
  it('lists only real public indexable pages in the generated sitemap',()=>{
    const urls=[...publicFile('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)].map(match=>match[1]);
    expect(urls).toEqual(Object.values(en.seo).filter(page=>page.index).flatMap(page=>supportedLocales.map(locale=>absoluteUrl(locale,page.path))));
    expect(publicFile('robots.txt')).toContain(`Sitemap: ${site.origin}/sitemap.xml`);
    expect(publicFile('robots.txt')).toContain('Disallow: /api/');
  });
  it('keeps machine readable product claims synchronized with the FAQ',()=>{
    for(const faq of en.publicContent.faq) expect(publicFile('llms-full.txt')).toContain(faq.answer);
    expect(publicFile('docs/product.md')).toContain('utm_content=product_docs');
    expect(publicFile('llms-full.txt')).toContain('utm_content=llms_full');
    const withoutPlacement = (text:string) => text.replace(/utm_content=(product_docs|llms_full)/g, 'utm_content=placement');
    expect(withoutPlacement(publicFile('llms-full.txt')).startsWith(withoutPlacement(publicFile('docs/product.md')))).toBe(true);
  });
  it('provides valid JSON-LD without invented ratings or paid offers',()=>{
    const schema=JSON.parse(pageHead('home').scripts[0].children);
    expect(schema['@graph'].map((item:{'@type':string})=>item['@type'])).toEqual(['WebSite','WebPage','WebApplication']);
    expect(schema['@graph'][2]).not.toHaveProperty('aggregateRating');
    expect(schema['@graph'][2]).not.toHaveProperty('offers');
  });
});


it('opens the installed app on the homepage and keeps retired routes out of discovery files', () => {
  for (const file of ['sitemap.xml', 'llms.txt', 'llms-full.txt', 'docs/product.md', 'manifest.webmanifest']) {
    expect(publicFile(file)).not.toContain('/activities');
    expect(publicFile(file)).not.toMatch(/\/call(?=["<)\s])/);
  }
  const manifest = JSON.parse(publicFile('manifest.webmanifest'));
  expect(manifest.start_url).toBe('/');
  expect(manifest.shortcuts).toBeUndefined();
});

const ctx = (locale: string, resources?: object) => ({ matches: [{ loaderData: { locale, resources } }] });
it('uses localized homepage share copy without replacing the search metadata', async () => {
  const resources = await loadLocaleResources('fr');
  const head = pageHead('home', ctx('fr', resources));
  const { title, description, shareTitle, shareDescription } = fr.seo.home;
  expect(head.meta).toEqual(expect.arrayContaining([
    { title },
    { name: 'description', content: description },
    { property: 'og:title', content: shareTitle },
    { property: 'og:description', content: shareDescription },
    { name: 'twitter:title', content: shareTitle },
    { name: 'twitter:description', content: shareDescription },
  ]));
});

describe('translated pages', () => {
  it('give each language its own canonical, reciprocal hreflang set and localized metadata', async () => {
    const resources = await loadLocaleResources('fr');
    const head = pageHead('how', ctx('fr', resources));
    expect(head.links.find(l => l.rel === 'canonical')?.href).toBe(`${site.origin}/fr/how-it-works`);
    const alternates = head.links.filter(l => 'hrefLang' in l).map(l => [(l as { hrefLang: string }).hrefLang, l.href]);
    expect(alternates).toContainEqual(['fr', `${site.origin}/fr/how-it-works`]);
    expect(alternates).toContainEqual(['zh-Hant', `${site.origin}/zh-tw/how-it-works`]);
    expect(alternates).toContainEqual(['x-default', `${site.origin}/how-it-works`]);
    expect(alternates).toHaveLength(supportedLocales.length + 1);
    expect(head.meta).toContainEqual({ title: fr.seo.how.title });
    expect(head.meta).toContainEqual({ property: 'og:locale', content: 'fr_FR' });
    const graph = JSON.parse(head.scripts[0].children)['@graph'];
    const faq = graph.find((item: { '@type': string }) => item['@type'] === 'FAQPage');
    expect(faq.inLanguage).toBe('fr');
    expect(faq.mainEntity[0].name).toBe(fr.publicContent.faq[0].question);
  });
  it('keeps private app pages out of the hreflang set', () => {
    const head = pageHead('minutes', ctx('de'));
    expect(head.links.filter(l => 'hrefLang' in l)).toEqual([]);
    expect(head.meta.find(m => 'name' in m && m.name === 'robots')?.content).toBe('noindex, follow');
  });
  it('lists every translation with alternates in the sitemap', () => {
    const sitemap = publicFile('sitemap.xml');
    expect(sitemap).toContain(`<loc>${site.origin}/pt-br/privacy</loc>`);
    expect(sitemap.match(/hreflang="x-default"/g)).toHaveLength(Object.values(en.seo).filter(p => p.index).length * supportedLocales.length);
    expect(publicFile('docs/product.ja.md')).toContain(`${site.origin}/ja/how-it-works`);
    expect(publicFile('llms.txt')).toContain(`${site.origin}/zh-cn`);
  });
});
