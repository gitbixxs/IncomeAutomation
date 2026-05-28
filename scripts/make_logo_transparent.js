const Jimp = require('jimp');

async function makeTransparent() {
  const inputPath = 'C:\\Users\\Administrator\\.gemini\\antigravity\\brain\\e2367067-c7c6-4374-88f4-a94430764ca2\\ki_toolcheck_logo_v2_1778090175152.png';
  const outputPath = 'C:\\Users\\Administrator\\.gemini\\antigravity\\brain\\e2367067-c7c6-4374-88f4-a94430764ca2\\ki_toolcheck_logo_transparent.png';

  console.log('Loading image...');
  const image = await Jimp.read(inputPath);
  
  // Tolerance for "white"
  const tolerance = 15; 
  
  console.log('Processing pixels...');
  image.scan(0, 0, image.bitmap.width, image.bitmap.height, function(x, y, idx) {
    const r = this.bitmap.data[idx + 0];
    const g = this.bitmap.data[idx + 1];
    const b = this.bitmap.data[idx + 2];
    
    // If pixel is close to white (255, 255, 255), make it transparent
    if (r > 255 - tolerance && g > 255 - tolerance && b > 255 - tolerance) {
      this.bitmap.data[idx + 3] = 0; // Alpha = 0
    }
  });
  
  console.log('Saving image...');
  await image.writeAsync(outputPath);
  console.log('Done! Saved to', outputPath);
}

makeTransparent().catch(console.error);
