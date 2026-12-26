// Arranging an outfit by hand. On the outfit page, Edit opens the picture to
// drag, resize, turn and reorder the pieces; Back, Accessories and Save sit
// on the bar. A layout is kept against the combination, and the cards draw
// from it.
const { chromium } = require('playwright');
const { toFaves } = require('./nav');
const fs=require('fs'), path=require('path');
const REPO = path.join(__dirname, '..');
const SHOTS = path.join(__dirname, 'shots');
const shot = name => { fs.mkdirSync(SHOTS, {recursive:true}); return path.join(SHOTS, name); };
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const KEY='tb|seed_22|seed_11|none|none|none';
const SAVED=[{combo_key:KEY, base:'topbottom', top_id:'seed_22', bottom_id:'seed_11', dress_id:null,
  jumper_id:null, jacket_id:null, shoe_id:null, extra_ids:[], archived_at:null, created_at:new Date().toISOString()}];
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};
const layoutRow=p=>p.evaluate(k=>window.__WARDROBE_STATE.outfit_layouts.find(r=>r.combo_key===k)||null, KEY);

async function open(p){
  const up = await p.evaluate(()=>{ const t = sheetTrail[sheetTrail.length-1]; return Boolean(t) && t.sheet==='outfit'; });
  if(!up){ await p.evaluate(()=>openOutfitPage(favoriteOutfits[0].key, document.querySelector('#saved-view .outfit-card'))); await p.waitForTimeout(450); }
}
const centre = (p, id) => p.evaluate(id => { const r=document.querySelector(`#lay-board .lpc[data-id="${id}"]`).getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2}; }, id);
const order = p => p.evaluate(()=>layOrder());

