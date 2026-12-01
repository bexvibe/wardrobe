// Adding a piece three ways: a photo, a product link, or many photos at once.
// The server routes and both models are stood in for: what is checked here is
// what the app does with what they give back.
const { chromium } = require('playwright');
const fs=require('fs'), path=require('path');
const REPO = path.join(__dirname, '..');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const photo = (n) => ({ name: `shot${n}.png`, mimeType: 'image/png', buffer: PNG });

// The clothing model answers by call: what each photo "is".
async function open(b, { preview, imageStatus = 200, labels = ['Pants'] } = {}){
  const p=await b.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  p.setDefaultTimeout(8000);
  p.calls = { preview: [], image: [] };
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.__SEED_ITEMS=${seed};window.__WITH_TAGS=true;\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',
    body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.route('**/api/link-preview*', r=>{
    p.calls.preview.push({ url: r.request().url(), auth: r.request().headers()['authorization'] });
    if(!preview) return r.fulfill({ status: 503, body: '{}' });
    r.fulfill({ contentType:'application/json', body: JSON.stringify(preview) });
  });
  await p.route('**/api/link-image*', r=>{
    p.calls.image.push({ url: r.request().url(), auth: r.request().headers()['authorization'] });
    if(imageStatus !== 200) return r.fulfill({ status: imageStatus, body: '{}' });
    r.fulfill({ contentType:'image/png', body: PNG });
  });
  await p.route('https://pics.test/**', r=>r.fulfill({ contentType:'image/png', body: PNG }));
  // Background removal: hands back an opaque square, so something is left to keep.
  await p.route('https://cdn.jsdelivr.net/npm/@imgly/**', r=>r.fulfill({ contentType:'application/javascript',
    body:`export async function removeBackground(){ window.__cutouts=(window.__cutouts||0)+1;
      const c=new OffscreenCanvas(40,40); const x=c.getContext('2d'); x.fillStyle='#c33'; x.fillRect(0,0,40,40);
      return await c.convertToBlob({type:'image/png'}); }
      export default removeBackground;` }));
  // The clothing model: says the whole picture is whatever the test asked for.
  await p.route('https://cdn.jsdelivr.net/npm/@huggingface/**', r=>r.fulfill({ contentType:'application/javascript',
    body:`const labels=${JSON.stringify(labels)};
      export async function pipeline(){ window.__clothes=(window.__clothes||0)+1;
        return async () => { const i=window.__calls=(window.__calls||0)+1; const label=labels[(i-1)%labels.length];
          if(!label) return [];
          return [{ label, mask:{ data:new Uint8Array(16).fill(255), width:4, height:4, channels:1 } }]; }; }` }));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(800);
  return p;
}
const sheet = p => p.evaluate(()=>sheetTrail.map(e=>e.sheet).join(' > '));
const chooseCat = async (p, group, kid) => {
  await p.click(`#modal .capsule-pick:has-text("${group}")`); await p.waitForTimeout(200);
  if(kid){ await p.click(`#modal .capsule-pick:has-text("${kid}")`); await p.waitForTimeout(150); }
};

