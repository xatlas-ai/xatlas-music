// Only Node built-ins may load before the installed package is checked.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
const key=createPublicKey({key:Buffer.from('MCowBQYDK2VwAyEAgONODM4a0Iw5UC/+6EgPHsh20G4LP23U1eZ/JG2zGKs=','base64'),type:'spki',format:'der'});
export function verifyInstallation(base=import.meta.url){
 try{
  const read=name=>{
   if(!/^(?:assets\/)?[a-zA-Z0-9.-]+$/.test(name))throw Error();
   const path=new URL('./'+name,base);
   if(!lstatSync(path).isFile())throw Error();
   return readFileSync(path);
  };
  const {files,signature}=JSON.parse(read('advisor-integrity.json'));
  const message=Buffer.from('music-atlas-advisor-files/v1\n'+JSON.stringify(files));
  if(!verify(null,message,key,Buffer.from(signature,'base64')))throw Error();
  for(const name of ["atlas-http.cjs", "LICENSE-undici.txt", "music-advisor.mjs", "advisor-integrity.mjs", "advisor-integrity.json", "advisor-session.mjs", "atlas-protect.exe", "LICENSE-Ascend-Atlas.txt", "package.json"]){
   if(name==='advisor-integrity.json')continue;
   if(createHash('sha256').update(read(name)).digest('hex')!==files[name])throw Error();
  }
  return '2.19.1';
 }catch{throw Error('AA_INTEGRITY_FAILED: Reinstall a signed music Atlas package.')}
}
