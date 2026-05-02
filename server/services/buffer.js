async function createDraft({ accessToken, profileId, text }) {
  if (!accessToken || !profileId) throw new Error('Buffer is not configured');
  const res = await fetch('https://api.bufferapp.com/1/updates/create.json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      access_token: accessToken,
      'profile_ids[]': profileId,
      text,
    }),
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(data.error || 'Buffer API error');
  return { ok: true, data };
}

module.exports = { createDraft };
