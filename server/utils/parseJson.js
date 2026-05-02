function parseJSONFromModel(text) {
  try {
    const clean = String(text).replace(/```json|```/g, '').trim();
    return JSON.parse(clean);
  } catch {
    const match = String(text).match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error('Could not parse JSON from model response');
  }
}

function parseJSONArray(text) {
  const raw = String(text).replace(/```json|```/g, '').trim();
  const bracket = raw.match(/\[[\s\S]*\]/)?.[0] || raw;
  return JSON.parse(bracket);
}

module.exports = { parseJSONFromModel, parseJSONArray };
