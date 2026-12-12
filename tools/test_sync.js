// node --test tools/test_sync.js — actual Sync.run, in-memory Drive and IndexedDB.
const test = require('node:test'), assert = require('node:assert/strict');
const html = require('node:fs').readFileSync(__dirname + '/../index.html','utf8');
const id = 'pod.test.1', name = 'book-'+id+'.podcast';
const isEp = b => b.format === 'podcast', epKey = b => b.pod.key, paPos = new Map();
const THEMES_ON = false, LS = {set(){}}, R = {}, $ = () => ({hidden:true}), DRIVE = 'mock', StatsQ = {add(){}};
const gitSha = eval('('+html.slice(html.indexOf('async function gitSha('),html.indexOf('// how many sentences have'))+')');
async function scenario({deleted=0,local='new',remote='new',winner='new',fail=false}={}) {
  const blob = new Blob([local]), sha = await gitSha(blob);
  const book = {id,format:'podcast',pod:{key:'1',show:'test',sha:await gitSha(new Blob([winner]))},updatedAt:200,lastRead:201};
  let tomb = deleted ? {[id]:deleted} : {}, file = {id,blob,sha}, writes = 0;
  let tombQ = Promise.resolve();
  const DB = {
    ...eval('({' + html.slice(html.indexOf('    saveTomb('),html.indexOf('    tomb(ks)')) + '})'),
    all:async s=>s==='books'?[book]:[], keys:async()=>file?[id]:[],
    get:async s=>s==='kv'?{map:{...tomb}}:s==='files'?file:book,
    put:async(s,v)=>{if(v.k==='tomb')tomb=v.map; if(s==='files')file=v},
    del:async s=>{if(s==='files')file=null}, patch:async()=>{}
  };
  const sync = eval('('+html.slice(html.indexOf('const Sync = {')+13,html.indexOf('window.Sync = Sync;')).trim().replace(/;$/,'')+')');
  Object.assign(sync,{token:()=>true,list:async()=>[{name,id:'f',version:'1'}],
    upload:async(n,b,m,key)=>{if(n===name){assert.equal(key,'f');writes++;if(fail)throw Error('offline');remote=await b.text()}},
    download:async()=>new Response(remote),g:async()=>{remote=null}});
  await sync.run(false);
  return {remote,tomb,writes,status:sync.status,local:file && await file.blob.text()};
}
test('reimport supersedes deletion',async()=>{
  const r=await scenario({deleted:100}); assert.equal(r.remote,'new'); assert.deepEqual(r.tomb,{});
});
test('newer deletion still wins',async()=>{
  const r=await scenario({deleted:300}); assert.equal(r.remote,null); assert.equal(r.local,null);
});
test('replace stale Drive transcript in place',async()=>{
  const r=await scenario({remote:'old'}); assert.equal(r.remote,'new'); assert.equal(r.writes,1);
});
test('no rewrite when identical',async()=>assert.equal((await scenario()).writes,0));
test('download winning remote text',async()=>{
  const r=await scenario({local:'old'}); assert.equal(r.local,'new'); assert.equal(r.writes,0);
});
test('interrupted replacement preserves previous copy and reports failure',async()=>{
  const r=await scenario({remote:'old',fail:true}); assert.equal(r.remote,'old'); assert.match(r.status,/sauf 1/);
});
