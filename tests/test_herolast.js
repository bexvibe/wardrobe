const { chromium } = require('playwright'); const fs=require('fs'), path=require('path');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(path.join(__dirname,'..','supabase/seed-items.json'),'utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};
(async()=>{
  const b=await chromium.launch(); const p=await b.newPage({viewport:{width:390,height:900}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',body:`window.__SEED_ITEMS=${seed};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(500);
  await p.evaluate(()=>setMode('outfits')); await p.waitForTimeout(1000);
  const r=await p.evaluate(()=>{
    const cards=[...document.querySelectorAll('#outfit-gallery .outfit-card')].map(c=>c.dataset.key);
    return { heroKey: heroCombo ? comboKey(heroCombo) : null, last: cards[cards.length-1], n: cards.length,
             dupes: cards.length !== new Set(cards).size };
  });
  check('the featured outfit is the last card in the list', r.heroKey && r.heroKey === r.last, JSON.stringify(r));
  check('and appears there only once', !r.dupes);
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`);
  await b.close(); process.exitCode = results.every(Boolean)?0:1;
})();
