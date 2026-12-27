// An outfit arranged by hand still shows its padlocks, each at its own piece's corner.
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
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',body:`window.__SEED_ITEMS=${seed};window.__WITH_LAYOUTS=true;\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  if(await p.isVisible('#gate-login')){ await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit'); }
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(800);
  await p.click('#nav-outfits-btn'); await p.waitForTimeout(1500);
  // a top-and-bottom outfit, arranged by hand with a tilt
  for(let i=0;i<200;i++){ if(await p.evaluate(()=>heroCombo.base==='topbottom' && !heroCombo.overtop)) break; await p.evaluate(()=>shuffleHero()); await p.waitForTimeout(30); }
  await p.waitForTimeout(500);
  await p.evaluate(()=>{ const c=heroCombo, k=comboKey(c); const L={}; let z=1;
    [c.top,c.bottom].forEach((x,i)=>{ L[x.id]={x:i?62:36,y:i?68:30,s:0.46,r:i?9:-8,z:z++}; });
    outfitLayouts[k]=L; renderHero(); });
  await p.waitForTimeout(1200);
  const info = await p.evaluate(()=>{ const bd=document.querySelector('#outfit-hero .hero-board .lboard'); const W=bd.offsetWidth,H=bd.offsetHeight;
    return { board:!!bd, W, H, marks:[...bd.querySelectorAll('.board-lock')].map(e=>({x:parseFloat(e.style.left),y:parseFloat(e.style.top)})), pieces:[...bd.querySelectorAll('.lpc')].map(e=>({x:parseFloat(e.style.left)/100*W, y:parseFloat(e.style.top)/100*H})) }; });
  check('the arranged card is drawn as a board', info.board);
  check('with a lock for each piece', info.marks.length===2, JSON.stringify(info.marks));
  const inside = info.marks.every(m=>m.x>=16&&m.x<=info.W-16&&m.y>=16&&m.y<=info.H-16);
  check('each inside the board', inside);
  check('each to the lower right of its piece centre', info.marks.every(m=>info.pieces.some(pc=>m.x>pc.x && m.y>pc.y && Math.hypot(m.x-pc.x,m.y-pc.y)<info.W*0.5)), JSON.stringify(info));
  check('and clear of each other', Math.hypot(info.marks[0].x-info.marks[1].x, info.marks[0].y-info.marks[1].y)>=30);
  check('and clear of the heart', info.marks.every(m=>!(m.x>info.W-56&&m.y<56)));
  await p.screenshot({path:path.join(__dirname,'shots/boardlocks.png')});
  // locked state follows
  await p.evaluate(()=>{ lockHeroSlot('bottom'); });
  await p.waitForTimeout(800);
  check('a locked piece shows a closed, filled lock', await p.evaluate(()=>document.querySelectorAll('#outfit-hero .board-lock.on').length===1));
  await b.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`); process.exit(results.every(Boolean)?0:1);
})();
