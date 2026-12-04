import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { build } from 'esbuild';
const dry = '.wrangler/phase8-dry';
const worker = new Miniflare(convertV4MiniflareOptions({
  modules: true, scriptPath: resolve(dry, 'index.js'), compatibilityDate: '2026-11-28', host: '127.0.0.1',
  bindings: { FIREBASE_PROJECT_ID: 'demo-savi' },
  assets: { directory: resolve('dist-savi-dev'), run_worker_first: ['/api', '/api/*'], routerConfig: { has_user_worker: true },
    assetConfig: { not_found_handling: 'single-page-application' } },
}));
const id = 'AAAAAAAAAAAAAAAAAAAAAA';
const cases = [
  ['GET','/api/health',200], ['GET','/api/cards/invalid',404], ['POST','/api/cards/'+id,405],
  ['PATCH','/api/me/wallets/'+id+'/mode',401], ['GET','/api/me/wallets/'+id+'/mode',405],
  ['GET','/api/me/wallets/'+id,401], ['GET','/api/me/profile',401], ['GET','/api/admin/health',401],
  ['GET','/api/admin/orders/summary',401], ['POST','/api/admin/orders/search',401],
];
function headers(reply) {
  return { status: reply.status, cache: reply.headers.get('Cache-Control'), robots: reply.headers.get('X-Robots-Tag'),
    referrer: reply.headers.get('Referrer-Policy'), permissions: reply.headers.get('Permissions-Policy') };
}
try {
  for (const [method,path,status] of cases) {
    const reply=await worker.dispatchFetch('http://127.0.0.1'+path,{method});
    const meta=headers(reply);
    if(meta.status!==status || meta.cache!=='no-store' || meta.robots!=='noindex, nofollow' || meta.referrer!=='no-referrer'
      || (await reply.json()).success!==(status===200)) {
      console.log(JSON.stringify({method,path,...meta}));
      throw Error('Unexpected workerd API route');
    }
  }
  console.log(JSON.stringify({workerdRouteChecks:cases.length}));
  const page = await worker.dispatchFetch('http://127.0.0.1/c/'+id,{headers:{'Sec-Fetch-Mode':'navigate',Accept:'text/html'}});
  const html=await page.text();
  const meta=headers(page);
  if(meta.status!==200 || !html.includes('name="robots" content="noindex, nofollow"') || meta.cache!=='no-store'
    || meta.robots!=='noindex, nofollow' || meta.referrer!=='no-referrer' || !meta.permissions?.includes('geolocation=(self)')) {
    console.log(JSON.stringify({robotsMeta:html.includes('name="robots" content="noindex, nofollow"'),...meta}));
    throw Error('Unexpected workerd public HTML protections');
  }
  // Serve the export module only inside Playwright's local page interception.
  const exportHarness=await build({entryPoints:['src/admin/qrExport.ts'],bundle:true,format:'esm',write:false,
    platform:'browser',define:{'import.meta.env':'{}'}});
  const {chromium,firefox,webkit}=await import('@playwright/test');
  const builtRoutes = ['/', '/login', '/c/invalid', '/dashboard', '/admin/orders'];
  for(const [engine,options] of [[chromium,{executablePath:process.env.SAVI_BROWSER_PATH}],[chromium,{channel:'msedge'}],[chromium,{channel:'chrome'}],[firefox,{}],[webkit,{}]]) {
  const browser=await engine.launch(options);
  try {
    const tab=await browser.newPage();
    const errors=[];
    await tab.exposeFunction('recordPolicyFailure',directive=>errors.push(directive));
    await tab.addInitScript(()=>document.addEventListener('securitypolicyviolation',e=>window.recordPolicyFailure(e.effectiveDirective)));
    for(const [i,route] of builtRoutes.entries()){
      await tab.setViewportSize({width:[320,375,768,1280,320][i],height:820});
      const response=await tab.goto(new URL(route,await worker.ready).href);
      if(!response.headers()['content-security-policy']?.includes("default-src 'self'")) throw Error('Missing enforced CSP');
      if(route === '/admin/orders' && !response.headers()['permissions-policy']?.includes('camera=(self)')) {
        throw Error('Missing same-origin camera policy');
      }
      await tab.getByRole('main').waitFor();
    }
    await tab.goto(new URL('/login',await worker.ready).href);
    const google = tab.locator('.google-sign-in img');
    if (await google.getAttribute('src') !== '/google-g.svg' || !(await google.evaluate(image => image.decode().then(() => image.naturalWidth > 0)))) {
      throw Error('Local Google branding failed under CSP');
    }
    const en=JSON.parse(readFileSync('src/locales/en.json','utf8'));
    const ar=JSON.parse(readFileSync('src/locales/ar.json','utf8'));
    const name=(ar.publicModes.foundHeading + ' ').repeat(4).trim();
    let card={state:'activated',mode:'personal',profile:{fullName:name}};
    await tab.route('**/api/cards/'+id,route=>route.fulfill({json:{success:true,data:card}}));
    await tab.goto(new URL('/c/'+id,await worker.ready).href);
    await tab.getByRole('heading',{name,exact:true}).waitFor();
    await tab.getByRole('combobox',{name:en.common.language}).selectOption('ar');
    for(const width of [320,375,768,1280]){
      await tab.setViewportSize({width,height:820});
      if(!await tab.evaluate(()=>document.documentElement.dir==='rtl' && document.documentElement.scrollWidth<=innerWidth)){
        throw Error('RTL layout overflow');
      }
    }
    card={state:'activated',mode:'lost',profile:{recoveryWhatsapp:'+12025550103'}};
    await tab.reload();
    const share=tab.getByRole('button',{name:ar.card.shareLocation});
    await share.click();
    await tab.evaluate(()=>Object.defineProperty(navigator,'geolocation',{configurable:true,
      value:{getCurrentPosition:(_,fail)=>fail({code:1})}}));
    await tab.getByRole('button',{name:ar.publicModes.useLocation}).click();
    await tab.getByText(ar.publicModes.locationDenied,{exact:true}).waitFor();
    if(!await tab.getByRole('link',{name:ar.dashboard.message,exact:true}).isVisible()) throw Error('Missing contact fallback');
    await tab.getByRole('button',{name:ar.publicModes.cancelLocation}).click();
    if(!await share.evaluate(el=>el===document.activeElement))throw Error('Lost keyboard focus');
    await tab.route('**/fixture-export.mjs', route=>route.fulfill({
      contentType:'text/javascript', body:Buffer.from(exportHarness.outputFiles[0].contents),
    }));
    for(const format of ['png','svg','pdf','png.zip','svg.zip']){
      const [download]=await Promise.all([tab.waitForEvent('download'), tab.evaluate(async ({id,format})=>{
        const exporter=await import('/fixture-export.mjs');
        await exporter.exportCards([id],{base:location.origin,key:'local'},format);
      },{id,format})]);
      if(await download.failure() || !download.suggestedFilename().endsWith(format.split('.').at(-1))) throw Error('Download failed');
      await download.delete();
    }
    if(errors.length) throw Error('CSP blocked '+[...new Set(errors)].join(','));
    console.log('Five built routes and five local CSP export checks passed:',options.channel || engine.name());
  } finally {await browser.close()}
  }
} finally { await worker.dispose(); }
const sources=[['.dev.vars',['FIREBASE_CLIENT_EMAIL','FIREBASE_PRIVATE_KEY','ACTIVATION_PIN_SECRET']],
  ['.env.savi-dev-test.local',['ADMIN_TEST_EMAIL','ADMIN_TEST_PASSWORD','NORMAL_TEST_EMAIL','NORMAL_TEST_PASSWORD']]];
