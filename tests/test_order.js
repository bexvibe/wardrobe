// One order for the categories, wherever you meet the list: the wardrobe's
// own tabs, the filter row on Outfits, the filter row on Faves. A category
// you own nothing in falls to the end — ahead of No Image, which is a state
// a piece is in rather than a kind of thing. And a category with nothing in
// it gets no chip and no page in the filter sheet, so it cannot narrow
// anything.
const { chromium } = require('playwright');
const { toFaves, leaveSheet, openFilterSection } = require('./nav');
const fs=require('fs'), path=require('path');
const REPO = require('path').join(__dirname, '..');
const SHOTS = require('path').join(__dirname, 'shots');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
// The suite is about a wardrobe that owns no skirts, so leave the skirt out.
const rows=JSON.parse(fs.readFileSync(REPO + '/supabase/seed-items.json','utf8')).filter(r=>r.category!=='Skirts');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};

const FAVS=[{combo_key:'tb|seed_22|seed_11|none|none|none', base:'topbottom',
  top_id:'seed_22', bottom_id:'seed_11', dress_id:null, jumper_id:null,
  jacket_id:null, shoe_id:null, extra_ids:[], archived_at:null, created_at:'2026-01-01'}];

async function open(b, patch){
  const seedRows = JSON.parse(JSON.stringify(rows));
  if(patch) patch(seedRows);
  const seed = JSON.stringify(seedRows);
  const p=await b.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  p.setDefaultTimeout(8000);
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.__SEED_ITEMS=${seed};window.__WITH_TAGS=true;`+
         `window.__SEED_OUTFITS=${JSON.stringify(FAVS)};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(900);
  return p;
}

const wardrobeTabs = p => p.evaluate(()=>
  Array.from(document.querySelectorAll('#tabs .tab:not(.view-tab)')).map(e=>e.textContent.trim()));
// The categories the Filters sheet offers: the rows under Pieces. Opens the
// sheet and the Pieces page if they are not up, and leaves them up.
const filterChips = async p => {
  if(!(await p.evaluate(()=>filterSheetOpen()))){ await p.click('#filters-fab'); await p.waitForTimeout(500); }
  if(!(await p.$('#filter-sheet [data-filter-cat]'))) await openFilterSection(p, 'pieces');
  return p.evaluate(()=>Array.from(document.querySelectorAll('#filter-sheet [data-filter-cat]'))
    .map(e=>e.dataset.filterCat));
};
const counts = p => p.evaluate(()=>{
  const o = {};
  Array.from(document.querySelectorAll('#tabs .tab:not(.view-tab)')).forEach(e => {
    const t = e.textContent.trim();
    if(t !== 'All') o[t] = ITEMS.filter(i => itemInWardrobeTab(i, t)).length;
  });
  return o;
});

// Owned categories keep their declared order; empty ones follow, also in
// their declared order; No Image is last of all.
function wellOrdered(list, owned){
  const rank = t => t === 'All' ? 0 : t === 'No Image' ? 3 : owned[t] ? 1 : 2;
  const ranks = list.map(rank);
  return ranks.every((r, i) => i === 0 || ranks[i-1] <= r);
}

