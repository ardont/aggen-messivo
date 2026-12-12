// Real stdio MCP handshake, with a deliberately empty key. No network.
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
const server=fileURLToPath(new URL('./server.mjs',import.meta.url));
const transport=new StdioClientTransport({command:process.execPath,args:[server],
  env:{OMNIROUTE_BASE_URL:'http://127.0.0.1:20128/v1',OMNIROUTE_API_KEY:'',SWARM_MAX_CALLS:'2'}});
const client=new Client({name:'aggen-smoke',version:'1.0.0'});
try{
  await client.connect(transport);
  const list=await client.listTools();
  assert.deepEqual(list.tools.map(t=>t.name).sort(),['delegate_analysis','swarm_status','worker_job']);
  const result=await client.callTool({name:'swarm_status',arguments:{}});
  const status=JSON.parse(result.content[0].text);
  assert.equal(status.configured,false);
  assert.equal(status.calls,0);
  const denied=await client.callTool({name:'delegate_analysis',arguments:{role:'scout',task:'test',share_approved:false}});
  assert.equal(denied.isError,true);
  console.log('PASS stdio MCP handshake, tools, local status and denied unapproved request (offline)');
}finally{await client.close();}
