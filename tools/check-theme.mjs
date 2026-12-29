import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch();
try{
 for(const reducedMotion of ['reduce','no-preference']){
 const page=await browser.newPage({colorScheme:'dark',reducedMotion});
 await page.goto(process.env.SITE_URL||'http://127.0.0.1:18769/RayCal/');
 const btn=page.locator('#scheme');
 assert.equal(await btn.getAttribute('aria-label'),'Switch to light mode');
 await page.emulateMedia({colorScheme:'light'});
 await page.waitForFunction(()=>document.querySelector('#scheme').getAttribute('aria-label')==='Switch to dark mode');
 await btn.click();
 await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
 await page.reload();assert.equal(await btn.getAttribute('aria-label'),'Switch to light mode');
 await btn.focus();await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
 assert.equal(await page.locator('#scheme select').count(),0);
 console.log('System follows until manual choice, toggle persists, keyboard works:',reducedMotion);
 await page.close();
 }
}finally{await browser.close()}
