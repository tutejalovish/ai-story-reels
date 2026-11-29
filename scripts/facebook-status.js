// Print the status of a Facebook video/reel posted by the Page.
import { config } from '../src/config.js';
import { pageAccessToken } from '../src/publish/meta.js';

const id = process.argv[2];
const token = await pageAccessToken();
const url = `https://graph.facebook.com/${config.publish.meta.graphVersion}/${id}?fields=status,published,permalink_url,created_time,privacy&access_token=${token}`;
const res = await fetch(url);
console.log(JSON.stringify(await res.json(), null, 2));
const app = await fetch(`https://graph.facebook.com/${config.publish.meta.graphVersion}/debug_token?input_token=${token}&access_token=${token}`);
const d = (await app.json()).data || {};
console.log(`App: ${d.application} (${d.app_id}), token type ${d.type}, valid ${d.is_valid}`);
