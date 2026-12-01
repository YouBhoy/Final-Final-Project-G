'use strict';
// Local release packaging only. Never runs npm, a deployer, a scheduler or a sender.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
async function packagePilot(destination){
 const target=path.resolve(destination);if(fs.existsSync(target))throw Error('Preserve existing release');
 const esbuild=require(require.resolve('esbuild',{paths:[root]}));if(esbuild.version!=='0.21.5')throw Error('Unreviewed bundler');
 const old='C:/Users/mjesu/.codex/artifacts/spartan-g-disabled-api-deployment-20261107-130919/release';
 const manifest=JSON.parse(fs.readFileSync(old+'/package.json')),lock=JSON.parse(fs.readFileSync(old+'/package-lock.json'));
 if(JSON.stringify(manifest.dependencies)!==JSON.stringify({'firebase-admin':'12.7.0'}))throw Error('Dependency drift');
 manifest.name=lock.name='spartan-g-staging-notification-pilot';manifest.version=lock.version='0.0.0-pilot.20261107';
 lock.packages[''].name=manifest.name;lock.packages[''].version=manifest.version;
 const payload={},inputs=new Set();
 for(const name of ['notifications','outbox-capture','outbox-deliver']){
  const built=await esbuild.build({absWorkingDir:root,entryPoints:[path.join(__dirname,'entries',name+'.ts')],bundle:true,write:false,platform:'node',format:'esm',target:'node22',sourcemap:false,metafile:true,legalComments:'none',logLevel:'silent',external:['firebase-admin/*']});
  payload['functions/'+name+'.mjs']=built.outputFiles[0].text;
  for(const key of Object.keys(built.metafile.inputs))inputs.add(key.replaceAll('\\','/'));
  for(const out of Object.values(built.metafile.outputs))for(const item of out.imports)if(!/^(node:|firebase-admin\/)/.test(item.path))throw Error('Unreviewed external import');
 }
 if([...inputs].some(p=>/^apps\/|functions\/src\/|identity-diagnostic/.test(p)))throw Error('Unexpected server source');
 payload['package.json']=JSON.stringify(manifest,null,2)+'\n';payload['package-lock.json']=JSON.stringify(lock,null,2)+'\n';
 payload['netlify.toml']='[build]\n  publish = "public"\n[functions]\n  directory = "functions"\n  node_bundler = "esbuild"\n  external_node_modules = ["firebase-admin"]\n[build.environment]\n  NODE_VERSION = "22"\n  AWS_LAMBDA_JS_RUNTIME = "nodejs22.x"\n';
 payload['public/index.html']='<!doctype html><meta charset="utf-8"><title>Spartan-G staging pilot</title><p>Private staging notification pilot. No student information is served here.</p>\n';
 const release={mode:'local-candidate-not-authorized-to-deploy',siteId:'5c733134-542b-4713-a3d9-d8f41394b03a',project:'spartan-g-assessment-staging',database:'(default)',origin:'https://spartang-notification-api-staging.netlify.app',functions:['notifications','outbox-capture','outbox-deliver'],schedules:{'outbox-capture':'* * * * *','outbox-deliver':'* * * * *'},currentCloudFlagsRemainFalse:true,activationRequiresSeparateApproval:true,maxPilotMilliseconds:1800000,maxRecipients:3,maxProofAttempts:10,maxVisibleAttempts:30,firstPilot:{recipients:1,proofAttempts:2,visibleAttempts:1},credentialsIncluded:false,sourceInputs:[...inputs].sort().map(p=>({path:p,sha256:sha(fs.readFileSync(path.join(root,p)))}))};
 payload['RELEASE.json']=JSON.stringify(release,null,2)+'\n';
 for(const text of Object.values(payload))if(/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----\s+[A-Za-z0-9+/]{32}/.test(text)||/"private_key"\s*:\s*"-----BEGIN/.test(text))throw Error('Private credential material rejected');
 payload.SHA256SUMS=Object.keys(payload).sort().map(p=>sha(Buffer.from(payload[p]))+'  '+p).join('\n')+'\n';
 for(const [p,text]of Object.entries(payload)){fs.mkdirSync(path.dirname(path.join(target,p)),{recursive:true});fs.writeFileSync(path.join(target,p),text,{flag:'wx'});}
 const inventory=Object.keys(payload).sort().map(p=>({path:p,bytes:Buffer.byteLength(payload[p]),sha256:sha(Buffer.from(payload[p]))}));
 fs.writeFileSync(path.join(target,'INVENTORY.json'),JSON.stringify(inventory,null,2)+'\n',{flag:'wx'});
 return {directory:target,files:inventory.length+1,sourceInputs:inputs.size,dependencies:manifest.dependencies,schedulesPreparedButNotInstalled:release.schedules};
}
module.exports={packagePilot};
if(require.main===module)packagePilot(process.argv[2]).then(r=>console.log(JSON.stringify(r))).catch(()=>{console.log(JSON.stringify({status:'LOCAL_PILOT_PACKAGING_FAILED'}));process.exitCode=1;});
