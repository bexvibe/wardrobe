// A shirt over a tee is two pieces, so it has two locks, each holding its own piece,
// and the expanded view shows the deck behind the card.
const { chromium } = require('playwright');
const fs=require('fs'), path=require('path');
const REPO = path.join(__dirname, '..');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};
(async()=>{
  const b=await chromium.launch();
  const p=await b.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',body:`window.__SEED_ITEMS=${seed};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  if(await p.isVisible('#gate-login')){ await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit'); }
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(800);
  await p.click('#nav-outfits-btn'); await p.waitForTimeout(1500);
  await p.click('#outfit-hero .hero-feature',{position:{x:3,y:3}}); await p.waitForTimeout(500);
  let got=false;
  for(let i=0;i<300 && !got;i++){
    got = await p.evaluate(()=>!!heroCombo.overtop && heroCombo.top && [...document.querySelectorAll('#hero-pop-body > .outfit-card .hero-slot.pair img')].length===2);
    if(!got){ await p.click('#hero-pop-shuffle'); await p.waitForTimeout(300); }
  }
  check('found a shirt over a tee', got);
  if(got){
    await p.waitForTimeout(500);
    check('the pair has two locks', await p.locator('#hero-pop-body .hero-slot.pair .hero-lock').count()===2);
    const pos = await p.evaluate(()=>[...document.querySelectorAll('#hero-pop-body .hero-slot.pair .hero-lock')].map(e=>e.getBoundingClientRect().left));
    check('side by side, one under each photo', pos[0] < pos[1] - 20, JSON.stringify(pos));
    await p.screenshot({path:path.join(__dirname,'shots/herolockpair.png')});
    const ids = await p.evaluate(()=>[heroCombo.overtop.id, heroCombo.top.id]);
    await p.click('#hero-pop-body .hero-slot.pair .hero-lock.pl'); await p.waitForTimeout(400);
    const st = await p.evaluate(([o,t])=>({o:heroPieceLocked(heroCombo.overtop), t:heroPieceLocked(heroCombo.top), same: heroCombo.overtop.id===o && heroCombo.top.id===t}), ids);
    check('locking the shirt holds only the shirt', st.o && !st.t && st.same, JSON.stringify(st));
    await p.click('#hero-pop-body .hero-slot.pair .hero-lock.pr'); await p.waitForTimeout(400);
    check('and the tee holds on its own', await p.evaluate(()=>heroPieceLocked(heroCombo.overtop)&&heroPieceLocked(heroCombo.top)&&document.querySelector('#hero-pop-body .hero-slot.pair').classList.contains('locked')));
    await p.click('#hero-pop-body .hero-slot.pair .hero-lock.pl'); await p.waitForTimeout(400);
    check('unlocking one leaves the other', await p.evaluate(()=>!heroPieceLocked(heroCombo.overtop)&&heroPieceLocked(heroCombo.top)));
  }
  check('the expanded view has a deck behind the card', await p.evaluate(()=>getComputedStyle(document.getElementById('hero-pop-body'),'::before').content!=='none'));
  await b.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`); process.exit(results.every(Boolean)?0:1);
})();
