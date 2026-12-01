'use strict';
// Local packaging only. Never installs dependencies, deploys, signs or contacts a provider.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
async function packageProduction(destination){
 if(fs.existsSync(destination))throw Error('Preserve existing package');
 const esbuild=require(require.resolve('esbuild',{paths:[root]}));
 if(esbuild.version!=='0.21.5')throw Error('Bundler drift');
 const pinned=__dirname;
 const manifest=JSON.parse(fs.readFileSync(pinned+'/package.json')),lock=JSON.parse(fs.readFileSync(pinned+'/package-lock.json'));
 if(JSON.stringify(manifest.dependencies)!==JSON.stringify({'firebase-admin':'12.7.0'}))throw Error('Dependency drift');
 manifest.name=lock.name='spartan-g-production-notifications-disabled';manifest.version=lock.version='0.0.0-local.20261107';
 lock.packages[''].name=manifest.name;lock.packages[''].version=manifest.version;
 const payload={},inputs=new Set();
 for(const name of ['notifications','outbox-capture','outbox-deliver']){
  const built=await esbuild.build({absWorkingDir:root,entryPoints:[path.join(__dirname,'entries',name+'.ts')],bundle:true,write:false,platform:'node',format:'esm',target:'node22',sourcemap:false,metafile:true,legalComments:'none',logLevel:'silent',external:['firebase-admin/*']});
  payload['functions/'+name+'.mjs']=built.outputFiles[0].text;
  for(const key of Object.keys(built.metafile.inputs))inputs.add(key.replaceAll('\\','/'));
  for(const out of Object.values(built.metafile.outputs))for(const item of out.imports)if(!/^(node:|firebase-admin\/)/.test(item.path))throw Error('Unreviewed dependency');
 }
 if([...inputs].some(p=>/^apps\/|functions\/src\/|identity-diagnostic|\/tests\//.test(p)))throw Error('Unexpected package source');
 for(const text of Object.values(payload))if(/schedule\s*:|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----\s+[A-Za-z0-9+/]{32}|private_key"\s*:\s*"-----BEGIN/.test(text))throw Error('Scheduler or secret rejected');
 payload['package.json']=JSON.stringify(manifest,null,2)+'\n';payload['package-lock.json']=JSON.stringify(lock,null,2)+'\n';
 payload['netlify.toml']='[build]\n  publish = "public"\n[functions]\n  directory = "functions"\n  node_bundler = "esbuild"\n  external_node_modules = ["firebase-admin"]\n[build.environment]\n  NODE_VERSION = "22"\n  AWS_LAMBDA_JS_RUNTIME = "nodejs22.x"\n';
 payload['public/index.html']='<!doctype html><meta charset="utf-8"><title>Spartan-G notification API</title><p>Notification service disabled.</p>\n';
 const release={mode:'disabled-local-candidate',project:'spartan-g-a2d80',database:'(default)',applicationId:'com.spartang.mobile',siteId:null,sourceApproval:false,schedules:[],credentialsIncluded:false,productionActivationAuthorized:false,requiredCredentialVariable:'NOTIFICATION_PRODUCTION_SERVICE_ACCOUNT_JSON',pilot:{maximumMilliseconds:1800000,recipients:1,proofAttempts:2,visibleAttempts:1},sourceInputs:[...inputs].sort().map(p=>({path:p,sha256:sha(fs.readFileSync(path.join(root,p)))}))};
 payload['RELEASE.json']=JSON.stringify(release,null,2)+'\n';
 payload['SHA256SUMS']=Object.keys(payload).sort().map(p=>sha(Buffer.from(payload[p]))+'  '+p).join('\n')+'\n';
 for(const[p,text]of Object.entries(payload)){const absolute=path.join(destination,p);fs.mkdirSync(path.dirname(absolute),{recursive:true});fs.writeFileSync(absolute,text,{flag:'wx'});}
 const inventory=Object.keys(payload).sort().map(p=>({path:p,bytes:Buffer.byteLength(payload[p]),sha256:sha(Buffer.from(payload[p]))}));
 fs.writeFileSync(path.join(destination,'INVENTORY.json'),JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
 return{status:'DISABLED_PACKAGE_PREPARED',files:inventory.length+1,sourceInputs:inputs.size,dependencies:manifest.dependencies,schedules:0,deployments:0};
}
module.exports={packageProduction};
if(require.main===module)packageProduction(process.argv[2]).then(r=>console.log(JSON.stringify(r))).catch(()=>{console.log('LOCAL_PACKAGE_STOPPED');process.exitCode=1;});
