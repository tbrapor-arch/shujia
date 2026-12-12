// node --test tools/test_offline.js (Node 20+)
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const html = fs.readFileSync(__dirname+'/../index.html','utf8');
const isEp = b => b.format === 'podcast';
const DB = {get:async()=>({blob:new Blob(['甲'])})};
const {sameBook,bookDigest} = eval('(()=>{'+html.slice(html.indexOf('async function bookDigest'),html.indexOf('let importing ='))+'return {sameBook,bookDigest}})()');
const book = {title:'书',size:3,id:'a'};
test('same title and size do not imply same content', async()=>{
  const other = new File(['乙'],'书.txt');
  assert.equal(await sameBook([book],other,await bookDigest(other)),undefined);
});
test('renamed book matches both legacy and hashed records',async()=>{
  const file = new File(['甲'],'new.txt'), sha256 = await bookDigest(file);
  assert.equal(sha256.length,64);
  for (const b of [book,{...book,sha256}]) assert.equal(await sameBook([b],file,sha256),b);
});
test('local readers load and JSZip preserves Chinese text',async()=>{
  const Zip = require('../lib/jszip.min.js'), pdf = require('../lib/pdf.min.js');
  assert.equal(pdf.version,'3.11.174');
  assert.ok(fs.readFileSync(__dirname+'/../lib/pdf.worker.min.js','utf8').includes(pdf.version));
  const data = await new Zip().file('text','中文').generateAsync({type:'uint8array'});
  assert.equal(await (await Zip.loadAsync(data)).file('text').async('string'),'中文');
});
for (const missing of [false,true]) test('offline install, missing PDF = '+missing,async()=>{
  const events={}, paths=[];
  let install,activated=false;
  vm.runInNewContext(fs.readFileSync(__dirname+'/../sw.js','utf8'),{
    self:{addEventListener:(key,fn)=>events[key]=fn,skipWaiting:()=>{activated=true}},
    Request:class {constructor(url){this.url=url}},
    caches:{open:async()=>({match:async()=>null,addAll:async urls=>{
      for(const entry of urls){
        const path=entry.url||entry;
        if(missing && path==='lib/pdf.min.js')throw Error('missing PDF');
        assert.ok(fs.existsSync(__dirname+'/../'+path)); paths.push(path);
      }
    }})}
  });
  events.install({waitUntil:p=>{install=p}});
  if(missing) await assert.rejects(install,/missing PDF/);
  else {
    await install;
    for(const f of ['lib/jszip.min.js','lib/pdf.min.js','lib/pdf.worker.min.js'])assert.ok(paths.includes(f)&&html.includes(f));
  }
  assert.equal(activated,!missing);
});
