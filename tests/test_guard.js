// Three things: the filter chips no longer dim, the page title is smaller,
// and backing out of half-written work stops to ask.
const { chromium } = require('playwright');
const fs=require('fs'), path=require('path');
const REPO = require('path').join(__dirname, '..');
const SHOTS = require('path').join(__dirname, 'shots');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};

const CAPS=[{id:'c1', name:'Weekend', archived_at:null, created_at:'2026-01-01',
             itemIds:['seed_0','seed_1']}];

async function open(b){
  const p=await b.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  p.setDefaultTimeout(8000);
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.__SEED_ITEMS=${seed};\nwindow.__WITH_TAGS=true;\nwindow.__WITH_CAPSULES=true;\nwindow.__SEED_CAPSULES=${JSON.stringify(CAPS)};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(700);
  return p;
}

const confirmOpen = p => p.evaluate(()=>
  document.getElementById('confirm-backdrop').classList.contains('open'));
const confirmText = p => p.evaluate(()=>({
  title: document.getElementById('confirm-title').textContent.trim(),
  body:  document.getElementById('confirm-body').textContent.trim(),
}));

(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});

  // ---- 1. Nothing greys out any more ----
  {
    const p=await open(b);
    await p.click('#nav-outfits-btn'); await p.waitForTimeout(900);
    check('no dimming rule is left in the stylesheet',
      !(await p.evaluate(()=>document.documentElement.innerHTML.includes('filter-chip.moot'))));
    check('and no code decides a slot is moot',
      await p.evaluate(()=>typeof slotIsMoot === 'undefined'));

    // Pin the shape to dresses — the state that used to dim Top and Bottom.
    // Pinning a dress does it: a chosen dress rules tops and bottoms out.
    await p.evaluate(()=>{
      outfitFilters['Dresses'] = {type:'items', ids: itemsInTab('Dresses').slice(0,2).map(i=>i.id)};
      renderFilterControls(); resetOutfitResults(); });
    await p.waitForTimeout(500);
    await p.click('#filters-fab'); await p.waitForTimeout(600);
    await p.click('#filter-sheet [data-filter-row="pieces"]'); await p.waitForTimeout(500);
    const chips = await p.evaluate(()=>
      Array.from(document.querySelectorAll('#filter-sheet [data-filter-cat]')).map(e=>({
        label: e.dataset.filterCat,
        moot: e.classList.contains('moot'),
        opacity: getComputedStyle(e).opacity,
      })));
    check('with the shape pinned to dresses, no category is dimmed',
      chips.length >= 3 && chips.every(c=>!c.moot && c.opacity === '1'), JSON.stringify(chips));
    await p.evaluate(()=>closeFilterSheet()); await p.waitForTimeout(500);
    check('the filter still does its job',
      await p.evaluate(()=>outfitDisplayed.every(c=>c.base==='dress')));
    await p.close();
  }

  // ---- 2. The title is smaller than it was, but still the heading ----
  {
    const p=await open(b);
    const size = n => p.evaluate(()=>parseFloat(getComputedStyle(
      document.querySelector('#app-root h1:not([hidden])')).fontSize));
    const px = await p.evaluate(()=>{
      const h = Array.from(document.querySelectorAll('#app-root h1'))
        .find(e=>e.offsetParent !== null);
      return {size: parseFloat(getComputedStyle(h).fontSize), text: h.textContent.trim()};
    });
    check('the wardrobe title is about 28px', Math.abs(px.size - 28) < 1.5,
      `${px.size}px on "${px.text}"`);
    check('still under the 35px it started at', px.size < 35, `${px.size}px`);
    // The thing 19px got wrong: the tab pills read as the heading instead.
    check('and still outweighs the tabs under it',
      await p.evaluate(()=>{
        const h = Array.from(document.querySelectorAll('#app-root h1')).find(e=>e.offsetParent);
        const tab = document.querySelector('#tabs .tab');
        return parseFloat(getComputedStyle(h).fontSize) >
               parseFloat(getComputedStyle(tab).fontSize) * 1.6;
      }));
    check('and it still does not wrap',
      await p.evaluate(()=>{
        const h = Array.from(document.querySelectorAll('#app-root h1')).find(e=>e.offsetParent);
        return h.getBoundingClientRect().height < parseFloat(getComputedStyle(h).fontSize) * 1.5;
      }));
    await p.close();
  }

  // ---- 3. An untouched form leaves without a word ----
  {
    const p=await open(b);
    await p.evaluate(() => openItemForm()); await p.waitForTimeout(500);
    await p.click('#form-backdrop .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
    check('a new piece form you typed nothing into just closes',
      !(await confirmOpen(p)) &&
      !(await p.evaluate(()=>document.getElementById('form-backdrop').classList.contains('open'))));

    // And an edit put back the way you found it is also untouched.
    await p.click('#gallery .tile'); await p.waitForTimeout(400);
    await p.click('#item-page-edit'); await p.waitForTimeout(500);
    const was = await p.inputValue('#form-name');
    await p.fill('#form-name', was + 'x'); await p.waitForTimeout(150);
    await p.fill('#form-name', was); await p.waitForTimeout(150);
    await p.click('#form-backdrop .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
    check('an edit you undid yourself leaves quietly too', !(await confirmOpen(p)));
    await p.close();
  }

  // ---- 4. A half-written piece asks ----
  {
    const p=await open(b);
    await p.evaluate(() => openItemForm()); await p.waitForTimeout(500);
    await p.fill('#form-name', 'Toteme'); await p.waitForTimeout(150);
    await p.click('#form-backdrop .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
    check('one field filled in is enough to be asked', await confirmOpen(p));
    const t = await confirmText(p);
    check('it asks "Go back?"', t.title === 'Go back?', t.title);
    check('and names what would be lost', t.body === "Your new piece won't be saved.", t.body);
    check('the form is still open behind it',
      await p.evaluate(()=>document.getElementById('form-backdrop').classList.contains('open')));
    check('the dialog is above the sheet it is asking about',
      await p.evaluate(()=>Number(getComputedStyle(document.getElementById('confirm-backdrop')).zIndex) >
                           Number(getComputedStyle(document.getElementById('form-backdrop')).zIndex)));
    check('both ways out are thumb-sized', await p.evaluate(()=>
      ['confirm-stay','confirm-go'].every(id =>
        document.getElementById(id).getBoundingClientRect().height >= 44)));
    // "Go back" could have meant back into the form or back out of it. Each
    // button names what it does instead of naming a direction.
    check('and each names what it does, not which way it goes',
      await p.evaluate(()=>
        document.getElementById('confirm-stay').textContent.trim()==='Keep editing' &&
        document.getElementById('confirm-go').textContent.trim()==='Discard'),
      await p.evaluate(()=>document.getElementById('confirm-go').textContent.trim()));

    await p.click('#confirm-stay'); await p.waitForTimeout(400);
    check('Keep editing puts you back in the form',
      !(await confirmOpen(p)) &&
      (await p.inputValue('#form-name')) === 'Toteme');

    await p.click('#form-backdrop .sheet-footer .btn.secondary'); await p.waitForTimeout(300);
    await p.click('#confirm-go'); await p.waitForTimeout(400);
    check('Discard closes the form and the question with it',
      !(await confirmOpen(p)) &&
      !(await p.evaluate(()=>document.getElementById('form-backdrop').classList.contains('open'))));
    check('and nothing was written',
      await p.evaluate(()=>!ITEMS.some(i=>i.name === 'Toteme')));
    await p.close();
  }

  // ---- 5. Editing an existing piece says so ----
  {
    const p=await open(b);
    await p.click('#gallery .tile'); await p.waitForTimeout(400);
    await p.click('#item-page-edit'); await p.waitForTimeout(500);
    await p.fill('#form-brand', 'Toteme'); await p.waitForTimeout(150);
    await p.click('#form-backdrop .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
    check('an edit in progress is named as changes, not a new piece',
      (await confirmText(p)).body === "Your changes to this piece won't be saved.",
      (await confirmText(p)).body);
    await p.click('#confirm-go'); await p.waitForTimeout(400);
    // Backing out of the form returns to the piece you were editing rather
    // than to the bare grid, so that sheet is put away before carrying on.
    check('and you land back on the piece, not the grid behind it',
      await p.evaluate(()=>document.getElementById('modal-backdrop').classList.contains('open')));
    await p.evaluate(()=>closeModal()); await p.waitForTimeout(400);

    // Saving must not ask — the work has gone somewhere.
    await p.click('#gallery .tile'); await p.waitForTimeout(400);
    await p.click('#item-page-edit'); await p.waitForTimeout(500);
    await p.fill('#form-brand', 'Toteme'); await p.waitForTimeout(150);
    await p.click('#form-save-btn'); await p.waitForTimeout(900);
    check('saving never asks', !(await confirmOpen(p)));
    check('and the form is gone',
      !(await p.evaluate(()=>document.getElementById('form-backdrop').classList.contains('open'))));
    check('leaving you on the piece you were editing',
      await p.evaluate(()=>document.getElementById('modal-backdrop').classList.contains('open')));
    await p.close();
  }

  // ---- 6. The capsule editor keeps the same bargain ----
  {
    const p=await open(b);
    await p.click('#nav-capsules-btn'); await p.waitForTimeout(800);
    await p.click('#new-capsule-btn'); await p.waitForTimeout(500);
    await p.click('#modal .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
    check('an empty new capsule closes without asking', !(await confirmOpen(p)));

    await p.click('#new-capsule-btn'); await p.waitForTimeout(500);
    await p.fill('#capsule-name-input', 'Spring'); await p.waitForTimeout(200);
    await p.click('#modal .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
    check('a named one asks', await confirmOpen(p));
    check('and calls it a new capsule',
      (await confirmText(p)).body === "Your new capsule won't be saved.",
      (await confirmText(p)).body);
    await p.click('#confirm-stay'); await p.waitForTimeout(300);

    // Picking a piece counts as work even with no name typed.
    await p.fill('#capsule-name-input', ''); await p.waitForTimeout(200);
    await p.click('#capsule-editor-gallery .tile'); await p.waitForTimeout(300);
    await p.click('#modal .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
    check('choosing a piece counts as work too', await confirmOpen(p));
    await p.click('#confirm-go'); await p.waitForTimeout(500);
    check('and going back leaves no capsule behind',
      await p.evaluate(()=>capsules.length === 1));
    await p.close();
  }

  // ---- 7. Editing an existing capsule ----
  {
    const p=await open(b);
    await p.click('#nav-capsules-btn'); await p.waitForTimeout(800);
    await p.evaluate(()=>openCapsuleEditor('c1')); await p.waitForTimeout(600);
    await p.click('#modal .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
    check('opening a capsule and closing it again does not ask',
      !(await confirmOpen(p)));

    await p.evaluate(()=>openCapsuleEditor('c1')); await p.waitForTimeout(600);
    await p.fill('#capsule-name-input', 'Weekend away'); await p.waitForTimeout(200);
    await p.click('#modal .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
    check('a renamed one asks, and says changes',
      (await confirmOpen(p)) &&
      (await confirmText(p)).body === "Your changes to this capsule won't be saved.",
      (await confirmText(p)).body);
    await p.click('#confirm-go'); await p.waitForTimeout(500);
    check('the name on the list is unchanged',
      await p.evaluate(()=>capsules[0].name === 'Weekend'),
      await p.evaluate(()=>capsules[0].name));
    await p.close();
  }

  // ---- 8. The way out of a sheet sits beside the way on ----
  {
    // This reverses an older rule. The word Cancel used to be banned from
    // the sheets: the one way out was a Back arrow in the top-left corner,
    // and a second control at the bottom was a duplicate. Measuring the app
    // with a thumb turned that on its head — every commit was already at
    // the bottom and every exit at the top-left, which put the control you
    // always need in the hardest corner of the phone to reach. So the exit
    // came down to join the commit, and once it is a button on a bar rather
    // than an arrow in a corner, it needs a word: Cancel.
    const p=await open(b);
    await p.evaluate(()=>openModal('seed_0')); await p.waitForTimeout(500);
    await p.click('#item-page-edit'); await p.waitForTimeout(500); await p.click('#form-capsules-row button'); await p.waitForTimeout(600);
    const bar = await p.evaluate(()=>{
      const f = document.querySelector('#modal .sheet-footer');
      const btns = Array.from(f.querySelectorAll('.btn'));
      const l = btns[0].getBoundingClientRect();
      return {
        labels: btns.map(x=>x.textContent.trim()),
        quiet: btns[0].classList.contains('secondary'),
        chevron: Boolean(btns[0].querySelector('svg.back-glyph')),
        lowest: Math.round(l.top),
        fold: window.innerHeight,
        backArrow: Boolean(document.querySelector('#modal .sheet-back')),
      };
    });
    // The picker applies as you tick, to the form, which is what saves: so
    // its bar is Back and nothing else.
    check('a capsule page leaves by one button, Back, with a chevron',
      bar.labels.length === 1 && bar.labels[0] === 'Back' && bar.chevron, bar.labels.join(' / '));
    check('drawn quiet, as a way out is', bar.quiet);
    check('and down where a thumb is', bar.lowest > bar.fold * 0.6, `${bar.lowest} of ${bar.fold}`);
    check('and nothing left in the top corner to reach for instead', !bar.backArrow);
    await p.evaluate(()=>closeCapsulePicker()); await p.waitForTimeout(400);

    // A sheet with nothing to commit has nothing to cancel. The filter sheet
    // changes the page behind it as you tap, so its foot is one button that
    // says what you now have and puts the sheet away; a page inside it adds
    // a quiet Back on the left to go back a step. Neither says Done, and
    // neither leaves an arrow in the top corner.
    await p.evaluate(()=>closeModal()); await p.waitForTimeout(500);   // the piece sheet under the picker
    await p.click('#nav-outfits-btn'); await p.waitForTimeout(1200);
    await p.click('#filters-fab'); await p.waitForTimeout(500);
    const foot = () => p.evaluate(()=>({
      labels: Array.from(document.querySelectorAll('#filter-sheet-foot .btn')).map(x=>x.textContent.trim()),
      quietFirst: document.querySelector('#filter-sheet-foot .btn').classList.contains('secondary'),
      arrow: Boolean(document.querySelector('#filter-sheet .sheet-back')),
      headFirst: document.querySelector('.filter-sheet-head').firstElementChild.className,
    }));
    let f = await foot();
    check('the filter sheet\'s foot is one button, See N outfits, and not Done',
      f.labels.length === 1 && /^See [\d,]+ outfits?$/.test(f.labels[0]), f.labels.join(' / '));
    check('with nothing in the top corner to reach for instead', !f.arrow && f.headFirst === 'filter-sheet-heading',
      JSON.stringify(f));
    await p.evaluate(()=>openFilterSection('pieces')); await p.waitForTimeout(500);
    f = await foot();
    check('the category list adds Back, quiet and on the left, beside See',
      f.labels.length === 2 && f.labels[0] === 'Back' && f.quietFirst && /^See /.test(f.labels[1]),
      f.labels.join(' / '));
    await p.evaluate(()=>openFilterPage('Tops')); await p.waitForTimeout(500);
    f = await foot();
    check('a category page has Back, quiet and on the left, beside a search pill instead of See',
      f.labels.length === 1 && f.labels[0] === 'Back' && f.quietFirst &&
      await p.evaluate(()=>{ const s=document.getElementById('filter-sheet-search'), b=document.getElementById('filter-sheet-back');
        return Boolean(s) && b.getBoundingClientRect().right <= s.getBoundingClientRect().left + 1; }),
      f.labels.join(' / '));
    check('and still no arrow at the top', !f.arrow && f.headFirst === 'filter-sheet-heading', JSON.stringify(f));
    await p.evaluate(()=>closeFilterSheet()); await p.waitForTimeout(400);
    await p.close();
  }

  // ---- 9. Said once, everywhere ----
  {
    // The rule stated against the source rather than one sheet at a time:
    // no sheet in the app carries a back arrow any more. The only one left
    // is on the wardrobe's own head, for leaving select mode, which is a
    // page and not a sheet.
    const p=await open(b);
    const src = fs.readFileSync(REPO + '/index.html', 'utf8');
    const arrows = [...src.matchAll(/class="sheet-back"[^>]*/g)].map(m => m[0]);
    check('no back arrow at the top of any page', arrows.length === 0,
      `${arrows.length}: ${arrows.join(' | ').slice(0, 120)}`);
    check('select mode leaves by Done on its bar, like the sheets do',
      /id="edit-back-btn"/.test(src) && /class="btn secondary bulk-back"/.test(src));

    // And the editors leave the way the other sheets do.
    await p.evaluate(() => openItemForm()); await p.waitForTimeout(500);
    const bar = await p.evaluate(()=>
      Array.from(document.querySelectorAll('#form-backdrop .sheet-footer .btn'))
        .map(x=>x.textContent.trim()));
    check('the piece form leaves by Cancel on its bar',
      bar.length === 2 && bar[0] === 'Cancel' && bar[1] === 'Save piece',
      bar.join(' / '));
    check('with nothing at the top of it',
      await p.evaluate(()=>!document.querySelector('#form-backdrop .sheet-back')));
    await p.close();
  }

  // ---- 10. A sheet cannot inherit a gesture it never asked for ----
  {
    // Drag-down belongs to sheets with nothing to lose (a draft only until it is edited). A sheet holding a
    // draft says so as it draws — but one drawn without a trail behind it
    // says nothing at all, and used to be handed whatever the last sheet
    // meant by closing. A half-typed rename flicked away is the kind of
    // thing nobody reports; they just stop trusting the gesture.
    const p=await open(b);
    // A piece opened from the wardrobe is a page; as a sheet over an outfit it
    // is the thing the gesture is for.
    await p.evaluate(()=>setMode('outfits'));
    await p.waitForFunction(()=>outfitDisplayed.length > 0);
    await p.evaluate(()=>{
      const c = outfitDisplayed[0];
      openOutfitPage(comboKey(c));
      openPieceSheet(comboPieces(c)[0].id);
    });
    await p.waitForTimeout(700);
    check('a piece sheet answers the gesture, having nothing to lose',
      await p.evaluate(()=>sheetIsUp()));
    await p.evaluate(()=>closeModal()); await p.waitForTimeout(400);
    check('and putting it away takes the gesture with it',
      await p.evaluate(()=>!sheetIsUp()));

    await p.evaluate(()=>closeModal()); await p.waitForTimeout(400);
    await p.evaluate(()=>openItemForm(null)); await p.waitForTimeout(600);
    // A new piece is a card, like the back of a piece's: it has no
    // pull-down, and Cancel is how you leave it, asking first if need be.
    check('a new piece form is a card, and has no pull-down',
      await p.evaluate(()=>document.getElementById('form-backdrop').classList.contains('item-card-back') &&
        !formSheetIsUp()));
    await p.evaluate(()=>{ itemFormBaseline = null; closeModal(); }); await p.waitForTimeout(400);

    await p.evaluate(()=>openTagEditor('winter')); await p.waitForTimeout(400);
    check('the tag editor is a popup, not a sheet',
      await p.evaluate(()=>document.getElementById('name-edit-backdrop').classList.contains('open') && !sheetIsUp()));
    await p.evaluate(()=>{ document.getElementById('name-edit-input').value = 'winter2'; });
    await p.click('#name-edit-backdrop .btn.secondary'); await p.waitForTimeout(300);
    check('and Cancel just closes it, changing nothing',
      await p.evaluate(()=>!document.getElementById('name-edit-backdrop').classList.contains('open') && !nameEditor));
    await p.close();
  }

  await b.close();
  const failed=results.filter(r=>!r).length;
  console.log(`\n${results.length-failed}/${results.length} checks passed`);
  process.exit(failed?1:0);
})();
