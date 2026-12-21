import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, parse, serialize } from '../src/html.js';
import { toReact, toVue, toSvelte, toPage, componentName, styleObject, codeFor } from '../src/convert.js';

test('takes the HTML out of the model\'s answer, and only what\'s in the body', () => {
  assert.equal(clean('Here it is:\n```html\n<p>Hi</p>\n```\nEnjoy').html, '<p>Hi</p>');
  assert.equal(clean('<html><head><title>x</title></head><body><main>A</main></body></html>').html, '<main>A</main>');
});

test('nothing that runs code gets through', () => {
  const r = clean('<div onclick="steal()" onMouseOver="x"><script>alert(1)</script><style>*{}</style><iframe src="x"></iframe><a href=" javascript:alert(1)">a</a><a href="JaVa&#09;script:x">b</a><img src="data:text/html,<script>" alt=""><img src="data:image/png;base64,AAAA" alt="ok"><form formaction="x"><button formaction="javascript:x">c</button></form><svg><use xlink:href="javascript:x"></use></svg></div>');
  assert.ok(!/script|onclick|onmouseover|iframe|javascript|formaction|<style/i.test(r.html), r.html);
  assert.match(r.html, /data:image\/png;base64,AAAA/);
  assert.ok(r.removed.includes('<script>') && r.removed.includes('onclick='));
});

test('lays out HTML neatly and closes what browsers close', () => {
  const html = serialize(parse('<ul><li>One<li>Two <b>bold</b></ul><p>Text<br>more<div>after</div>'));
  assert.equal(html, '<ul>\n  <li>One</li>\n  <li>Two <b>bold</b></li>\n</ul>\n<p>Text<br>more</p>\n<div>after</div>');
  assert.equal(clean('<input type=checkbox checked disabled value="a &amp; b">').html, '<input type="checkbox" checked disabled value="a &amp; b">');
});

test('React: className, htmlFor, style objects, self-closing tags, braces and one root', () => {
  const jsx = toReact('<label for="e" class="text-sm">Email {you}</label><input id="e" value="x" tabindex="0"><svg viewBox="0 0 24 24" stroke-width="2"><path stroke-linecap="round" d="M0 0"/></svg><div style="background-color: red; -webkit-line-clamp: 2">x</div><!-- note -->', 'sign up form');
  assert.match(jsx, /^export default function SignUpForm\(\) \{/);
  assert.match(jsx, /<>\n/);
  assert.match(jsx, /<label htmlFor="e" className="text-sm">Email \{'\{'\}you\{'\}'\}<\/label>/);
  assert.match(jsx, /<input id="e" defaultValue="x" tabIndex="0" \/>/);
  assert.match(jsx, /strokeWidth="2"/);
  assert.match(jsx, /strokeLinecap="round"/);
  assert.match(jsx, /style=\{\{ backgroundColor: "red", WebkitLineClamp: "2" \}\}/);
  assert.match(jsx, /\{\/\* note \*\/\}/);
  assert.equal(styleObject('--brand: #fff'), '{{ "--brand": "#fff" }}');
});

test('Vue, Svelte, a page of its own, and names', () => {
  assert.equal(toVue('<p class="a">Hi</p>'), '<template>\n  <p class="a">Hi</p>\n</template>\n');
  assert.equal(toSvelte('<p>{x}</p>'), '<p>&#123;x&#125;</p>\n');
  assert.match(toPage('<p>Hi</p>', 'Test'), /@tailwindcss\/browser@4/);
  assert.equal(componentName('pricing card!'), 'PricingCard');
  assert.equal(componentName('3 columns'), 'Screen3Columns');
  assert.equal(codeFor('html', '<p>x</p>', 'Pricing card').file, 'pricing-card.html');
  assert.equal(codeFor('vue', '<p>x</p>', 'Pricing card').file, 'PricingCard.vue');
});