(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
  const p=await b.newPage({viewport:{width:390,height:900},deviceScaleFactor:2});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.__WITH_LAYOUTS=true;window.__SEED_ITEMS=${seed};window.__SEED_OUTFITS=${JSON.stringify(SAVED)};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(400);
  await toFaves(p, 600);

  // ---- the page, before ----
  await open(p);
  check('the bar has Back and Edit', await p.isVisible('#outfit-page-edit:has-text("Edit")') && await p.isVisible('#outfit-page-back'));
  check('the accessories button is not on the page itself any more', !(await p.isVisible('#outfit-page-extras')));
  check('the piece list is there', (await p.locator('#outfit-page .outfit-piece-row').count())===2);

  // ---- editing ----
  await p.click('#outfit-page-edit'); await p.waitForTimeout(350);
  check('Edit opens the picture to arrange', await p.isVisible('#lay-board'));
  const ids = await order(p);
  check('with a piece for each thing the outfit is made of', ids.length===2, ids.join());
  check('the bar becomes Back, accessories, Save',
    await p.evaluate(()=>[...document.querySelectorAll('#outfit-page .sheet-footer .btn')].map(e=>e.textContent.trim().replace(/\s+/g,' ')).join('|'))==='Back|+ Add accessories|Save');
  check('no list while arranging, and no heart in the way',
    (await p.locator('#outfit-page .outfit-piece-row').count())===0 && (await p.locator('#outfit-page .fave-heart').count())===0);
  check('no hint and no caption on the picture',
    await p.evaluate(()=>!document.querySelector('#lay-board .hint, #lay-board .rcap') && !/reorder|Layer \d/.test(document.getElementById('lay-board').textContent)));
  check('the sheet cannot be dragged away while arranging', await p.evaluate(()=>!sheetCanBeDragged()));
  await p.screenshot({path:shot('lay-1-edit.png')});
  const fit = await p.evaluate(()=>{ const r=document.getElementById('lay-board').getBoundingClientRect(); return {b:r.bottom, h:innerHeight, f:document.querySelector('#outfit-page .sheet-footer-inner').getBoundingClientRect().top}; });
  check('the whole picture is on screen, above the bar', fit.b <= fit.f, JSON.stringify(fit));
  const close = await p.evaluate(()=>{ lay.stripOpen=true; laySyncStrip(); const r=document.querySelector('.lay-close').getBoundingClientRect(); lay.stripOpen=false; laySyncStrip(); return {w:r.width,h:r.height}; });
  check('the close-layers button is a proper touch target', close.h >= 40 && close.w >= 40, JSON.stringify(close));

  // Editing starts from what was on show, not from a different arrangement.
  const startedFrom = await p.evaluate(()=>Object.fromEntries(Object.entries(lay.draft).map(([id,t])=>[id,{x:t.x,y:t.y}])));
  check('it opens with the shirt above the jeans, as the page drew them', startedFrom.seed_22.y < startedFrom.seed_11.y, JSON.stringify(startedFrom));
  check('both on the card', Object.values(startedFrom).every(t=>t.x>0&&t.x<100&&t.y>0&&t.y<100));
  check('Reset is not offered when there is nothing to reset', !(await p.isVisible('#lay-reset')));
  // clean Back leaves without asking
  await p.click('#outfit-page-back'); await p.waitForTimeout(300);
  check('Back with nothing changed just leaves', await p.isVisible('#outfit-page-edit') && !(await p.isVisible('#confirm-backdrop.open')));

  // ---- drag ----
  await p.click('#outfit-page-edit'); await p.waitForTimeout(350);
  const top = ids[ids.length-1];
  const c0 = await centre(p, top);
  await p.mouse.move(c0.x, c0.y); await p.mouse.down(); await p.mouse.move(c0.x+30, c0.y+8, {steps:5}); await p.mouse.up();
  const c1 = await centre(p, top);
  check('dragging a piece moves it', Math.abs(c1.x-c0.x-30) < 3 && Math.abs(c1.y-c0.y-8) < 3, JSON.stringify([c0,c1]));
  check('and it is the one selected', await p.evaluate(()=>lay.selId) === top);

  // pinch/scale anywhere (wheel stands in for the two fingers)
  const w0 = await p.evaluate(id=>lay.draft[id].s, top);
  const bb = await p.evaluate(()=>{const r=document.getElementById('lay-board').getBoundingClientRect();return {x:r.left+6,y:r.top+6};});
  await p.mouse.move(bb.x, bb.y); await p.mouse.wheel(0, -200); await p.waitForTimeout(80);
  check('scaling applies to the last piece touched', (await p.evaluate(id=>lay.draft[id].s, top)) > w0);

  // ---- reorder: hold, slide ----
  const o0 = await order(p), bottomId = o0[0];
  const cb = await centre(p, bottomId);
  await p.mouse.move(cb.x, cb.y); await p.mouse.down(); await p.waitForTimeout(520);
  check('holding a piece slides the layers out', await p.evaluate(()=>lay.stripHold===true && !document.getElementById('lay-strip').classList.contains('collapsed')));
  await p.mouse.move(cb.x, cb.y-90, {steps:6}); await p.waitForTimeout(60); await p.mouse.up();
  const o1 = await order(p);
  check('sliding up brings it forward', o1[o1.length-1]===bottomId, o0.join()+' -> '+o1.join());
  check('and nothing pops up to say so', await p.evaluate(()=>!document.querySelector('.rcap, .toast.show')));
  await p.waitForTimeout(700);
  check('the strip tucks away after', await p.evaluate(()=>document.getElementById('lay-strip').classList.contains('collapsed')));

  // ---- Back with changes asks ----
  await p.click('#outfit-page-back'); await p.waitForTimeout(250);
  check('Back with changes asks first', await p.isVisible('#confirm-backdrop.open'));
  check('"Save before closing?", with Save and close as the main button and Discard changes under it',
    (await p.textContent('#confirm-title'))==='Save before closing?' &&
    (await p.textContent('#confirm-stay'))==='Save and close' && (await p.textContent('#confirm-go'))==='Discard changes');
  await p.click('#confirm-backdrop', {position:{x:5,y:5}}); await p.waitForTimeout(200);
  check('tapping outside it carries on editing', await p.isVisible('#lay-board') && !(await p.isVisible('#confirm-backdrop.open')));

  // ---- accessories from here ----
  await p.click('#outfit-page-extras'); await p.waitForTimeout(450);
  check('the accessories button opens the same picker', await p.isVisible('#extras-gallery'));
  await p.click('#extras-gallery .picker-tile'); await p.click('#extras-save'); await p.waitForTimeout(600);
  check('Save returns to the picture, still arranging', await p.isVisible('#lay-board') && await p.isVisible('#lay-save'));
  check('with the new piece on it', (await order(p)).length===3);
  check('your changes are still there', Math.abs((await centre(p, top)).x - c0.x - 30) < 4);
  check('and the button now says Edit accessories',
    (await p.textContent('#outfit-page-extras')).trim()==='Edit accessories');
  await p.screenshot({path:shot('lay-2-accessory.png')});

  // ---- Save ----
  check('nothing is written until Save', (await layoutRow(p))===null);
  await p.click('#lay-save'); await p.waitForTimeout(500);
  const saved = await layoutRow(p);
  check('Save writes one row against the combination', saved && Object.keys(saved.layout).length===3);
  check('and goes back to the plain page', await p.isVisible('#outfit-page-edit') && !(await p.isVisible('#lay-board.editing')));
  check('the page draws the arrangement', await p.evaluate(()=>document.querySelectorAll('#outfit-page .lboard .lpc').length)===3);
  await p.screenshot({path:shot('lay-3-saved.png')});
  await p.evaluate(()=>goBackFromSheet()); await p.waitForTimeout(500);
  check('and so does the featured card on the Faves page',
    await p.evaluate(()=>document.querySelectorAll('#saved-view .hero-feature .hero-board .lboard .lpc').length)===3);
  check('and a grid card',
    await p.evaluate(k=>outfitThumbsHtml(comboForKey(k)).includes('class="lboard"') && (outfitThumbsHtml(comboForKey(k)).match(/class="lpc"/g)||[]).length===3, KEY));
  await p.screenshot({path:shot('lay-4-hero.png')});
  // The pile stays inside the picture, so a piece never lands above the heart,
  // and a stretched card keeps the picture in the middle.
  check('the picture is its own stacking context, under the heart',
    await p.evaluate(()=>{ const b=document.querySelector('#saved-view .hero-feature .lboard'); const cs=getComputedStyle(b);
      return cs.isolation==='isolate' && Number(getComputedStyle(document.querySelector('#saved-view .hero-feature .outfit-fav-btn')).zIndex) > Number(cs.zIndex); }));
  check('a card taller than its picture centres it',
    await p.evaluate(()=>{ const d=document.createElement('div'); d.className='outfit-card'; d.style.cssText='height:600px;width:170px;position:absolute;left:0;top:0;opacity:0';
      d.innerHTML='<div class="outfit-thumbs">'+outfitThumbsHtml(comboForKey(favoriteOutfits[0].key))+'</div>'; document.body.appendChild(d);
      const c=d.getBoundingClientRect(), b=d.querySelector('.lboard').getBoundingClientRect(); const up=b.top-c.top, down=c.bottom-b.bottom; d.remove();
      return Math.abs(up-down) < 4 && up > 50; }));

  // ---- a clipped edge, and a template ----
  await open(p); await p.click('#outfit-page-edit'); await p.waitForTimeout(300);
  check('anything outside the picture is cut off', await p.evaluate(()=>getComputedStyle(document.getElementById('lay-board')).overflow)==='hidden');
  check('there is no Start from section', (await p.locator('#outfit-page .lay-start, #outfit-page .lay-chip').count())===0);
  check('arranging takes the whole screen', await p.evaluate(()=>document.getElementById('outfit-page').classList.contains('expanded')));
  { const id = (await order(p))[0], c = await centre(p, id);
    await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.mouse.move(c.x-20, c.y+15, {steps:4}); await p.mouse.up(); }
  check('a drag is a change', await p.evaluate(()=>layDirty()));
  await p.click('#lay-save'); await p.waitForTimeout(400);
  const again = await layoutRow(p);
  check('and saving replaces the row rather than adding one',
    await p.evaluate(k=>window.__WARDROBE_STATE.outfit_layouts.filter(r=>r.combo_key===k).length, KEY)===1 && JSON.stringify(again.layout)!==JSON.stringify(saved.layout));

  // ---- Reset ----
  await open(p); await p.click('#outfit-page-edit'); await p.waitForTimeout(300);
  check('Reset is offered once there is a layout to undo', await p.isVisible('#lay-reset'));
  await p.click('#lay-reset'); await p.waitForTimeout(250);
  check('it counts as a change', await p.evaluate(()=>layDirty()));
  await p.click('#lay-save'); await p.waitForTimeout(450);
  check('saving it takes the row away', (await layoutRow(p))===null);
  check('and the card is drawn automatically again',
    await p.evaluate(()=>document.querySelectorAll('#saved-view .hero-feature .lboard').length===0 && document.querySelectorAll('#saved-view .hero-feature .hero-spaces').length===1));
  await open(p); await p.click('#outfit-page-edit'); await p.waitForTimeout(300);
  check('with no layout there is nothing to reset', !(await p.isVisible('#lay-reset')));

  // ---- the two ways out of "Save before closing?" ----
  const nudge = async () => { const id=(await order(p))[0], c=await centre(p,id); await p.mouse.move(c.x,c.y); await p.mouse.down(); await p.mouse.move(c.x+25,c.y+10,{steps:4}); await p.mouse.up(); };
  await nudge(); await p.click('#outfit-page-back'); await p.waitForTimeout(250);
  await p.click('#confirm-go'); await p.waitForTimeout(350);
  check('Discard changes leaves and writes nothing', await p.isVisible('#outfit-page-edit') && (await layoutRow(p))===null);
  await p.click('#outfit-page-edit'); await p.waitForTimeout(300);
  await nudge(); await p.click('#outfit-page-back'); await p.waitForTimeout(250);
  await p.click('#confirm-stay'); await p.waitForTimeout(500);
  check('Save and close saves, then closes', await p.isVisible('#outfit-page-edit') && (await layoutRow(p))!==null);

  await b.close();
  const n=results.filter(Boolean).length;
  console.log(`\n${n}/${results.length} checks passed`);
  process.exit(n===results.length?0:1);
})();
