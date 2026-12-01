// Every empty state in the app. A first visit gets an emoji, a title saying
// what the page is for, one short sub line and a centred + that does it.
// Anything else — a filter that rules everything out — is a single line
// with no sub, and the + stays up in the header.
const { chromium } = require('playwright');
const { toFaves } = require('./nav');
const fs=require('fs'), path=require('path');
const REPO = require('path').join(__dirname, '..');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};

async function boot(b, items){
  const p=await b.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  p.setDefaultTimeout(8000);
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.__SEED_ITEMS=${items};window.__WITH_TAGS=true;window.__WITH_CAPSULES=true;\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(800);
  return p;
}

const said = (p, sel) => p.evaluate(s => {
  const el = document.querySelector(s);
  return el ? el.textContent.trim() : null;
}, sel);

(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});

  // ---- 1. A wardrobe with nothing in it, page by page ----
  {
    const p=await boot(b, '[]');
    check('the wardrobe asks for pieces',
      (await said(p, '#empty h3')) === 'See all your clothes', await said(p, '#empty h3'));
    check('and offers the button that adds one',
      await p.evaluate(()=>{
        const btn = document.querySelector('#empty .empty-action');
        return Boolean(btn) && btn.getBoundingClientRect().height >= 44;
      }));
    check('which opens the three ways to add a piece', await (async()=>{
      await p.click('#empty .empty-action'); await p.waitForTimeout(700);
      const up = await p.evaluate(()=>
        document.getElementById('modal-backdrop').classList.contains('open') &&
        [...document.querySelectorAll('#modal .inspo-opt')].length === 3);
      await p.evaluate(()=>closeModal()); await p.waitForTimeout(400);
      return up;
    })());

    await p.click('#nav-outfits-btn'); await p.waitForTimeout(1200);
    await p.evaluate(()=>closeFilterSheet()); await p.waitForTimeout(500);
    check('Outfits says there is nothing to build from',
      (await said(p, '#outfit-empty-title')) === 'Find outfits',
      await said(p, '#outfit-empty-title'));
    check('and offers the same button',
      await p.evaluate(()=>document.getElementById('outfit-empty-action')
        .style.display !== 'none'));

    await toFaves(p, 900);
    await p.evaluate(()=>closeFilterSheet()); await p.waitForTimeout(500);
    check('Faves says what the page is for, and how to fill it',
      (await said(p, '#saved-empty-title')) === 'Save your favourites'
      && (await said(p, '#saved-empty-sub')) === 'Tap a heart to save it here',
      await said(p, '#saved-empty-title'));
    check('and the header + steps aside for the one in the middle',
      await p.evaluate(()=>document.getElementById('build-outfit-btn').style.display === 'none'));
    // It used to have no button, because a fave was something you found
    // rather than something you made. The builder is the other way in.
    check('and offers to build one, which is now something you can do here',
      await p.evaluate(()=>{
        const btn = document.querySelector('#saved-empty .empty-action');
        return Boolean(btn) && btn.getBoundingClientRect().height >= 44;
      }));
    check('and the button really opens the builder', await (async()=>{
      await p.click('#saved-empty .empty-action'); await p.waitForTimeout(700);
      const up = await p.evaluate(()=>Boolean(document.getElementById('builder-tabs')));
      await p.evaluate(()=>discardOutfitBuilder()); await p.waitForTimeout(400);
      return up;
    })());

    await p.evaluate(()=>openCapsuleEditor()); await p.waitForTimeout(500);
    check('the capsule editor has no All tab and says there is nothing to add',
      (await said(p, '#capsule-tabs')) === '' && (await said(p, '#capsule-editor-gallery')) === 'No pieces to add yet',
      await said(p, '#capsule-editor-gallery'));
    await p.evaluate(()=>discardCapsuleEditor()); await p.waitForTimeout(500);

    await p.click('#nav-capsules-btn'); await p.waitForTimeout(900);
    check('Capsules asks you to build one',
      (await said(p, '#capsule-empty h3')) === 'Make mini wardrobes',
      await said(p, '#capsule-empty h3'));
    check('and the button opens the editor', await (async()=>{
      await p.click('#capsule-empty .empty-action'); await p.waitForTimeout(700);
      const up = await p.evaluate(()=>Boolean(document.getElementById('capsule-tabs')));
      await p.evaluate(()=>{ capsuleDraft = null; closeModal(); }); await p.waitForTimeout(400);
      return up;
    })());

    await p.evaluate(()=>setMode('archive')); await p.waitForTimeout(700);
    check('the archive says No archives',
      (await said(p, '#archive-empty h3')) === 'No archives',
      await said(p, '#archive-empty h3'));

    // The rule, once, over all of them.
    check('and the only paragraphs are the sub line and the blank fave hint',
      await p.evaluate(()=>[...document.querySelectorAll('.empty p')].every(e=>
        e.classList.contains('empty-sub') || (e.classList.contains('empty-hint') && !e.textContent))),
      'a sub line is for a first visit; the fave-filter hint is blank here');
    await p.close();
  }

  // ---- 2. A full wardrobe filtered to nothing is a different sentence ----
  {
    const p=await boot(b, seed);
    await p.click('#nav-outfits-btn'); await p.waitForTimeout(1300);
    await p.evaluate(()=>{ outfitTags = ['nothing-carries-this']; resetOutfitResults(); });
    await p.waitForTimeout(900);
    check('a filter nothing gets past says so, not "add pieces"',
      (await said(p, '#outfit-empty-sub')) === 'No outfits match. Try adjusting your filters.',
      await said(p, '#outfit-empty-sub'));
    check('and offers no button, because adding a piece is not the answer',
      await p.evaluate(()=>document.getElementById('outfit-empty-action')
        .style.display === 'none'));

    // Faves says the same thing for the same reason.
    await p.evaluate(()=>{
      favoriteOutfits = [];
      outfitTags = [];
      resetOutfitResults();
    });
    await p.click('.outfit-gallery .outfit-fav-btn');
    await p.waitForFunction(()=>favoriteOutfits.length === 1);
    await toFaves(p, 1000);
    // A real piece that the kept outfit does not wear — a made-up tag would
    // be dropped as not existing, and the page would read as unfiltered.
    await p.evaluate(()=>{
      const worn = new Set(comboPieces(favoriteRecordToCombo(favoriteOutfits[0])).map(i=>i.id));
      const other = itemsInTab('Tops').find(i => !worn.has(i.id));
      outfitFilters['Tops'] = {type:'items', ids:[other.id]};
      renderSavedOutfits();
    });
    await p.waitForTimeout(500);
    check('a fave filter nothing matches reads the same',
      (await said(p, '#saved-empty-sub')) === 'No outfits match. Try adjusting your filters.',
      await said(p, '#saved-empty-sub'));
    check('and without it, it is back to the welcome', await (async()=>{
      await p.evaluate(()=>{ outfitFilters = emptySlotFilters();
                             favoriteOutfits = []; renderSavedOutfits(); });
      await p.waitForTimeout(400);
      return (await said(p, '#saved-empty-title')) === 'Save your favourites';
    })());
    await p.close();
  }

  // ---- 3. Inside the sheets ----
  {
    const p=await boot(b, seed);
    // Filters that rule everything out: the sheet's foot says so in one
    // line, and is still the way out — a way out that disappears is worse
    // than an odd label.
    await p.click('#nav-outfits-btn'); await p.waitForTimeout(1300);
    await p.click('#filters-fab'); await p.waitForTimeout(500);
    await p.evaluate(()=>{ outfitTags = ['__nothing_has_this_tag__'];
                           renderFilterControls(); resetOutfitResults(); });
    await p.waitForTimeout(500);
    check('a filter that matches nothing says so in the sheet\'s foot',
      (await said(p, '#filter-sheet-see')) === 'No outfits match', await said(p, '#filter-sheet-see'));
    check('and the foot still puts the sheet away', await (async()=>{
      await p.click('#filter-sheet-see'); await p.waitForTimeout(500);
      return p.evaluate(()=>!filterSheetOpen());
    })());
    await p.evaluate(()=>{ outfitTags = []; renderFilterControls(); resetOutfitResults(); });
    await p.waitForTimeout(300);

    // A capsule with nothing in it.
    await p.evaluate(async()=>{ await saveCapsule({ id:null, name:'Winter', itemIds:[] }); });
    await p.click('#nav-capsules-btn'); await p.waitForTimeout(900);
    check('an empty capsule card says how to fill it',
      (await said(p, '.capsule-empty-note')) === 'Tap to add pieces',
      await said(p, '.capsule-empty-note'));
    await p.close();
  }

  // ---- 4. The accessories picker's empty shelf ----
  {
    // Only clothes, so every accessory shelf is bare.
    const clothesOnly = JSON.stringify(JSON.parse(seed)
      .filter(r => ['Tops','Tees','Jeans','Pants','Dresses','Jumpers','Jackets'].includes(r.category)));
    const p=await boot(b, clothesOnly);
    await p.click('#nav-outfits-btn');
    await p.waitForSelector('.outfit-gallery .outfit-fav-btn');
    await p.waitForTimeout(900);
    await p.evaluate(()=>closeFilterSheet()); await p.waitForTimeout(500);
    await p.click('.outfit-gallery .outfit-fav-btn');
    await p.waitForFunction(()=>favoriteOutfits.length === 1);
    await toFaves(p, 900);
    await p.evaluate(()=>closeFilterSheet()); await p.waitForTimeout(400);
    await p.evaluate(()=>openOutfitPage(favoriteOutfits[0].key, document.querySelector('#saved-view .outfit-card'))); await p.waitForTimeout(500);
    await p.click('#outfit-page-extras'); await p.waitForTimeout(700);
    check('a picker with no accessories to offer says so',
      (await said(p, '.modal .empty h3')) === 'No accessories',
      await said(p, '.modal .empty h3'));
    check('and says nothing else', await p.evaluate(()=>
      document.querySelectorAll('.modal .empty p').length === 0));
    await p.close();
  }

  // ---- 5. Nothing in the source adds paragraphs beyond the pattern ----
  {
    const src = fs.readFileSync(REPO + '/index.html', 'utf8');
    const blocks = [...src.matchAll(/class="empty"[^>]*>([\s\S]*?)<\/div>/g)].map(m => m[1]);
    // The sub line is the pattern; the fave-filter hint is empty unless a fave filter is on.
    const withNotes = blocks.filter(b => /<p(?![^>]*empty-(?:hint|sub))[\s>]/.test(b));
    check('no empty state in the markup carries a stray paragraph',
      withNotes.length === 0, `${withNotes.length} of ${blocks.length}`);
    check('and there were empty states to check', blocks.length >= 4, String(blocks.length));
  }

  await b.close();
  const failed=results.filter(r=>!r).length;
  console.log(`\n${results.length-failed}/${results.length} checks passed`);
  process.exit(failed?1:0);
})();
