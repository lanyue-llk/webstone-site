import {createServer} from 'node:http';
import {readFile,stat,realpath} from 'node:fs/promises';
import {resolve,join,extname,sep} from 'node:path';

const root=await realpath('web/out');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.ico':'image/x-icon','.webmanifest':'application/manifest+json'};
const server=createServer(async(request,response)=>{
  try {
    const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    let file=resolve(root,`.${pathname}`);
    if(file!==root&&!file.startsWith(root+sep)){response.writeHead(404).end();return;}
    let target;
    for(const candidate of [file,`${file}.html`,join(file,'index.html')]) {
      if(!candidate.startsWith(root+sep))continue;
      try { if((await stat(candidate)).isFile()){target=candidate;break;} }
      catch(error) { if(!['ENOENT','ENOTDIR'].includes(error.code))throw error; }
    }
    if(!target){response.writeHead(404).end();return;}
    file=await realpath(target);
    if(!file.startsWith(root+sep)){response.writeHead(404).end();return;}
    const body=await readFile(file);
    response.writeHead(200,{'Content-Type':types[extname(file)]??(extname(file)?'application/octet-stream':'text/html'),'Cache-Control':'no-store'});
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
});
server.listen(4173,'127.0.0.1');
