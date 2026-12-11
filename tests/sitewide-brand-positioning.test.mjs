import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('shop-wide metadata and hero introduce the whole collection, not individual product lines',()=>{
 for(const file of ['public/index.html','public/storefront.html']){
  const html=read(file),head=html.slice(0,html.indexOf('</head>'));
  assert.match(head,/<title>Burton &amp; Found \| Curated Finds &amp; Collectibles<\/title>/);
  for(const key of ['name="description"','property="og:title"','property="og:description"','name="twitter:title"','name="twitter:description"']){
   const tag=[...head.matchAll(/<meta\b[^>]*>/g)].find(m=>m[0].includes(key));
   assert.ok(tag,key);assert.doesNotMatch(tag[0],/Coca-Cola|Hollywood|Automobile|printed.paper/i);
  }
  assert.match(html,/<h1 id="marketTitle">Find something <em>worth keeping<\/em><\/h1>/);
  assert.match(html,/Discover a growing collection of distinctive finds/);
  assert.match(html,/data-shop-coke/);assert.match(html,/data-shop-hollywood/);
 }
 assert.doesNotMatch(read('scripts/build-marketing.mjs'),/Shop vintage Coca-Cola ads, Old Hollywood paper and classic automobile advertising/);
});
