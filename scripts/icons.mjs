import sharp from 'sharp';
const svg = (s) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#0b0c0e"/>
<rect x="96" y="352" width="320" height="18" rx="9" fill="#4c8dff"/>
<text x="256" y="318" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="190" fill="#f4f5f7" letter-spacing="-10">175</text>
</svg>`);
for (const [n, s] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) await sharp(svg(s)).png().toFile(`public/${n}`);
console.log('icons ok');
