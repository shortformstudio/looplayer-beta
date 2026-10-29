import { chromium } from 'playwright';
import path from 'path';
import { fileURLToPath } from 'url';

const htmlPath = path.join(process.cwd(), 'looplayer_explainer.html');
const pdfPath = path.join(process.cwd(), 'Looplayer_Explainer.pdf');

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto('file://' + htmlPath, { waitUntil: 'load' });
await page.pdf({
  path: pdfPath,
  format: 'A4',
  landscape: true,
  printBackground: true,
  margin: { top: '15mm', right: '20mm', bottom: '15mm', left: '20mm' }
});
await browser.close();
console.log('Explainer PDF generated at', pdfPath);
