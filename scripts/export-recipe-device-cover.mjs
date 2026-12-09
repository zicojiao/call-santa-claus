// Layout/export only: the supplied screen is resized without retouching or generated UI.
import sharp from 'sharp';
import {stat} from 'node:fs/promises';
const source=new URL('../docs/images/call-santa-claus.png',import.meta.url);
const output=new URL('../public/brand/recipe-device-cover.webp',import.meta.url);
const screen=await sharp(source.pathname).resize({height:627}).toBuffer();
const label=Buffer.from(`<svg width="1200" height="675" xmlns="http://www.w3.org/2000/svg">
<rect width="1200" height="675" fill="#102d25"/>
<text x="64" y="142" font-family="Arial,sans-serif" font-size="21" font-weight="700" letter-spacing="3" fill="#e2c783">BUILD A REAL-TIME AI CALL</text>
<text x="60" y="260" font-family="Georgia,serif" font-size="82" font-weight="700" fill="#fff5df">Call Santa</text>
<text x="60" y="351" font-family="Georgia,serif" font-size="82" font-weight="700" fill="#fff5df">Claus</text>
<text x="64" y="432" font-family="Arial,sans-serif" font-size="30" fill="#d5e4db">Agora Conversational AI</text>
<text x="64" y="478" font-family="Arial,sans-serif" font-size="30" fill="#d5e4db">+ Spatius</text>
<line x1="64" y1="547" x2="590" y2="547" stroke="#466051"/>
<text x="64" y="594" font-family="Arial,sans-serif" font-size="22" fill="#e2c783">Open-source implementation guide</text>
</svg>`);
await sharp(label).composite([{input:screen,left:816,top:24}]).webp({quality:90,effort:6}).toFile(output.pathname);
const bytes=(await stat(output)).size;
if(bytes>=150000)throw new Error(`Cover exceeds 150 KB: ${bytes}`);
console.log(JSON.stringify({width:1200,height:675,bytes}));

const inline=new URL('../docs/images/call-santa-claus.webp',import.meta.url);
await sharp(source.pathname).resize({width:600,withoutEnlargement:true}).webp({quality:90,effort:6}).toFile(inline.pathname);
console.log(JSON.stringify({inlineImageBytes:(await stat(inline)).size}));
