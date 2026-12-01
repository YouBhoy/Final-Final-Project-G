'use strict';
// Local package preparation only: no CLI, installation, credentials or upload.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),sha=value=>crypto.createHash('sha256').update(value).digest('hex');
async function packageRelease(destination){
  const target=path.resolve(destination);if(fs.existsSync(target))throw Error('Preserve existing release directory');
  const esbuild=require(require.resolve('esbuild',{paths:[root]}));if(esbuild.version!=='0.21.5')throw Error('Unreviewed bundler');
  const lock=JSON.parse(fs.readFileSync(path.join(root,'functions/package-lock.json'),'utf8')),kept=new Map();
  function resolve(name,from=''){
    let current=from;
    for(;;){const key=(current?current+'/':'')+'node_modules/'+name;if(lock.packages[key])return key;if(!current)break;const i=current.lastIndexOf('/node_modules/');current=i<0?'':current.slice(0,i);}
    throw Error('Missing locked dependency '+name);
  }
  function visit(key){
    if(kept.has(key))return;const item=lock.packages[key];
    if(!item?.integrity||!item.resolved?.startsWith('https://registry.npmjs.org/'))throw Error('Unexpected dependency source');kept.set(key,item);
    for(const name of new Set([...Object.keys(item.dependencies??{}),...Object.keys(item.optionalDependencies??{}),...Object.keys(item.peerDependencies??{})])){
      try{visit(resolve(name,key));}catch(error){if(item.peerDependenciesMeta?.[name]?.optional||Object.hasOwn(item.optionalDependencies??{},name))continue;throw error;}
    }
  }
  const admin=resolve('firebase-admin');
  if(lock.packages[admin].version!=='12.7.0'||require(path.join(root,'functions',admin,'package.json')).version!=='12.7.0')throw Error('Admin dependency drift');visit(admin);
  const manifest={name:'spartan-g-hosted-notifications-disabled',version:'0.0.0-disabled.20261106',private:true,type:'module',engines:{node:'22'},dependencies:{'firebase-admin':'12.7.0'}};
  const packageLock={name:manifest.name,version:manifest.version,lockfileVersion:3,requires:true,packages:{'':{name:manifest.name,version:manifest.version,dependencies:manifest.dependencies,engines:manifest.engines},...Object.fromEntries([...kept].sort(([a],[b])=>a.localeCompare(b)))}};
  const entries={'functions/notifications.mjs':'entries-hosted/notifications.ts','prepared-workers/outbox-capture.mjs':'workers-hosted/outbox-capture.ts','prepared-workers/outbox-deliver.mjs':'workers-hosted/outbox-deliver.ts'};
  const payload={},inputs=new Set();
  for(const [name,entry]of Object.entries(entries)){
    const built=await esbuild.build({absWorkingDir:root,entryPoints:[path.join(__dirname,entry)],bundle:true,write:false,platform:'node',format:'esm',target:'node22',treeShaking:false,sourcemap:false,metafile:true,legalComments:'none',logLevel:'silent',external:['firebase-admin/*']});
    payload[name]=built.outputFiles[0].text;for(const input of Object.keys(built.metafile.inputs))inputs.add(input.replaceAll('\\','/'));
    for(const output of Object.values(built.metafile.outputs))for(const imported of output.imports)if(!/^(node:|firebase-admin\/)/.test(imported.path))throw Error('Unexpected external import');
  }
  const sources=[...inputs].sort();
  if(sources.some(p=>/apps\/|functions\/src\/|entries\/poll|identity-diagnostic/.test(p)))throw Error('Unrelated source graph');
  const guards=fs.readFileSync(path.join(__dirname,'hosted-release.ts'),'utf8');
  if(!guards.includes('HOSTED_API_APPROVED = false')||!guards.includes('HOSTED_WORKERS_APPROVED = false'))throw Error('Not a disabled source');
  payload['netlify.toml']=fs.readFileSync(path.join(__dirname,'netlify.hosted-disabled.toml'),'utf8');
  payload['package.json']=JSON.stringify(manifest,null,2)+'\n';payload['package-lock.json']=JSON.stringify(packageLock,null,2)+'\n';
  payload['public/index.html']='<!doctype html><meta charset="utf-8"><title>Spartan-G staging API</title><p>Notification service disabled.</p>\n';
  const release={mode:'source-approved-disabled-only',project:'spartan-g-assessment-staging',database:'(default)',siteId:'7ce43b26-cd3c-4f27-a9d3-ffe26f25bdbb',hostname:'spartang-notifications-staging.netlify.app',entry:'functions/notifications.mjs',schedules:[],sourceGates:false,credentialsIncluded:false,credentialsRequiredForDisabledRelease:false,activeMobileIngressReady:false,activationRequiresNewReviewedRelease:true,dependencies:manifest.dependencies,lockedDependencyCount:kept.size,bundler:'esbuild '+esbuild.version,sourceInputs:sources.map(p=>({path:p,sha256:sha(fs.readFileSync(path.join(root,p)))}))};
  payload['RELEASE.json']=JSON.stringify(release,null,2)+'\n';
  payload['README.md']='# Disabled hosted API candidate\n\nNot deployed. Verify external inventory and all SHA256SUMS. In a newly approved isolated extraction run npm ci --omit=dev --ignore-scripts using the supplied pinned lock, then use the reviewed Netlify no-build publisher with explicit site, public and functions directories. Do not run a repository/web build. Dependency installation and Netlify bundling/publication are later deployment steps, not executed by this packager.\n\nOnly functions/notifications.mjs is discoverable. prepared-workers is outside the function directory: no scheduler is installed. API and worker source gates are false; stale enable flags cannot activate them. This archive includes the real server composition and a pinned Firebase Admin runtime dependency, not credentials. No dependency installation is necessary to inspect the archive; the installed runtime must be present to import its external Admin modules. No package lifecycle scripts are defined.\n\nExisting exact site remains pinned and private. Native mobile ingress cannot work until the owner approves either conversion of that dedicated site to an API-only public origin or a separately pinned API-only site under the same account. Do not alter access policy implicitly.\n\nActivation requires a different reviewed release, strict staging credentials/trust acceptance, approved public ingress, pilot controls, indexes, retained atomic outbox writers and an isolated staging client. The original 30-minute/3-recipient/30-visible/10-proof policy remains. Never copy these SDK/server dependencies or credentials into Android. Never publish prepared workers as ordinary HTTP functions; only a separately reviewed provider-scheduled release may install them.\n\nRollback requires separately authorized stop controls first, exact-capability registration cleanup, removal of schedules by restoring the retained disabled deployment, and read-back verification. Preserve claims/unknown outcomes; do not replay, repair or refund ambiguous sends. SDK requests in flight and already accepted FCM messages cannot be recalled. Revoking a key does not immediately revoke already minted access tokens. Do not automatically replace the existing diagnostic or Main website.\n';
  const combined=Object.values(payload).join('\n');
  if(/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----\s+[A-Za-z0-9+/]{32}/.test(combined)||/AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{25,}/.test(combined))throw Error('Credential content rejected');
  payload.SHA256SUMS=Object.keys(payload).sort().map(p=>sha(Buffer.from(payload[p]))+'  '+p).join('\n')+'\n';
  for(const [name,value]of Object.entries(payload)){const p=path.join(target,name);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,value,{flag:'wx'});}
  const inventory={...release,files:Object.keys(payload).sort().map(p=>({path:p,bytes:Buffer.byteLength(payload[p]),sha256:sha(Buffer.from(payload[p]))}))};
  fs.writeFileSync(path.join(target,'INVENTORY.json'),JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
  return {directory:target,files:inventory.files.length+1,sourceInputs:sources.length,lockedDependencies:kept.size,inventorySha256:sha(fs.readFileSync(path.join(target,'INVENTORY.json')))};
}
module.exports={packageRelease};
if(require.main===module)packageRelease(process.argv[2]).then(r=>console.log(JSON.stringify(r))).catch(error=>{console.error(error.message);process.exitCode=1;});
