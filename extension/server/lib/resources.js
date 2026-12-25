// Optional, private background tabs only. page.route would disable the HTTP
// cache for scripts and styles. Limit blocking to static suffixes, never '*?...'.
const assets = ['jpg','jpeg','png','gif','webp','avif','woff','woff2','ttf','mp4','webm'];
export async function configureLightRead(page) {
  let client;
  try {
    client = await page.context().newCDPSession(page);
    await client.send('Network.enable');
    await client.send('Network.setBlockedURLs',{urls:assets.map(ext=>'*.'+ext)});
    // The target owns the session until it closes, including blank-tab reuse.
    return true;
  } catch {
    await client?.detach().catch(()=>{});
    return false; // Full resources on unsupported browsers.
  }
}
