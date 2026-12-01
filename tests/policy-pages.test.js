import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const policyFiles=['about.html','contact.html','privacy.html','returns.html','shipping.html','terms.html'];
const pages=await Promise.all(policyFiles.map(file=>readFile(new URL(`../${file}`,import.meta.url),'utf8')));
const storeSource=await readFile(new URL('../src/store.js',import.meta.url),'utf8');

test('all customer-information pages publish the supplied support details',()=>{
  for(let i=0;i<pages.length;i++){
    const source=pages[i];
    assert.match(source,/Raja Ram Kohli Marg, Geeta Colony/,policyFiles[i]);
    assert.match(source,/New Delhi, Delhi 110031/,policyFiles[i]);
    assert.match(source,/011 2201 3373/,policyFiles[i]);
    assert.match(source,/\+91 98765431211/,policyFiles[i]);
    assert.match(source,/Jagat Pratap Hans/,policyFiles[i]);
    assert.match(source,/24 November 2026/,policyFiles[i]);
  }
});

test('policies state the core customer terms and current data practices',()=>{
  const privacy=pages[policyFiles.indexOf('privacy.html')];
  const returns=pages[policyFiles.indexOf('returns.html')];
  const shipping=pages[policyFiles.indexOf('shipping.html')];
  const terms=pages[policyFiles.indexOf('terms.html')];
  assert.match(privacy,/Meta Pixel/);
  assert.match(privacy,/Google advertising measurement/);
  assert.match(returns,/7 calendar days/);
  assert.match(returns,/5–10 business days/);
  assert.match(shipping,/Standard delivery is free/);
  assert.match(terms,/buy 2 get 1 free and buy 3 get 2 free/i);
  assert.doesNotMatch(storeSource,/Business contact and policy details are being finalized/);
});

test('unnecessary personal and payment-card data are not published',()=>{
  const published=[...pages,storeSource].join('\n');
  assert.doesNotMatch(published,/6011125099895038/);
  assert.doesNotMatch(published,/2028\/10/);
  assert.doesNotMatch(published,/1981-09-18/);
  assert.doesNotMatch(published,/CVV\s*181/i);
});
