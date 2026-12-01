// Adding a piece from a product link, and cutting a photo's background out.
// The server routes and the cutout library are stood in for: what is checked
// here is what the form does with what they give back.
const { chromium } = require('playwright');
const fs=require('fs'), path=require('path');
const REPO = path.join(__dirname, '..');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const seed=fs.readFileSync(REPO + '/supabase/seed-items.json','utf8');
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

async function open(b, { preview, imageStatus = 200 } = {}){
  const p=await b.newPage({viewport:{width:390,height:900}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  p.setDefaultTimeout(8000);
  p.calls = { preview: [], image: [], cutout: 0 };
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
  // The cutout library: hands back a PNG so the form's handling can be seen
  // without downloading a model.
  await p.route('https://cdn.jsdelivr.net/npm/@imgly/**', r=>r.fulfill({ contentType:'application/javascript',
    body:`export async function removeBackground(blob){ window.__cutouts=(window.__cutouts||0)+1;
      const bin=atob('${PNG.toString('base64')}'); const a=new Uint8Array(bin.length);
      for(let i=0;i<a.length;i++)a[i]=bin.charCodeAt(i); return new Blob([a],{type:'image/png'}); }
      export default removeBackground;` }));
  // The clothing model: finds no garment, so the form takes the trimming path.
  await p.route('https://cdn.jsdelivr.net/npm/@huggingface/**', r=>r.fulfill({ contentType:'application/javascript',
    body:`export async function pipeline(){ window.__clothes=(window.__clothes||0)+1; return async () => []; }` }));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(800);
  return p;
}
const newForm = async p => { await p.evaluate(()=>openItemForm(null)); await p.waitForTimeout(600); };
const staged = p => p.evaluate(()=>stagedPhoto ? { type: stagedPhoto.file.type, size: stagedPhoto.file.size } : null);

(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
  const preview = { imageUrl: 'https://pics.test/og.png',
    images: ['https://pics.test/a.png', 'https://pics.test/b.png', 'https://pics.test/c.png'], source: 'shop.test' };

  // ---- From a link ----
  let p = await open(b, { preview });
  await newForm(p);
  check('a new piece offers a photo from a link',
    await p.evaluate(()=>Boolean(document.getElementById('form-link-btn'))));
  check('and no cutout until there is a photo',
    await p.evaluate(()=>!document.getElementById('form-cutout-btn')));
  await p.click('#form-link-btn'); await p.waitForTimeout(200);
  check('the link box opens', await p.isVisible('#form-link-input'));
  await p.fill('#form-link-input', 'shop.test/p/1');
  await p.click('#form-link-panel .form-link-row .form-photo-tool'); await p.waitForTimeout(700);
  check('it asks the server about the page, signed in',
    p.calls.preview.length === 1 && /url=https%3A%2F%2Fshop\.test%2Fp%2F1/.test(p.calls.preview[0].url) && p.calls.preview[0].auth === 'Bearer fake-token',
    JSON.stringify(p.calls.preview));
  check('every picture it found is offered to choose from',
    await p.evaluate(()=>document.querySelectorAll('.form-link-pic').length) === 3);
  await p.click('.form-link-pic:nth-child(2)'); await p.waitForTimeout(800);
  check('the chosen picture comes through the server, not straight from the shop',
    p.calls.image.length === 1 && /pics\.test%2Fb\.png/.test(p.calls.image[0].url) && p.calls.image[0].auth === 'Bearer fake-token',
    JSON.stringify(p.calls.image));
  const got = await staged(p);
  check('and waits as the new piece\'s photo', got && got.type === 'image/png', JSON.stringify(got));
  check('the link box closes and the thumbnail shows it',
    await p.evaluate(()=>!document.querySelector('.form-link-panel') && Boolean(document.querySelector('.form-photo-thumb img'))));
  check('and now a cutout is offered', await p.evaluate(()=>Boolean(document.getElementById('form-cutout-btn'))));

  // ---- Cutting out ----
  await p.click('#form-cutout-btn'); await p.waitForTimeout(1200);
  check('the cutout library was used once', await p.evaluate(()=>window.__cutouts) === 1);
  check('and then the clothing model, to leave just the garment', await p.evaluate(()=>window.__clothes) === 1);
  const cut = await staged(p);
  check('the cutout replaces the staged photo', cut && cut.type === 'image/png');
  check('the buttons are usable again', await p.evaluate(()=>!document.getElementById('form-cutout-btn').disabled));

  // Saving the piece carries the cutout to storage like any photo.
  await p.fill('#form-name', 'Product tee');
  await p.evaluate(()=>{ document.getElementById('form-category').value = 'Tops'; });
  await p.click('#form-save-btn'); await p.waitForTimeout(1500);
  const saved = await p.evaluate(()=>{
    const it = window.__WARDROBE_STATE.items.find(i => i.name === 'Product tee');
    return it ? { path: it.photo_path } : null;
  });
  check('the piece is saved with an uploaded photo', saved && /^items\/.+\.(webp|png)$/.test(saved.path || ''), JSON.stringify(saved));
  await p.close();

  // ---- A page with nothing, and a server that is not set up ----
  p = await open(b, { preview: { imageUrl: null, images: [], source: 'shop.test' } });
  await newForm(p);
  await p.click('#form-link-btn');
  await p.fill('#form-link-input', 'https://shop.test/none');
  await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  check('a page with no picture says so', /No picture found/.test(await p.textContent('#form-link-panel')));
  check('and no photo was set', await staged(p) === null);
  await p.close();

  p = await open(b, {});
  await newForm(p);
  await p.click('#form-link-btn');
  await p.fill('#form-link-input', 'https://shop.test/x');
  await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  check('a server that is not set up is explained, not a crash',
    /not available/.test(await p.textContent('#form-link-panel')));
  await p.fill('#form-link-input', 'not a link');
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  check('something that is not a link is called one', /Could not open/.test(await p.textContent('#form-link-panel')));
  await p.close();

  // A picture the server cannot fetch leaves the form as it was.
  p = await open(b, { preview, imageStatus: 400 });
  await newForm(p);
  await p.click('#form-link-btn');
  await p.fill('#form-link-input', 'https://shop.test/p/2');
  await p.keyboard.press('Enter'); await p.waitForTimeout(600);
  await p.click('.form-link-pic:nth-child(1)'); await p.waitForTimeout(700);
  check('a picture that cannot be fetched changes nothing', await staged(p) === null);
  check('and the choices stay so another can be tried',
    await p.evaluate(()=>document.querySelectorAll('.form-link-pic').length) === 3);
  await p.close();

  // ---- Reopening starts clean ----
  p = await open(b, { preview });
  await newForm(p);
  await p.click('#form-link-btn'); await p.fill('#form-link-input', 'https://shop.test/q');
  await p.evaluate(()=>{ discardItemForm(); });
  await p.waitForTimeout(400);
  await newForm(p);
  check('a reopened form has no link box left over', await p.evaluate(()=>!document.querySelector('.form-link-panel')));
  await p.close();

  await b.close();
  const failed=results.filter(x=>!x).length;
  console.log(`\n${results.length-failed}/${results.length} checks passed`);
  process.exit(failed?1:0);
})();
