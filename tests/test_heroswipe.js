// The deck can be swiped: sideways deals the card away that way; a short drag settles back; a tap still opens it.
const { chromium } = require('playwright');
const fs=require('fs'), path=require('path');
const REPO = path.join(__dirname, '..');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};
(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
  const p=await b.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  p.setDefaultTimeout(8000);
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',body:`window.__SEED_ITEMS=${seed};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  if(await p.isVisible('#gate-login')){ await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit'); }
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(800);
  await p.click('#nav-outfits-btn'); await p.waitForTimeout(1500);
  const key = () => p.evaluate(()=>comboKey(heroCombo));
  const box = await p.locator('#outfit-hero > .hero-feature').boundingBox();
  const cy = box.y + 150, cx = box.x + box.width/2;
  const drag = async (dx, steps=8) => { await p.mouse.move(cx, cy); await p.mouse.down(); for(let i=1;i<=steps;i++){ await p.mouse.move(cx+dx*i/steps, cy+2); await p.waitForTimeout(12);} };

  // follows the finger
  let k0 = await key();
  await drag(60);
  check('the card follows the finger', await p.evaluate(()=>/translateX\(60/.test(document.querySelector('#outfit-hero > .hero-feature').style.transform)));
  await p.mouse.up(); await p.waitForTimeout(400);
  check('a short drag settles back without dealing', (await key())===k0 && await p.evaluate(()=>document.querySelector('#outfit-hero > .hero-feature').style.transform===''));
  check('and does not open the popup', await p.evaluate(()=>!heroPopOpen));

  // far enough deals, to the right
  await drag(130); await p.mouse.up(); await p.waitForTimeout(60);
  const mid = await p.evaluate(()=>{ const g=document.querySelector('#outfit-hero > .hero-leaving'); return { ghost:!!g, dir:g?g.style.getPropertyValue('--deal-dir'):null, from:g?g.style.getPropertyValue('--from-x'):null }; });
  check('a long swipe right deals the card away to the right', mid.ghost && mid.dir==='1' && parseFloat(mid.from)>100, JSON.stringify(mid));
  await p.waitForTimeout(500);
  check('with a new outfit in its place', (await key())!==k0);
  check('and it did not open the popup', await p.evaluate(()=>!heroPopOpen));

  // left
  const k1 = await key();
  await drag(-130); await p.mouse.up(); await p.waitForTimeout(60);
  check('a swipe left deals it to the left', await p.evaluate(()=>{ const g=document.querySelector('#outfit-hero > .hero-leaving'); return !!g && g.style.getPropertyValue('--deal-dir')==='-1'; }));
  await p.waitForTimeout(500);
  check('another new outfit', (await key())!==k1);

  // a fast flick that is short
  const k2 = await key();
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx+25, cy); await p.mouse.move(cx+50, cy); await p.mouse.up(); await p.waitForTimeout(500);
  check('a quick flick counts too', (await key())!==k2);

  // vertical is left to the page
  const k3 = await key();
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx+2, cy+60, {steps:5}); await p.mouse.up(); await p.waitForTimeout(300);
  check('an up and down drag does not deal', (await key())===k3);

  // tap opens (a mouse drag that ends on the card also clicks it, which a finger scrolling does not)
  await p.evaluate(()=>{ if(heroPopOpen) closeHeroPopup(); }); await p.waitForTimeout(500);
  await p.mouse.click(cx, cy); await p.waitForTimeout(500);
  check('a tap still opens the popup', await p.evaluate(()=>heroPopOpen));

  // in the popup
  const k4 = await key();
  const pb = await p.locator('#hero-pop-body > .outfit-card').boundingBox();
  const px = pb.x+pb.width/2, py = pb.y+pb.height/2;
  await p.mouse.move(px, py); await p.mouse.down(); for(let i=1;i<=8;i++){ await p.mouse.move(px+20*i, py); await p.waitForTimeout(12);} await p.mouse.up(); await p.waitForTimeout(600);
  const after = await key();
  check('the popup card swipes too', after!==k4 && await p.evaluate(()=>heroPopOpen), JSON.stringify({k4, after}));
  await b.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`); process.exit(results.every(Boolean)?0:1);
})();
