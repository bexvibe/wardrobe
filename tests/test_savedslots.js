// Faves gets the same piece filters Outfits has. The difference is what they
// mean: on Outfits a slot filter is a list to draw from, on Faves it is a
// test an outfit you already kept has to pass. The two pages also have to
// keep their own settings — narrowing what you are browsing must not narrow
// what you have kept.
const { chromium } = require('playwright');
const { toFaves, leaveSheet, openFilterSection, openFilterCategory, filterBack, tickFilter } = require('./nav');
const fs=require('fs'), path=require('path');
const REPO = require('path').join(__dirname, '..');
const SHOTS = require('path').join(__dirname, 'shots');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};

// Three kept outfits: two top+bottom (one with a jumper over it, one bare)
// and one dress. Enough for Any and a pinned piece to each mean something.
const FAVS = [
  {combo_key:'tb|seed_22|seed_11|none|seed_1|none', base:'topbottom',
   top_id:'seed_22', bottom_id:'seed_11', dress_id:null,
   jumper_id:'seed_1', jacket_id:null, shoe_id:null,
   archived_at:null, created_at:'2026-01-01'},
  {combo_key:'tb|seed_23|seed_12|none|none|none', base:'topbottom',
   top_id:'seed_23', bottom_id:'seed_12', dress_id:null,
   jumper_id:null, jacket_id:null, shoe_id:null,
   archived_at:null, created_at:'2026-01-02'},
  {combo_key:'dress|seed_32|none|none|none', base:'dress',
   top_id:null, bottom_id:null, dress_id:'seed_32',
   jumper_id:null, jacket_id:null, shoe_id:null,
   archived_at:null, created_at:'2026-01-03'},
];
const TAGS={seed_22:['summer'], seed_11:['summer'], seed_32:['evening']};

async function open(b){
  const p=await b.newPage({viewport:{width:390,height:900},deviceScaleFactor:2});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  p.setDefaultTimeout(8000);
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.__SEED_ITEMS=${seed};\nwindow.__WITH_TAGS=true;\nwindow.__SEED_TAGS=${JSON.stringify(TAGS)};\nwindow.__SEED_OUTFITS=${JSON.stringify(FAVS)};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(700);
  await toFaves(p, 700);
  return p;
}

const cards = p => p.evaluate(()=>document.querySelectorAll('#saved-gallery .outfit-card').length);
// The categories on the Pieces page of the open Filters sheet, then back.
const chipLabels = async p => {
  await openFilterSection(p, 'pieces');
  const ls = await p.evaluate(()=>Array.from(document.querySelectorAll('#filter-sheet [data-filter-cat]')).map(e=>e.dataset.filterCat));
  await filterBack(p);
  return ls;
};
// What the category rows say is picked ('Any' when nothing).
const catValues = async p => {
  await openFilterSection(p, 'pieces');
  const v = await p.evaluate(()=>Object.fromEntries(Array.from(document.querySelectorAll('#filter-sheet [data-filter-cat]'))
    .map(e=>[e.dataset.filterCat, {value:e.querySelector('.capsule-pick-value').textContent.trim(), opacity:getComputedStyle(e).opacity}])));
  await filterBack(p);
  return v;
};
// Back out of whatever page the sheet is on, then leave it by its See.
async function closeSheet(p){
  while(await p.isVisible('#filter-sheet-back')){ await p.click('#filter-sheet-back'); await p.waitForTimeout(400); }
  await leaveSheet(p, {settle:600});
}
// The page no longer prints a count line; the cards are the count.

// The way back from a pinned selection: open the piece's page in the filter
// sheet, press its Clear (top right), and leave by the foot button.
async function setAny(p, key){
  await p.evaluate(k=>(filterSheetOpen()||openFilterSheet(),openFilterPage(k)), key);
  await p.waitForTimeout(350);
  await p.click('#filter-sheet-clear');
  await p.waitForTimeout(250);
  await closeSheet(p);
}

// Narrowing is pinning, so say which piece.
async function pin(p, key, id){
  await p.evaluate(([k, i]) => {
    activeSlotFilters()[k] = {type:'items', ids:[i]};
    renderFilterControls(); renderSavedOutfits();
  }, [key, id]);
  await p.waitForTimeout(500);
}

