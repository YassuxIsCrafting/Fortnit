// Test du jeu dans un vrai navigateur, sans fenêtre (Edge ou Chrome « headless », piloté par le protocole DevTools).
// Sert au tour du tableur, qui tourne sans personne devant l'écran (le volet navigateur de l'app n'y est pas fiable).
// Utilisation : node tools/test-jeu.js [fichier-de-test.js] [--attente=ms]
//  - lance tools/serve.js sur un port libre, ouvre le jeu, attend qu'il soit chargé ;
//  - exécute le fichier de test dans la page (corps d'une fonction async : `return` renvoie un résultat, `throw` = échec) ;
//  - affiche les erreurs de la console et les exceptions ; code de sortie 1 s'il y en a ou si le test échoue.
//    (le serveur multi local, port 8787, n'est pas lancé : ses erreurs de connexion sont ignorées)
// Aides disponibles dans le fichier de test : avance(n,dt) fait tourner loop() n images à la main (fenêtre masquée = pas
// d'images), attends(ms) patiente.
const {spawn}=require('child_process'),fs=require('fs'),path=require('path'),os=require('os'),net=require('net');
const args=process.argv.slice(2),fic=args.find(a=>!a.startsWith('--')),attente=+(args.find(a=>a.startsWith('--attente='))||'=4000').split('=')[1];
const NAV=[process.env.NAVIGATEUR,'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p));
if(!NAV){console.error('Aucun navigateur trouvé (Edge/Chrome) : mets son chemin dans NAVIGATEUR.');process.exit(2)}
const portLibre=()=>new Promise(r=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>r(p))})});
const dors=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const pJeu=await portLibre(),pDbg=await portLibre(),profil=fs.mkdtempSync(path.join(os.tmpdir(),'test-jeu-'));
  const srv=spawn(process.execPath,[path.join(__dirname,'serve.js'),path.join(__dirname,'..'),String(pJeu)],{stdio:'ignore'});
  const nav=spawn(NAV,['--headless=new','--remote-debugging-port='+pDbg,'--user-data-dir='+profil,'--no-first-run','--no-default-browser-check',
    '--use-angle=swiftshader','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--window-size=1280,720','about:blank'],{stdio:'ignore'});
  let fini=false;const fin=code=>{if(fini)return;fini=true;try{nav.kill()}catch(e){}try{srv.kill()}catch(e){}setTimeout(()=>{try{fs.rmSync(profil,{recursive:true,force:true})}catch(e){}process.exit(code)},500)};
  setTimeout(()=>{console.error('Délai dépassé (90 s)');fin(1)},90000);
  // Récupère l'onglet ouvert par le navigateur
  let ws;for(let i=0;i<50&&!ws;i++){await dors(200);try{const l=await (await fetch('http://127.0.0.1:'+pDbg+'/json/list')).json();const pg=l.find(t=>t.type==='page');if(pg)ws=pg.webSocketDebuggerUrl}catch(e){}}
  if(!ws){console.error('Le navigateur ne répond pas');return fin(1)}
  const so=new WebSocket(ws);await new Promise((ok,ko)=>{so.onopen=ok;so.onerror=ko});
  let id=0;const att=new Map(),erreurs=[],ecoute={};
  so.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&att.has(m.id)){att.get(m.id)(m);att.delete(m.id);return}
    if(m.method==='Runtime.exceptionThrown'){const d=m.params.exceptionDetails;erreurs.push('Exception : '+((d.exception&&d.exception.description)||d.text)+' (ligne '+d.lineNumber+')')}
    else if(m.method==='Runtime.consoleAPICalled'&&(m.params.type==='error'||m.params.type==='assert'))erreurs.push('console.error : '+m.params.args.map(a=>a.value??a.description??'').join(' '))
    else if(m.method==='Log.entryAdded'&&m.params.entry.level==='error'&&!/favicon/.test(m.params.entry.url||'')&&!/:8787\//.test(m.params.entry.text))erreurs.push('Navigateur : '+m.params.entry.text+(m.params.entry.url?' ('+m.params.entry.url+')':''));
    if(ecoute[m.method]){ecoute[m.method]();delete ecoute[m.method]}};
  const cmd=(method,params={})=>new Promise(r=>{const i=++id;att.set(i,r);so.send(JSON.stringify({id:i,method,params}))});
  await cmd('Runtime.enable');await cmd('Log.enable');await cmd('Page.enable');
  const charge=new Promise(r=>ecoute['Page.loadEventFired']=r);
  await cmd('Page.navigate',{url:'http://127.0.0.1:'+pJeu+'/'});
  await Promise.race([charge,dors(30000)]);await dors(attente);
  console.log('Jeu chargé : http://127.0.0.1:'+pJeu+'/ ('+path.basename(NAV)+' sans fenêtre)');
  let echec=false;
  if(fic){const code=fs.readFileSync(fic,'utf8');
    const expr='(async()=>{const attends=ms=>new Promise(r=>setTimeout(r,ms));let _t=performance.now();'+
      'const avance=(n=60,dt=16)=>{for(let i=0;i<n;i++){_t+=dt;if(typeof loop==="function")loop(_t)}};\n'+code+'\n})()';
    const r=await cmd('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true});
    if(r.result.exceptionDetails){echec=true;const d=r.result.exceptionDetails;console.log('ÉCHEC du test : '+((d.exception&&d.exception.description)||d.text))}
    else console.log('Test OK'+(r.result.result.value!==undefined?' : '+JSON.stringify(r.result.result.value):''));
    await dors(500)}
  if(erreurs.length){console.log(erreurs.length+' erreur(s) :');for(const e of [...new Set(erreurs)])console.log('  - '+e)}else console.log('Console sans erreur');
  fin(echec||erreurs.length?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
