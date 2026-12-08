import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../public/checkout-success.html',import.meta.url),'utf8');
test('confirmation recovery never initiates another payment and protects checkout URL',()=>{
 assert.match(s,/name="referrer" content="no-referrer"/);assert.match(s,/id="retryStatus" type="button" hidden/);assert.match(s,/location\.reload\(\)/);assert.match(s,/Do not pay a second time/);assert.match(s,/\/api\/checkout-status\?session_id=/);assert.match(s,/mailto:harmartim@gmail.com/);assert.doesNotMatch(s,/method\s*:\s*['"]POST/);
});
