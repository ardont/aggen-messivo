// Explicit live probe using only a harmless message. Load private env via node --env-file.
import { Broker,config } from './core.mjs';
const role=process.argv[2]||'scout';
if(!['scout','review','design'].includes(role)){console.error('Choose scout, review or design');process.exit(2);}
try{
 const broker=new Broker(config());const start=Date.now();
 const result=await broker.ask({role,task:'Connectivity check. Reply exactly OK.',share_approved:true});
 if(result.answer.trim()!=='OK')throw Error('Nonempty response received, but expected exact OK was not returned');
 console.log(JSON.stringify({ok:true,role,model:result.model,elapsed_ms:Date.now()-start,usage:result.usage}));
}catch(e){console.error(JSON.stringify({ok:false,role,error:String(e.message||'failed').slice(0,200)}));process.exitCode=1;}
