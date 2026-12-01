import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFER_DURATION_MS,
  createOfferSessionRecord,
  getOrCreateOfferSession,
  offerSessionActive,
  offerTokenFromCookie,
} from '../lib/offerSession.js';

test('each anonymous customer offer lasts exactly one hour', () => {
  const token='a'.repeat(64);
  const startedAt=new Date('2026-11-17T12:00:00.000Z');
  const session=createOfferSessionRecord(token,startedAt);
  assert.equal(session.offerEndsAt.getTime()-startedAt.getTime(),OFFER_DURATION_MS);
  assert.equal(offerSessionActive(session,startedAt.getTime()+OFFER_DURATION_MS-1),true);
  assert.equal(offerSessionActive(session,startedAt.getTime()+OFFER_DURATION_MS),false);
});

test('offer cookie accepts only the generated anonymous token format', () => {
  const token='b'.repeat(64);
  assert.equal(offerTokenFromCookie(`other=1; winteraura_offer=${token}; theme=dark`),token);
  assert.equal(offerTokenFromCookie('winteraura_offer=changed-by-customer'),'');
});

test('refresh keeps the same server-side offer deadline', async () => {
  const documents=new Map();
  const collection={
    async createIndex(){return 'expire_anonymous_offer_sessions'},
    async findOne({ _id }){return documents.get(_id)||null},
    async insertOne(document){documents.set(document._id,document);return {insertedId:document._id}},
  };
  const db={one:(_table,filter)=>collection.findOne({_id:filter._id.slice(3)}),insert:(_table,document)=>collection.insertOne(document)};
  const responseHeaders={};
  const first=await getOrCreateOfferSession(db,{headers:{}},{setHeader:(name,value)=>{responseHeaders[name]=value}},new Date('2026-11-17T12:00:00.000Z'));
  const cookie=responseHeaders['Set-Cookie'].split(';')[0];
  const refreshed=await getOrCreateOfferSession(db,{headers:{cookie}},{setHeader:()=>assert.fail('existing customer should not receive a reset cookie')},new Date('2026-11-17T12:30:00.000Z'));
  assert.equal(refreshed._id,first._id);
  assert.equal(refreshed.offerEndsAt.getTime(),first.offerEndsAt.getTime());
});

test('an expired customer offer is renewed so cart savings still apply', async () => {
  const documents=new Map();
  const collection={
    async createIndex(){return 'expire_anonymous_offer_sessions'},
    async findOne({ _id }){return documents.get(_id)||null},
    async insertOne(document){documents.set(document._id,document);return {insertedId:document._id}},
  };
  const db={one:(_table,filter)=>collection.findOne({_id:filter._id.slice(3)}),insert:(_table,document)=>collection.insertOne(document)};
  const firstHeaders={};
  const first=await getOrCreateOfferSession(db,{headers:{}},{setHeader:(name,value)=>{firstHeaders[name]=value}},new Date('2026-11-17T12:00:00.000Z'));
  const cookie=firstHeaders['Set-Cookie'].split(';')[0];
  const renewedHeaders={};
  const renewed=await getOrCreateOfferSession(db,{headers:{cookie}},{setHeader:(name,value)=>{renewedHeaders[name]=value}},new Date('2026-11-17T13:00:00.000Z'));
  assert.notEqual(renewed._id,first._id);
  assert.equal(offerSessionActive(renewed,new Date('2026-11-17T13:00:00.000Z').getTime()),true);
  assert.match(renewedHeaders['Set-Cookie'],/^winteraura_offer=[0-9a-f]{64};/);
});