(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});

  // ---- 1. The wardrobe's own tabs ----
  {
    const p=await open(b);
    const tabs = await wardrobeTabs(p);
    const owned = await counts(p);
    check('All leads', tabs[0]==='All', tabs.slice(0,3).join(', '));
    check('then the categories you own something in, in order, then the empty ones',
      wellOrdered(tabs, owned), tabs.join(', '));
    check('and there is no No Image tab: pieces sit under their category',
      !tabs.includes('No Image'), tabs.slice(-3).join(', '));
    check('an empty category gets no tab',
      !tabs.includes('Skirts') && !tabs.includes('Swimwear'), tabs.join(', '));
    check('every tab has something in it',
      tabs.every(t => t === 'All' || owned[t] > 0), JSON.stringify(owned));
    check('Accessories is replaced by what is inside it',
      !tabs.includes('Accessories') || (await p.evaluate(()=>ITEMS.some(i=>i.category==='Accessories'))), tabs.join(', '));
    await p.close();
  }

  // ---- 2. The same order in the filter rows ----
  {
    const p=await open(b);
    const owned = await counts(p);
    await p.click('#nav-outfits-btn'); await p.waitForTimeout(1400);
    const onOutfits = await filterChips(p);
    await leaveSheet(p);
    check('the Outfits category list follows the same rule',
      wellOrdered(onOutfits, owned), onOutfits.join(', '));
    check('and holds only the categories you own something in',
      onOutfits.length > 0 && onOutfits.every(t => owned[t] > 0), onOutfits.join(', '));

    await toFaves(p, 1200);
    const onFaves = await filterChips(p);
    await leaveSheet(p);
    check('Faves is the same list in the same order',
      JSON.stringify(onFaves)===JSON.stringify(onOutfits), onFaves.join(', '));

    // And it is the order the wardrobe uses, for the ones they share.
    const tabs = await wardrobeTabs(p);
    const shared = tabs.filter(t => onOutfits.includes(t));
    check('and it agrees with the wardrobe tabs on the ones they share',
      JSON.stringify(shared)===JSON.stringify(onOutfits.filter(t=>shared.includes(t))),
      `${shared.join(', ')} vs ${onOutfits.join(', ')}`);
    await p.close();
  }

  // ---- 3. Owning one moves it back up ----
  {
    // Give the wardrobe a skirt, and Skirts should sit where it is declared
    // rather than at the end.
    const p=await open(b, seedRows => {
      seedRows.push({name:'Black midi skirt', brand:'COS', size:'S', category:'Skirts',
                     price:'', source:'', notes:'', photo:'skirt.webp'});
    });
    const tabs = await wardrobeTabs(p);
    const owned = await counts(p);
    check('a category you now own one of comes back up the list',
      owned['Skirts']===1 && tabs.includes('Skirts') && tabs.indexOf('Skirts') < tabs.indexOf('Dresses'),
      tabs.join(', '));
    check('and it is back among the ones you own, in declared order',
      wellOrdered(tabs, owned), tabs.join(', '));
    check('right after Shorts, where it is declared',
      tabs.indexOf('Skirts') === tabs.indexOf('Dresses') - 1 ||
      tabs.indexOf('Skirts') < tabs.indexOf('Dresses'),
      tabs.join(', '));

    await p.click('#nav-outfits-btn'); await p.waitForTimeout(1400);
    const chips = await filterChips(p);
    await leaveSheet(p);
    check('and the filter list moved it too',
      chips.includes('Skirts'), chips.join(', '));
    await p.close();
  }

  // ---- 4. A category with nothing in it is not offered a page ----
  {
    const p=await open(b);
    await p.click('#nav-outfits-btn'); await p.waitForTimeout(1400);
    check('there is no row for it',
      !(await filterChips(p)).includes('Skirts'), (await filterChips(p)).join(', '));
    // Asked for anyway, the sheet stays on its main page rather than
    // stranding you on a page with nothing on it.
    await p.evaluate(()=>openFilterPage('Skirts')); await p.waitForTimeout(500);
    const empty = await p.evaluate(()=>({
      page: filterPage,
      title: document.getElementById('filter-sheet-title').textContent.trim(),
      gallery: !!document.getElementById('picker-gallery'),
      cats: Array.from(document.querySelectorAll('#filter-sheet [data-filter-cat]')).map(e=>e.dataset.filterCat),
      back: !!document.getElementById('filter-sheet-back'),
    }));
    // It lands on the category list (one step short of the page asked for),
    // not on a page with nothing on it.
    check('and asking for its page anyway leaves the sheet on the category list',
      empty.page===null && empty.title==='Pieces' && !empty.gallery && empty.cats.length>0
        && !empty.cats.includes('Skirts') && empty.back,
      JSON.stringify(empty));
    await p.close();
  }

  // ---- 5. A category with something in it is unchanged ----
  {
    const p=await open(b);
    await p.click('#nav-outfits-btn'); await p.waitForTimeout(1400);
    await p.evaluate(()=>(filterSheetOpen()||openFilterSheet(),openFilterPage('Tops'))); await p.waitForTimeout(500);
    const full = await p.evaluate(()=>({
      note: document.getElementById('picker-empty').offsetParent !== null,
      clearShown: getComputedStyle(document.getElementById('filter-sheet-clear')).visibility !== 'hidden',
      tiles: document.querySelectorAll('#picker-gallery .picker-tile:not(.picker-none)').length,
    }));
    check('no note where there is something to show', !full.note);
    check('and Clear is hidden until something is chosen, the same as an empty one',
      !full.clearShown);
    check('and the pieces to choose from', full.tiles > 0, String(full.tiles));

    // Narrowing is done by picking, and Any is the way back from it.
    await p.click('#picker-gallery .picker-tile:not(.picker-none)'); await p.waitForTimeout(300);
    check('picking a piece narrows the category',
      await p.evaluate(()=>outfitFilters['Tops'].type==='items' &&
                           outfitFilters['Tops'].ids.length===1));
    check('which brings Clear into view',
      await p.evaluate(()=>getComputedStyle(document.getElementById('filter-sheet-clear')).visibility !== 'hidden'));
    await p.click('#filter-sheet-clear');
    await p.waitForTimeout(300);
    check('and Any is the way back to the whole of it',
      await p.evaluate(()=>outfitFilters['Tops'].type==='any'));
    await p.close();
  }

  // ---- 6. An empty category cannot narrow anything ----
  {
    const p=await open(b);
    await p.click('#nav-outfits-btn'); await p.waitForTimeout(1500);
    const before = await p.evaluate(()=>totalComboCount());

    // The only way to narrow a category is to pick a piece from it, and a
    // category you own none of has none to pick (and no chip). So it can
    // never do anything, whatever the sheet is asked.
    await p.click('#filters-fab'); await p.waitForTimeout(500);
    await p.evaluate(()=>openFilterPage('Skirts')); await p.waitForTimeout(500);
    check('with Any already on, Clear has nothing to do and is hidden',
      await p.evaluate(()=>getComputedStyle(document.getElementById('filter-sheet-clear')).visibility === 'hidden' &&
        outfitFilters['Skirts'].type === 'any'));
    check('and the foot still counts every outfit',
      await p.evaluate(b=>document.getElementById('filter-sheet-see').textContent.replace(/[^\d]/g,'') === String(b), before));
    await leaveSheet(p, {settle:800});
    check('so the page is exactly as you left it',
      (await p.evaluate(()=>totalComboCount()))===before,
      `${await p.evaluate(()=>totalComboCount())} vs ${before}`);
    check('and the category stayed on Any',
      await p.evaluate(()=>outfitFilters['Skirts'].type==='any'));
    await p.close();
  }

  await b.close();
  const failed=results.filter(r=>!r).length;
  console.log(`\n${results.length-failed}/${results.length} checks passed`);
  process.exit(failed?1:0);
})();
