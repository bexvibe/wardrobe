// Pinning filters to the top bar: the Filters sheet picks them, a tap pins instead of filtering.
const { chromium } = require('playwright');
const fs=require('fs'), path=require('path');
const REPO = path.join(__dirname, '..');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};
const shot = n => path.join(__dirname,'shots',n);
(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
  const ctx=await b.newContext({viewport:{width:390,height:844}});
  const p=await ctx.newPage();
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  p.setDefaultTimeout(8000);
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',body:`window.__SEED_ITEMS=${seed};window.__WITH_TAGS=true;window.__WITH_STARS=true;window.__WITH_PINS=true;\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  if(await p.isVisible('#gate-login')){ await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit'); }
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(800);
  await p.evaluate(()=>localStorage.removeItem('wardrobe.pinnedFilters'));
  await p.click('#nav-outfits-btn'); await p.waitForTimeout(1500);

  check('the bar has a Customize button with a plus', await p.locator('#outfit-tabs .pin-add svg').count()===1 && (await p.locator('#outfit-tabs .pin-add').textContent()).trim()==='Customize');
  await p.click('#outfit-tabs .pin-add'); await p.waitForTimeout(500);
  const head = await p.evaluate(()=>({t:document.getElementById('filter-sheet-title').textContent, clear:getComputedStyle(document.getElementById('filter-sheet-clear')).visibility, save:!!document.getElementById('filter-sheet-save'), see:!!document.getElementById('filter-sheet-see')}));
  check('the sheet says Pin your top filters', head.t==='Pin your top filters', head.t);
  check('there is no Clear all', head.clear==='hidden');
  check('and the button says Save', head.save && !head.see);
  await p.screenshot({path:shot('pins-main.png')});

  const rows = await p.evaluate(()=>[...document.querySelectorAll('#filter-sheet [data-filter-row]')].map(e=>e.dataset.filterRow));
  console.log('  rows', rows.join(','));
  // Starred pins on tap, with a pin not a switch
  if(rows.includes('stars')){
    check('Starred has a pin, not a switch', await p.evaluate(()=>!!document.querySelector('[data-filter-row=stars] .pin-mark') && !document.querySelector('[data-filter-row=stars] .row-switch')));
    await p.click('[data-filter-row=stars]'); await p.waitForTimeout(200);
    check('tapping it pins it and fills the pin, and does not filter', await p.evaluate(()=>document.querySelector('[data-filter-row=stars] .pin-ic').classList.contains('on') && !starFilter));
    check('it appears as a chip in the sheet', await p.locator('#filter-sheet .filter-active .filter-chip').count()===1);
  }
  // Faves
  await p.click('[data-filter-row=faves]'); await p.waitForTimeout(400);
  await p.click('#filter-sheet [data-key="2"]'); await p.waitForTimeout(200);
  check('a fave level pins', await p.evaluate(()=>pinHas(pinDraft,'fave','2') && faveFilter.outfits.length===0));
  await p.click('#filter-sheet-back'); await p.waitForTimeout(400);
  // Tags
  if(await p.locator('[data-filter-row=tags]').count()){
    await p.click('[data-filter-row=tags]'); await p.waitForTimeout(400);
    check('a tag has a pin and no pencil', await p.evaluate(()=>!!document.querySelector('#filter-section-list .pin-mark') && !document.querySelector('#filter-section-list .pick-edit')));
    await p.click('#filter-section-list .capsule-pick'); await p.waitForTimeout(200);
    await p.screenshot({path:shot('pins-tags.png')});
    await p.click('#filter-sheet-back'); await p.waitForTimeout(400);
  }
  // A piece
  await p.click('[data-filter-row=pieces]'); await p.waitForTimeout(400);
  await p.click('[data-filter-cat="Pants"]'); await p.waitForTimeout(600);
  check('pieces show a pin in the corner', await p.locator('#picker-gallery .picker-tile .pin-corner').count()>2);
  check('and the none tile has one too', await p.locator('#picker-gallery .picker-none .pin-corner').count()===1);
  await p.click('#picker-gallery .picker-tile:not(.picker-none)'); await p.waitForTimeout(200);
  await p.click('#picker-gallery .picker-none'); await p.waitForTimeout(200);
  check('pinned ones fill', await p.locator('#picker-gallery .pin-corner.on').count()===2);
  check('and nothing filtered', await p.evaluate(()=>outfitFilters.Pants.type==='any'));
  await p.screenshot({path:shot('pins-pieces.png')});
  await p.click('#filter-sheet-back'); await p.waitForTimeout(300);
  await p.click('#filter-sheet-back'); await p.waitForTimeout(300);
  const n = await p.evaluate(()=>pinDraft.length);
  await p.click('#filter-sheet-save'); await p.waitForTimeout(600);
  check('Save puts the pins in the bar', await p.evaluate(n=>document.querySelectorAll('#outfit-tabs .bar-chips .tab:not(.quick-faves):not(.pin-add)').length===n, n), `n=${n}`);
  await p.screenshot({path:shot('pins-bar.png')});
  // Tap a pin in the bar: it filters
  await p.click('#outfit-tabs .bar-chips .tab:not(.quick-faves):not(.pin-add)'); await p.waitForTimeout(500);
  check('tapping a pinned chip filters by it', await p.evaluate(()=>document.querySelector('#outfit-tabs .bar-chips .tab:not(.quick-faves):not(.pin-add)').classList.contains('active')));
  // Persist
  await p.reload(); await p.waitForTimeout(600);
  if(await p.isVisible('#gate-login')){ await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit'); }
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(800);
  await p.click('#nav-outfits-btn'); await p.waitForTimeout(1500);
  check('and they were written to the database', await p.evaluate(()=>{ const db=JSON.parse(localStorage.getItem('fake-sb-db')||'{}'); return (db.pinned_filters||[]).length===1 && db.pinned_filters[0].pins.length>0; }));
  await p.evaluate(()=>localStorage.removeItem('wardrobe.pinnedFilters'));
  await p.reload(); await p.waitForTimeout(600);
  if(await p.isVisible('#gate-login')){ await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit'); }
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(800);
  await p.click('#nav-outfits-btn'); await p.waitForTimeout(1500);
  check('they are still there after a reload', await p.evaluate(n=>document.querySelectorAll('#outfit-tabs .bar-chips .tab:not(.quick-faves):not(.pin-add)').length===n, n));
  // Cancel by closing
  await p.click('#outfit-tabs .pin-add'); await p.waitForTimeout(400);
  await p.evaluate(()=>{ pinDraft = []; closeFilterSheet(); }); await p.waitForTimeout(400);
  check('closing without Save keeps what was pinned', await p.evaluate(n=>pinned.length===n, n));
  await p.evaluate(()=>{ openFilterSheet(); }); await p.waitForTimeout(400);
  check('and the normal Filters sheet is back to normal', await p.evaluate(()=>document.getElementById('filter-sheet-title').textContent==='Filters' && !!document.getElementById('filter-sheet-see')));
  await b.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`); process.exit(results.every(Boolean)?0:1);
})();
