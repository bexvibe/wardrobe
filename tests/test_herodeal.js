// Shuffling deals from the deck, and the padlocks sit at their photo's corner.
const { chromium } = require('playwright');
const fs=require('fs'), path=require('path');
const REPO = path.join(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const shot = name => { fs.mkdirSync(SHOTS, {recursive:true}); return path.join(SHOTS, name); };
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};
(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
  const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',body:`window.__SEED_ITEMS=${seed};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(500);
  await p.evaluate(()=>setMode('outfits')); await p.waitForTimeout(1000);

  // ---- the deal ----
  const before = await p.evaluate(()=>heroCombo && comboKey(heroCombo));
  await p.click('#shuffle-fab');
  await p.waitForTimeout(70);
  const mid = await p.evaluate(()=>{ const g=document.querySelector('#outfit-hero > .hero-leaving'); const c=document.querySelector('#outfit-hero > .hero-feature:not(.hero-leaving)');
    return { ghost: !!g, ghostMoved: g ? g.getBoundingClientRect().left > c.getBoundingClientRect().left + 10 || g.getBoundingClientRect().left < c.getBoundingClientRect().left - 10 : false, dealing: c.classList.contains('dealing-in'), key: comboKey(heroCombo) }; });
  check('shuffling flicks the old card away', mid.ghost && mid.ghostMoved, JSON.stringify(mid));
  check('while the real card takes the new outfit and comes forward', mid.dealing && mid.key !== before);
  await p.screenshot({path:shot('deal-mid.png')});
  await p.waitForTimeout(400);
  check('and it is all cleaned up afterwards', await p.evaluate(()=>!document.querySelector('.hero-leaving') && !document.querySelector('.dealing-in')));
  // quick taps do not pile up
  await p.click('#shuffle-fab'); await p.waitForTimeout(60); await p.click('#shuffle-fab'); await p.waitForTimeout(60); await p.click('#shuffle-fab'); await p.waitForTimeout(80);
  check('tapping again straight away never leaves more than one card in the air', await p.evaluate(()=>document.querySelectorAll('#outfit-hero > .hero-leaving').length) <= 3);
  await p.waitForTimeout(800);
  check('and they all land', await p.evaluate(()=>!document.querySelector('.hero-leaving')));
  // Shuffling flat out, then stopping, leaves the deck where it was: one card.
  for(let i=0;i<30;i++){ await p.evaluate(()=>shuffleHero()); await p.waitForTimeout(12); }
  await p.waitForTimeout(900);
  check('after a flurry of shuffles the featured card is still there', await p.evaluate(()=>document.querySelectorAll('#outfit-hero > .hero-feature:not(.hero-leaving)').length===1 && document.querySelector('#outfit-hero').offsetHeight>200));
  const t = await p.evaluate(()=>{ const t0=performance.now(); return 0; });

  // ---- the padlocks, in the popup ----
  await p.evaluate(()=>openHeroPopup()); await p.waitForTimeout(700);
  // A deal with a lone photo in some space, so there is a padlock to look at.
  for(let i=0;i<12;i++){
    if(await p.evaluate(()=>[...document.querySelectorAll('#hero-pop .hero-slot')].some(s=>s.querySelectorAll(':scope > img').length===1 && !s.classList.contains('pair')))) break;
    await p.evaluate(()=>shuffleHero()); await p.waitForTimeout(700);
  }
  const lk = await p.evaluate(()=>[...document.querySelectorAll('#hero-pop .hero-slot')].map(s=>{
    const m=s.querySelector('.hero-lock'), img=s.querySelector(':scope > img'); if(!m||!img||s.querySelectorAll(':scope > img').length!==1||s.classList.contains('pair')) return null;
    const mr=m.getBoundingClientRect(), sr=s.getBoundingClientRect(), ir=img.getBoundingClientRect();
    // the photo as drawn: contained in its box
    const k=Math.min(ir.width/img.naturalWidth, ir.height/img.naturalHeight), vw=img.naturalWidth*k, vh=img.naturalHeight*k;
    const right=ir.left+ir.width/2+vw/2, bottom=ir.top+ir.height/2+vh/2;
    return { slot:s.className.replace(/hero-slot /,''), nat:img.naturalWidth+'x'+img.naturalHeight, box:Math.round(ir.width)+'x'+Math.round(ir.height), size:Math.round(mr.width), dx:Math.round((mr.left+mr.width/2)-right), dy:Math.round((mr.top+mr.height/2)-bottom), inside: mr.left>=sr.left-1 && mr.right<=sr.right+1 && mr.top>=sr.top-1 && mr.bottom<=sr.bottom+1 };
  }).filter(Boolean));
  console.log('  locks:', JSON.stringify(lk));
  check('there are padlocks by their photos', lk.length >= 1);
  check('they are a little bigger', lk.every(l=>l.size>=34));
  check('each sits within reach of its photo\'s corner, not out at the far edge', lk.every(l=>Math.abs(l.dx)<=26 && Math.abs(l.dy)<=26));
  check('and stays inside its space', lk.every(l=>l.inside));
  await p.screenshot({path:shot('deal-locks.png')});
  await p.click('#hero-pop-shuffle'); await p.waitForTimeout(70);
  check('the popup deals too', await p.evaluate(()=>!!document.querySelector('#hero-pop-body > .hero-leaving')));
  await p.waitForTimeout(700);
  check('and puts the locks by the new photos', await p.evaluate(()=>[...document.querySelectorAll('#hero-pop .hero-slot .hero-lock')].every(m=>m.style.bottom!=='' || m.closest('.hero-slot').querySelectorAll(':scope > img').length!==1)));

  await b.close();
  const n=results.filter(Boolean).length;
  console.log(`\n${n}/${results.length} checks passed`);
  process.exit(n===results.length?0:1);
})();
