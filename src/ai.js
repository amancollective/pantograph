// Asks your AI model to turn a screenshot into HTML with Tailwind, or to change what it wrote.
// Works with Claude (Anthropic) or OpenAI, with your own key.

export class AiError extends Error {}
export const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
export const MAX_IMAGE = 8 * 1048576;

export const RULES = `You turn screenshots of user interfaces into front-end code that a careful developer would be glad to start from.
Write one piece of HTML styled only with Tailwind CSS v4 utility classes. Follow these rules:
- Match the screenshot closely: layout, spacing, sizes, colours, corner radius, borders, shadows and type. Use Tailwind's arbitrary values, such as bg-[#1e293b] or text-[15px], when no standard class is close.
- Copy the text exactly as it appears.
- Lay things out with flex and grid. Never use absolute positioning for layout.
- Make it work on phones as well as wide screens, with responsive classes such as md:grid-cols-3.
- Use the right elements: header, nav, main, section, h1 to h6, p, ul, button, a, label, input, table.
- Give images a short alt text. For photos and illustrations, use a div of the same size with a neutral background, or an inline SVG for simple icons. Don't link to images on other sites.
- No <script>, no event handlers, no <style> and no inline style attributes. No <html>, <head> or <body>: only what goes inside the body.
- Write only the part of the screen that's shown. Don't invent extra sections.`;

const schema = {
  type: 'object', additionalProperties: false, required: ['name', 'html', 'notes'],
  properties: {
    name: { type: 'string', description: 'A short name for this piece of interface, such as "Pricing card".' },
    html: { type: 'string' },
    notes: { type: 'string', description: 'One or two sentences on anything you weren\'t sure of, or an empty string.' },
  },
};

function claudeBody(model, content) {
  const m = model || 'claude-opus-5-5';
  const body = { model: m, max_tokens: 16000, system: RULES, messages: [{ role: 'user', content }], output_config: { format: { type: 'json_schema', schema } } };
  const headers = { 'anthropic-version': '2026-10-21', 'content-type': 'application/json' };
  if (/^claude-(opus|sonnet|haiku|fable|mythos)-5/.test(m)) body.output_config.effort = 'medium';
  if (/^claude-(fable-5-[12]|opus-5-5|opus-5$|sonnet-5-5)/.test(m)) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
  return { body, headers };
}

/**
 * One request. image: { data (Buffer), type }. ask: what to do, in words.
 * previous: the HTML to change, for a follow-up. Returns { name, html, notes }.
 */
export async function askModel({ provider, key, model, fetch: doFetch = fetch, apiBase, timeout = 300000 }, { image, ask, previous }) {
  if (!key) throw new AiError('Add an API key in Settings first. Pantograph uses your own Claude or OpenAI key.');
  const b64 = Buffer.from(image.data).toString('base64');
  const text = previous
    ? `This is the screenshot, and below is the HTML you wrote for it before. Change it as asked, keep everything else the same, and give back the whole HTML.\n\nThe change: ${ask}\n\nThe HTML:\n${previous}`
    : `Turn this screenshot into HTML with Tailwind.${ask ? `\n\nNotes from the person who sent it: ${ask}` : ''}`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  let res, data;
  try {
    if (provider === 'openai') {
      res = await doFetch(`${apiBase ?? 'https://api.openai.com'}/v1/chat/completions`, {
        method: 'POST', signal: ctl.signal,
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model || 'gpt-4.1', max_completion_tokens: 16000, messages: [{ role: 'system', content: RULES }, { role: 'user', content: [{ type: 'text', text }, { type: 'image_url', image_url: { url: `data:${image.type};base64,${b64}` } }] }], response_format: { type: 'json_schema', json_schema: { name: 'screen', strict: true, schema } } }),
      });
      data = await res.json();
      if (!res.ok) throw new AiError(data?.error?.message || `OpenAI answered ${res.status}.`);
      const choice = data.choices?.[0];
      if (choice?.finish_reason === 'length') throw new AiError('The answer was cut off because the screen is big. Try a smaller part of it.');
      if (choice?.message?.refusal) throw new AiError('The AI model declined this screenshot.');
      return tidy(JSON.parse(choice.message.content));
    }
    const { body, headers } = claudeBody(model, [{ type: 'image', source: { type: 'base64', media_type: image.type, data: b64 } }, { type: 'text', text }]);
    res = await doFetch(`${apiBase ?? 'https://api.anthropic.com'}/v1/messages`, { method: 'POST', signal: ctl.signal, headers: { ...headers, 'x-api-key': key }, body: JSON.stringify(body) });
    data = await res.json();
    if (!res.ok) throw new AiError(data?.error?.message || `Claude answered ${res.status}.`);
    if (data.stop_reason === 'refusal') throw new AiError('The AI model declined this screenshot.');
    if (data.stop_reason === 'max_tokens') throw new AiError('The answer was cut off because the screen is big. Try a smaller part of it.');
    const block = (data.content ?? []).find((b) => b.type === 'text');
    if (!block) throw new AiError('The AI model gave no answer.');
    return tidy(JSON.parse(block.text));
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (e.name === 'AbortError') throw new AiError('The AI service took too long. Try again, or try a smaller part of the screen.');
    if (e instanceof SyntaxError) throw new AiError('The AI model\'s answer couldn\'t be read. Try again.');
    throw new AiError(`Pantograph couldn't reach the AI service: ${e.message}`);
  } finally { clearTimeout(timer); }
}

const tidy = (o) => ({ name: String(o?.name ?? '').slice(0, 80), html: String(o?.html ?? ''), notes: String(o?.notes ?? '').slice(0, 500) });
