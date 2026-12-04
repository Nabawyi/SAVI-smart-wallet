import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,readFile,writeFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {snapshot} from './phase8-emulator-backup.mjs';

const project='demo-recovery-'+randomBytes(5).toString('hex');
const root='projects/'+project+'/databases/(default)/documents';
const url='http://127.0.0.1:8187/v1/'+root;
const key=randomBytes(32);
const dir=await mkdtemp(join(tmpdir(),'savi-restore-'));
const file=join(dir,'fixture.savi-backup');
const fixtures={
  'wallets/card':{publicId:'card',ownerUid:'fixture',lifecycleStatus:'activated',isEnabled:false,publishedMode:'lost'},
  'users/fixture':{uid:'fixture',fullName:'Private recovery fixture'},
  'admins/operator':{uid:'operator'},
  'activationSecrets/card':{consumed:true},
  'rateLimits/test':{count:2},
  'walletGenerations/receipt':{batchId:'test'}
};
const docs=Object.entries(fixtures).map(([id,row])=>({
  name:root+'/'+id,fields:{...Object.fromEntries(Object.entries(row).map(([k,x])=>[k, typeof x==='string'?{stringValue:x}:typeof x==='boolean'?{booleanValue:x}:{integerValue:String(x)}])),
  [id.startsWith('rateLimits/')?'windowStartedAt':id.startsWith('activationSecrets/')?'generatedAt':'createdAt']:{timestampValue:'2026-01-01T00:00:00Z'}}
}));
docs.push(
  {name:root+'/orders/order',fields:{customer:{stringValue:'Private purchase fixture'},filterKeys:{arrayValue:{values:[{stringValue:'||'}]}},
    counts:{mapValue:{fields:Object.fromEntries(['awaitingDelivery','awaitingPin','sent','activated'].map(key => [key,{integerValue:'0'}]))}}}},
  {name:root+'/orderTotals/0',fields:{sent:{integerValue:'0'}}},
  {name:root+'/orderReleases/release',fields:{orderId:{stringValue:'order'},walletId:{stringValue:'card'}}},
);
async function commit(writes){
 const r=await fetch(url+':commit',{method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({writes})});
 assert(r.ok);
}
try {
 await commit(docs.map(update=>({update,currentDocument:{exists:false}})));
 assert.equal(await snapshot('backup',project,file,key),docs.length);
 const bytes=await readFile(file);
 assert(!bytes.includes('Private recovery fixture'));
 await assert.rejects(snapshot('restore',project,file,key));
 await commit(docs.map(doc=>({delete:doc.name})));
 bytes[bytes.length-1]^=1; await writeFile(file,bytes);
 await assert.rejects(snapshot('restore',project,file,key));
 bytes[bytes.length-1]^=1; await writeFile(file,bytes);
 assert.equal(await snapshot('restore',project,file,key),docs.length);
 for(const doc of docs){
  const r=await fetch('http://127.0.0.1:8187/v1/'+doc.name,{headers:{Authorization:'Bearer owner'},redirect:'error'});
  assert.deepEqual((await r.json()).fields,doc.fields);
 }
 console.log('Emulator restore passed for nine typed collections, collision refusal and tamper rejection.');
}finally{
 await commit(docs.map(doc=>({delete:doc.name}))).finally(async()=>{await unlink(file).catch(()=>{});await rmdir(dir)});
}
