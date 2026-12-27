// The wardrobe's row of tabs: only what has something in it, and Accessories
// gives way to the kinds inside it (Bags, Belts...).
const { chromium } = require('playwright');
const fs=require('fs'), path=require('path');
const REPO = path.join(__dirname, '..');
const fake=fs.readFileSync(path.join(__dirname,'fake-supabase.js'),'utf8');
const rows=JSON.parse(fs.readFileSync(REPO + '/supabase/seed-items.json','utf8')).filter(r=>!['Accessories','Bags','Belts','Jewellery','Scarves','Sunglasses'].includes(r.category));
const results=[]; const check=(n,p,d)=>{results.push(p);console.log(`${p?'PASS':'FAIL'}  ${n}${d?'  — '+d:''}`);};
async function open(b, extra){
  const seed = JSON.stringify(rows.concat(extra));
  const p=await b.newPage({viewport:{width:390,height:844}});
  p.on('pageerror',e=>console.log('  PAGEERROR:',e.message));
  await p.route('**/vendor/supabase-js-*.js', r=>r.fulfill({contentType:'application/javascript',body:`window.__SEED_ITEMS=${seed};\n${fake}`}));
  await p.route('**/config.js', r=>r.fulfill({contentType:'application/javascript',body:`window.WARDROBE_CONFIG={supabaseUrl:'https://fake.supabase.co',supabaseAnonKey:'anon',authEmail:'x@y.z'};`}));
  await p.goto('http://localhost:8933/index.html'); await p.waitForTimeout(400);
  await p.fill('#gate-password','correct-horse'); await p.click('#gate-submit');
  await p.waitForSelector('#app-root',{state:'visible'}); await p.waitForTimeout(900);
  return p;
}
const tabs = p => p.evaluate(()=>Array.from(document.querySelectorAll('#tabs .tab:not(.view-tab)')).map(e=>e.textContent.trim()));
const mk = (name, category) => ({name, brand:'', size:'', category, price:'', source:'', notes:'', photo:'x.webp'});
(async()=>{
  const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium'});
  let p=await open(b, []);
  let t=await tabs(p);
  check('with no accessories there is no accessories tab of any kind', !t.some(x=>['Accessories','Bags','Belts','Jewellery'].includes(x)), t.join(', '));
  check('and no empty shelf has a tab', !t.includes('Swimwear') && !t.includes('Jumpsuits'), t.join(', '));
  await p.close();
  p=await open(b, [mk('Tan tote','Bags'), mk('Black belt','Belts'), mk('Gold ring','Rings')]);
  t=await tabs(p);
  check('what is inside Accessories is offered instead', t.includes('Bags') && t.includes('Belts') && t.includes('Rings'), t.join(', '));
  check('Accessories itself is not a tab', !t.includes('Accessories'));
  check('and a kind with nothing in it is not', !t.includes('Scarves'));
  await p.click('#tabs .tab:text-is("Bags")'); await p.waitForTimeout(300);
  const shown = await p.evaluate(()=>visibleFilteredItems('').map(i=>i.name));
  check('Bags shows only bags', shown.length===1 && shown[0]==='Tan tote', shown.join(', '));
  await b.close();
  console.log(`\n${results.filter(Boolean).length}/${results.length} checks passed`); process.exit(results.every(Boolean)?0:1);
})();