const signatures=sources.flatMap(([path,names])=>{
  if(!existsSync(path)) return [];
  const env=parseEnv(readFileSync(path,'utf8'));
  return names.flatMap((name) => name === 'FIREBASE_PRIVATE_KEY' ? (env[name] ?? '').split(/\\n|[\r\n]+/)
    .map((line) => line.trim()).filter((line) => /^[A-Za-z0-9+/=]{48,}$/.test(line)) : env[name] ? [env[name]] : []);
});
let files=0;
let matches=0;
function scan(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const file=join(dir,entry.name);
    if(entry.isDirectory()){scan(file);continue;}
    if(!entry.isFile())continue;
    files++;
    const source=readFileSync(file,'utf8');
    if(/^\.(?:env|dev\.vars)|phase[0-9].*validation|service[-_]?account.*\.json$/i.test(basename(file))
      || /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----\s+[A-Za-z0-9+/=]{48,}/.test(source)
      || /eyJ[A-Za-z0-9_-]{16,}\.eyJ[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{40,}/.test(source)
      || signatures.some((value)=>source.includes(value)||source.includes(JSON.stringify(value).slice(1,-1)))) matches++;
  }
}
for(const directory of ['dist','dist-savi-dev',dry])scan(directory);
console.log(JSON.stringify({artifactFiles:files,credentialSignaturesPresent:signatures.length>0,privateMatches:matches}));
if(!files||!signatures.length||matches)process.exitCode=1;