async function pinFirst(p, key){
  await p.evaluate(k=>(filterSheetOpen()||openFilterSheet(),openFilterPage(k)), key);
  await p.waitForTimeout(350);
  const id = await p.evaluate(()=>document.querySelector('#picker-gallery .tile:not(.picker-none)').getAttribute('onclick'));
  await p.click('#picker-gallery .tile:not(.picker-none)'); await p.waitForTimeout(250);
  await closeSheet(p);
  return id;
}

(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});

  // ---- 1. The controls are there, and they are the Outfits ones ----
  {
    const p=await open(b);
    check('three kept outfits to start with', (await cards(p))===3, String(await cards(p)));
    check('the filter sheet is closed on arrival', !(await p.evaluate(()=>filterSheetOpen())));
    await p.click('#filters-fab'); await p.waitForTimeout(450);
    check('the Filters pill raises it', await p.evaluate(()=>filterSheetOpen()));
    check('Faves offers a Pieces row, not tags alone',
      await p.isVisible('#filter-sheet [data-filter-row="pieces"]'));
    check('with every category an outfit is built from',
      (await chipLabels(p)).length > 0 &&
      await p.evaluate(ls => ls.every(t => OUTFIT_TABS.includes(t)), await chipLabels(p)),
      (await chipLabels(p)).join(', '));

    // And the Outfits page shows the same set, so "the same as Outfits" is a
    // fact rather than a coincidence of this fixture. Shoes are on neither:
    // they go on a kept outfit by hand, they are not something it is made of.
    await leaveSheet(p);                       // the sheet covers the nav
    await p.click('#nav-outfits-btn'); await p.waitForTimeout(900);
    await p.click('#filters-fab'); await p.waitForTimeout(450);
    const onOutfits = await chipLabels(p);
    await leaveSheet(p);
    await toFaves(p, 700);
    await p.click('#filters-fab'); await p.waitForTimeout(450);
    check('literally the same row as the Outfits page',
      JSON.stringify(onOutfits)===JSON.stringify(await chipLabels(p)), onOutfits.join(', '));
    check('and neither page offers Shoes', !onOutfits.includes('Shoes'));
    await p.close();
  }

  // ---- 2. Pinning a base slot narrows by shape, as on Outfits ----
  {
    const p=await open(b);
    await pin(p, 'Dresses', 'seed_32');
    check('pinning the dress keeps the dress fave', (await cards(p))===1, String(await cards(p)));
    check('and the other two are not drawn at all',
      await p.evaluate(()=>favoriteOutfits.length===3 &&
        document.querySelectorAll('#saved-gallery .outfit-card').length===1));

    await setAny(p, 'Dresses');
    await pin(p, 'Tops', 'seed_22');
    check('pinning a top keeps the fave wearing it', (await cards(p))===1, String(await cards(p)));
    check('which is a top-and-bottom one',
      await p.evaluate(()=>favoriteOutfits.filter(savedOutfitMatches)[0].base==='topbottom'));
    await p.close();
  }

  // ---- 3. A layer is the same question as any other slot ----
  {
    const p=await open(b);
    check('one of the three wears a jumper',
      await p.evaluate(()=>favoriteOutfits.filter(r=>r.jumper).length)===1);
    await pin(p, 'Jumpers', 'seed_1');
    check('pinning that jumper keeps only the fave wearing it',
      (await cards(p))===1, String(await cards(p)));
    const worn = await p.evaluate(()=>favoriteOutfits.filter(savedOutfitMatches).map(r=>r.jumper));
    check('and it really is the one wearing it',
      worn.length===1 && worn[0], JSON.stringify(worn));
    await p.close();
  }

  // ---- 4. Pinning a piece keeps only the outfits wearing it ----
  {
    const p=await open(b);
    await p.evaluate(()=>{
      outfitFilters['Tops'] = {type:'items', ids:['seed_22']};
      renderFilterControls(); renderSavedOutfits();
    });
    await p.waitForTimeout(500);
    check('pinning a top keeps only the fave wearing it', (await cards(p))===1, String(await cards(p)));
    // A number in a badge, not the words "1 selected".
    await p.click('#filters-fab'); await p.waitForTimeout(450);
    const vals = await catValues(p);
    check('the Tops row says what is pinned', vals.Tops.value !== 'Any' && Object.keys(vals).filter(k=>vals[k].value!=='Any').join()==='Tops', JSON.stringify(vals));
    await closeSheet(p);
    check('a piece no fave wears is empty rather than wrong', await (async()=>{
      await p.evaluate(()=>{
        outfitFilters['Tops'] = {type:'items', ids:['seed_29']};
        renderSavedOutfits();
      });
      await p.waitForTimeout(400);
      return (await cards(p))===0 &&
        (await p.textContent('#saved-empty-sub')).trim() === 'No outfits match. Try adjusting your filters.';
    })());
    await p.close();
  }

  // ---- 5. Nothing dims here either ----
  {
    const p=await open(b);
    await pin(p, 'Dresses', 'seed_32');
    await p.click('#filters-fab'); await p.waitForTimeout(450);
    const state = await catValues(p);
    check('with only the dress able to match, every category row still reads full strength',
      Object.values(state).every(c=>c.opacity === '1'), JSON.stringify(state));
    await closeSheet(p);
    check('and the filter itself still works', (await cards(p))===1, String(await cards(p)));
    await p.close();
  }

  // ---- 6. One set of filters, carried across the switch ----
  {
    const p=await open(b);
    await pin(p, 'Dresses', 'seed_32');
    check('the filter is set', await p.evaluate(()=>outfitFilters['Dresses'].type)==='items');

    await p.click('#nav-outfits-btn'); await p.waitForTimeout(900);
    await p.click('#filters-fab'); await p.waitForTimeout(450);   // chips are on the sheet
    check('it is still set on the other half of the switch',
      await p.evaluate(()=>outfitFilters['Dresses'].type==='items'));
    check('and the chip says so there too',
      (await p.evaluate(()=>document.querySelectorAll('#filter-sheet .filter-active .filter-chip').length))===1 &&
      (await catValues(p)).Dresses.value !== 'Any');
    check('and it is narrowing what is generated',
      await p.evaluate(()=>outfitDisplayed.length > 0 &&
        outfitDisplayed.every(c=>!c.dress || c.dress.id==='seed_32')));

    // Narrowing further from this side, and back again: still one set.
    await p.evaluate(()=>{ outfitFilters['Tops'] = {type:'items', ids:['seed_22']};
                           renderFilterControls(); });
    await p.waitForTimeout(400);
    await closeSheet(p);                       // the sheet covers the nav
    await toFaves(p, 700);
    check('both survive the round trip',
      await p.evaluate(()=>outfitFilters['Dresses'].type==='items' && outfitFilters['Tops'].type==='items'));
    check('and the kept ones are narrowed by both', (await cards(p))===0, String(await cards(p)));

    // Arriving on either half the sheet stays down, so the pill is what
    // stands in for it.
    check('the sheet does not open itself on arriving',
      !(await p.evaluate(()=>filterSheetOpen())));
    check('and the shut sheet still counts both on the pill',
      (await p.textContent('#filters-fab')).replace(/\s+/g,'') === 'Filters2',
      (await p.textContent('#filters-fab')).replace(/\s+/g,' ').trim());
    await p.close();
  }

  // ---- 7. Clear all clears both kinds on this page ----
  {
    const p=await open(b);
    await pin(p, 'Dresses', 'seed_32');
    await p.click('#filters-fab'); await p.waitForTimeout(450);
    const tag = await p.evaluate(()=>{ openFilterSection('tags'); return document.querySelector('#filter-section-list .capsule-pick').textContent.replace('✓','').trim(); });
    await filterBack(p);
    await tickFilter(p, 'tags', tag);
    check('a tag and a slot are both on', await p.evaluate(()=>activeFilterCount())>=2,
      String(await p.evaluate(()=>activeFilterCount())));
    await p.click('#filter-sheet-clear'); await p.waitForTimeout(600);
    check('Clear all takes the slots as well as the tag',
      await p.evaluate(()=>outfitTags.length===0 && Object.keys(outfitFilters).every(k=>outfitFilters[k].type==='any')));
    check('and every fave is back', (await cards(p))===3, String(await cards(p)));
    await p.close();
  }

  await b.close();
  const failed=results.filter(r=>!r).length;
  console.log(`\n${results.length-failed}/${results.length} checks passed`);
  process.exit(failed?1:0);
})();
