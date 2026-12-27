// The featured outfit is always in the grid too, as its last card — on All
// and on Faves — so it is still there to open or heart after you have scrolled past.
const { chromium } = require('playwright');
const { toFaves } = require('./nav');
const fs=require('fs'), path=require('path');
const REPO = path.join(__dirname, '..');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const mk=(t,b)=>({combo_key:`tb|seed_${t}|seed_${b}|none|none|none`, base:'topbottom', top_id:'seed_'+t, bottom_id:'seed_'+b, dress_id:null,
  jumper_id:null, jacket_id:null, shoe_id:null, extra_ids:[], fave_level:1, archived_at:null, created_at:new Date().toISOString()});
const SAVED=[mk(22,11), mk(23,11), mk(24,12)];
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};
(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
  const p=await b.newPage({viewport:{width:390,height:900}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.__SEED_ITEMS=${seed};window.__SEED_OUTFITS=${JSON.stringify(SAVED)};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(500);

  const keys = (sel) => p.evaluate(s=>[...document.querySelectorAll(s)].map(e=>e.dataset.key), sel);
  await toFaves(p, 700);
  const heroF = await p.evaluate(()=>comboKey(heroCombo));
  let grid = await keys('#saved-gallery .outfit-card');
  check('Faves: the featured outfit is in the grid', grid.includes(heroF), grid.join(' '));
  check('as its last card', grid[grid.length-1] === heroF);
  check('once, and every fave is in the grid', grid.length === 3 && new Set(grid).size === 3);
  check('"More faves" is showing', await p.isVisible('#saved-gallery-title'));
  await p.evaluate(()=>shuffleHero()); await p.waitForTimeout(700);
  const heroF2 = await p.evaluate(()=>comboKey(heroCombo));
  grid = await keys('#saved-gallery .outfit-card');
  check('after a shuffle, the new featured one is in the grid, last', grid[grid.length-1] === heroF2 && grid.length === 3, grid.join(' '));

  await p.evaluate(()=>setMode('outfits')); await p.waitForTimeout(900);
  const heroA = await p.evaluate(()=>comboKey(heroCombo));
  grid = await keys('#outfit-gallery .outfit-card');
  check('All: the featured outfit is in the grid, last', grid[grid.length-1] === heroA, grid.slice(-2).join(' '));

  await b.close();
  const n=results.filter(Boolean).length;
  console.log(`\n${n}/${results.length} checks passed`);
  process.exit(n===results.length?0:1);
})();
