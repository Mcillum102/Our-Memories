/* Supabase pauses free projects that nobody uses for a week. vercel.json runs this a few times a day:
   it touches one row and reads nothing of ours. URL and key are the public ones, same as in config.js. */
const URL_ = 'https://jhyuixdkhpaqrmsosnde.supabase.co/rest/v1/rpc/keep_awake';
const KEY = 'sb_publishable_7X67C85vfvnLpTWdpIwz0A_HD2PDlPW';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    let at;
    for (let i = 0; i < 3; i++) {
      const r = await fetch(URL_, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: '{}' });
      if (!r.ok) throw new Error('Supabase ' + r.status + ' ' + (await r.text()).slice(0, 200));
      at = await r.json();
    }
    console.log('awake', at);
    res.status(200).json({ ok: true, at });
  } catch (e) {
    console.error('keepalive failed:', e.message); // a 500 shows up as a failed run in Vercel
    res.status(500).json({ ok: false });
  }
};