(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});

  // ---- The three ways ----
  let p = await open(b, { preview: { images: ['https://pics.test/a.png','https://pics.test/b.png','https://pics.test/c.png'] }, labels: ['Pants'] });
  await p.click('#add-item-btn'); await p.waitForTimeout(500);
  const opts = await p.evaluate(()=>[...document.querySelectorAll('#modal .inspo-opt')].map(e=>e.textContent.trim()));
  check('New piece offers three ways, by title alone',
    JSON.stringify(opts)===JSON.stringify(['Take a photo','Select from camera roll','Paste a link']), JSON.stringify(opts));
  check('as the same small sheet as Add inspo',
    await p.evaluate(()=>document.getElementById('modal-backdrop').classList.contains('compact')) && (await sheet(p)) === 'newpiece');

  // ---- 1 · A photo ----
  await p.setInputFiles('#newpiece-photo-input', photo(1)); await p.waitForTimeout(1500);
  check('a photo opens the New piece form with it in place',
    await p.evaluate(()=>document.getElementById('form-backdrop').classList.contains('open') && Boolean(stagedPhoto) && editingItemId === null));
  check('the cutout and then the clothing model both ran, by themselves',
    await p.evaluate(()=>window.__cutouts===1 && window.__clothes===1));
  check('the staged photo is the cutout', await p.evaluate(()=>stagedPhoto.file.name==='cutout.png'));
  check('the category is filled in from what the photo showed',
    await p.evaluate(()=>document.getElementById('form-category').value)==='Pants');
  check('and says it is a suggestion',
    await p.evaluate(()=>!document.getElementById('form-category-why').hidden));
  check('Save is back on once it is done', await p.evaluate(()=>!document.getElementById('form-save-btn').disabled));
  check('there is no Photo from a link or Cut out garment button on a new piece',
    await p.evaluate(()=>!document.getElementById('form-link-btn') && !document.getElementById('form-cutout-btn')));
  await p.fill('#form-name','Wide pants'); await p.click('#form-save-btn'); await p.waitForTimeout(1500);
  const saved = await p.evaluate(()=>{ const it = window.__WARDROBE_STATE.items.find(i=>i.name==='Wide pants'); return it && { cat: it.category, path: it.photo_path }; });
  check('saved with the suggested category and an uploaded photo',
    saved && saved.cat==='Pants' && /^items\/.+\.(webp|png)$/.test(saved.path||''), JSON.stringify(saved));
  await p.close();

  // A choice already made is not overwritten; changing it removes the note.
  p = await open(b, { labels: ['Hat'] });
  await p.evaluate(()=>openNewPiece()); await p.waitForTimeout(300);
  await p.setInputFiles('#newpiece-photo-input', photo(1)); await p.waitForTimeout(1200);
  check('a photo of a hat suggests Hats', await p.evaluate(()=>document.getElementById('form-category').value)==='Hats');
  await p.evaluate(()=>setFormCategory('Shoes')); 
  check('choosing another category drops the note', await p.evaluate(()=>document.getElementById('form-category-why').hidden));
  await p.close();

  // A photo it cannot read as clothing: nothing guessed, the photo still cut out.
  p = await open(b, { labels: [null] });
  await p.evaluate(()=>openNewPiece()); await p.waitForTimeout(300);
  await p.setInputFiles('#newpiece-photo-input', photo(1)); await p.waitForTimeout(1200);
  check('with no garment found the category is left for you',
    await p.evaluate(()=>document.getElementById('form-category').value)==='' && await p.evaluate(()=>document.getElementById('form-category-why').hidden));
  await p.close();

  // ---- 2 · A link ----
  p = await open(b, { preview: { images: ['https://pics.test/a.png','https://pics.test/b.png','https://pics.test/c.png'] }, labels: ['Dress'] });
  await p.evaluate(()=>openNewPiece()); await p.waitForTimeout(300);
  await p.click('#newpiece-link'); await p.waitForTimeout(500);
  check('the link page has a field, Back and a disabled Add piece',
    await p.isVisible('#link-page-input') && await p.evaluate(()=>document.getElementById('link-page-add').disabled && document.getElementById('link-page-add').textContent==='Add piece'));
  check('and no Find button', await p.evaluate(()=>![...document.querySelectorAll('#modal button')].some(b=>/find/i.test(b.textContent))));
  await p.fill('#link-page-input','shop.test/p/1'); await p.waitForTimeout(1500);
  check('pictures are looked for by themselves, signed in',
    p.calls.preview.length===1 && /shop\.test%2Fp%2F1/.test(p.calls.preview[0].url) && p.calls.preview[0].auth==='Bearer fake-token', JSON.stringify(p.calls.preview));
  check('and offered as tiles', await p.evaluate(()=>document.querySelectorAll('.link-tile').length)===3);
  check('Add piece waits for a choice', await p.evaluate(()=>document.getElementById('link-page-add').disabled));
  await p.click('.link-tile:nth-child(2)');
  check('a chosen picture is marked and Add piece comes on',
    await p.evaluate(()=>document.querySelector('.link-tile.picked')!==null && !document.getElementById('link-page-add').disabled));
  await p.click('#link-page-add'); await p.waitForTimeout(1800);
  check('the picture comes through the server, signed in',
    p.calls.image.length===1 && /pics\.test%2Fb\.png/.test(p.calls.image[0].url) && p.calls.image[0].auth==='Bearer fake-token', JSON.stringify(p.calls.image));
  check('and lands in the New piece form, cut out, with its category',
    await p.evaluate(()=>document.getElementById('form-backdrop').classList.contains('open') && stagedPhoto && stagedPhoto.file.name==='cutout.png' && document.getElementById('form-category').value==='Dresses'));
  await p.close();

  p = await open(b, { preview: { images: [] } });
  await p.evaluate(()=>openLinkPage()); await p.fill('#link-page-input','https://shop.test/none'); await p.waitForTimeout(1500);
  check('a page with no picture says so', /No picture found/.test(await p.textContent('#link-page-results')));
  await p.close();
  p = await open(b, {});
  await p.evaluate(()=>openLinkPage()); await p.fill('#link-page-input','https://shop.test/x'); await p.waitForTimeout(1500);
  check('a server that is not set up is explained', /not available/.test(await p.textContent('#link-page-results')));
  await p.fill('#link-page-input','nonsense');
  check('something that is not a link shows nothing', (await p.textContent('#link-page-results')).trim()==='');
  await p.close();
  p = await open(b, { preview: { images: ['https://pics.test/a.png'] }, imageStatus: 400 });
  await p.evaluate(()=>openLinkPage()); await p.fill('#link-page-input','https://shop.test/y'); await p.waitForTimeout(1500);
  await p.click('.link-tile'); await p.click('#link-page-add'); await p.waitForTimeout(800);
  check('a picture that cannot be fetched keeps you on the page to try another',
    await p.evaluate(()=>!document.getElementById('form-backdrop').classList.contains('open') && !document.getElementById('link-page-add').disabled));
  await p.close();

  // ---- 3 · Many at once ----
  p = await open(b, { labels: ['Pants', null, 'Upper-clothes'] });
  await p.evaluate(()=>openNewPiece()); await p.waitForTimeout(300);
  await p.setInputFiles('#newpiece-bulk-input', [photo(1), photo(2), photo(3)]); await p.waitForTimeout(3500);
  check('several photos open the sort page', (await sheet(p)) === 'newpiece > bulksort');
  const rows = await p.evaluate(()=>[...document.querySelectorAll('#bulk-list .name-row')].map(r=>r.querySelector('.name-row-title').textContent.trim()));
  check('one row per photo, the unclear one first and asking',
    rows.length===3 && rows[0]==='Choose category' && rows.slice(1).sort().join()==='Pants,Tops', JSON.stringify(rows));
  check('the count says how many need a category', /1 need a category/.test(await p.textContent('#bulk-need')));
  check('suggested rows say so', await p.evaluate(()=>[...document.querySelectorAll('#bulk-list .name-row-sub')].length)===2);
  check('Add is off until every row has one', await p.evaluate(()=>document.getElementById('bulk-add').disabled));
  await p.click('#bulk-list .name-row'); await p.waitForTimeout(500);
  check('a row opens the same category page as the form',
    (await sheet(p)) === 'newpiece > bulksort > formcategory' && /Select category/.test(await p.textContent('#modal .modal-name')));
  await chooseCat(p, 'Jumpers'); await chooseCat(p, 'Jumpers', 'Cardigans');
  await p.click('#modal .sheet-footer .btn.secondary'); await p.waitForTimeout(300);
  await p.click('#modal .sheet-footer .btn.secondary'); await p.waitForTimeout(500);
  check('backing out of the category page returns to the sort page, with the choice kept',
    (await sheet(p)) === 'newpiece > bulksort' && (await p.textContent('#bulk-list')).includes('Cardigans'));
  check('and now Add reads Add 3 pieces and is on',
    await p.evaluate(()=>!document.getElementById('bulk-add').disabled && document.getElementById('bulk-add').textContent==='Add 3 pieces'));
  const before = await p.evaluate(()=>window.__WARDROBE_STATE.items.length);
  await p.click('#bulk-add'); await p.waitForTimeout(3500);
  const after = await p.evaluate(()=>({ n: window.__WARDROBE_STATE.items.length, last: window.__WARDROBE_STATE.items.slice(-3).map(i=>({c:i.category,p:!!i.photo_path})) }));
  check('three pieces are added, each with its category and an uploaded photo',
    after.n===before+3 && after.last.every(i=>i.p) && after.last.map(i=>i.c).sort().join()==='Cardigans,Pants,Tops', JSON.stringify(after));
  check('and the sheets are put away', await p.evaluate(()=>!document.getElementById('modal-backdrop').classList.contains('open') && sheetTrail.length===0));
  await p.close();

  // Backing out of a batch asks first.
  p = await open(b, { labels: ['Pants'] });
  await p.evaluate(()=>openNewPiece()); await p.waitForTimeout(300);
  await p.setInputFiles('#newpiece-bulk-input', [photo(1), photo(2)]); await p.waitForTimeout(2500);
  await p.click('#modal .sheet-footer .btn.secondary'); await p.waitForTimeout(400);
  check('Back on the sort page asks before throwing the batch away',
    await p.evaluate(()=>document.getElementById('confirm-backdrop').classList.contains('open')));
  await p.close();

  // One photo chosen in the camera roll picker is simply a photo.
  p = await open(b, { labels: ['Pants'] });
  await p.evaluate(()=>openNewPiece()); await p.waitForTimeout(300);
  await p.setInputFiles('#newpiece-bulk-input', [photo(1)]); await p.waitForTimeout(1200);
  check('a single photo from the camera roll picker goes to the form', await p.evaluate(()=>document.getElementById('form-backdrop').classList.contains('open')));
  await p.close();

  await b.close();
  const failed=results.filter(x=>!x).length;
  console.log(`\n${results.length-failed}/${results.length} checks passed`);
  process.exit(failed?1:0);
})();
