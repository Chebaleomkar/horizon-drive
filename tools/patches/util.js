// Every edit targets an exact string that must occur once, so an upstream change fails the
// build loudly instead of leaving it half-patched.
function replaceOnce(html, from, to, name) {
  const n = html.split(from).length - 1;
  if (n !== 1) throw new Error(`${name}: anchor found ${n} times: ${from.slice(0, 120)}`);
  return html.replace(from, () => to);
}

module.exports = { replaceOnce };
