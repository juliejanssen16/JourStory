import http from 'node:http';
import worker from '../dist/server/index.js';
import {makeEnv} from './local-env.mjs';
// Local-only synthetic visitor and in-memory database. This server is never deployed.
const env=makeEnv();
const portArg=process.argv.indexOf('--port'),hostArg=process.argv.indexOf('--host');
const port=Number(portArg>=0?process.argv[portArg+1]:process.env.PORT||4173), host=hostArg>=0?process.argv[hostArg+1]:'127.0.0.1';
const server=http.createServer(async(req,res)=>{
 try{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const headers=new Headers(req.headers);headers.set('oai-authenticated-user-id','local-synthetic-visitor');
  const response=await worker.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}),env,{});
  res.writeHead(response.status,Object.fromEntries(response.headers.entries()));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(e){res.writeHead(500);res.end('Preview error.')}
});server.listen(port,host,()=>console.log('JourStory local test preview on '+port));
