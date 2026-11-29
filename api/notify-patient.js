import { db, messaging } from './_firebase.js'

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const { hrn, title, body, data = {} } = req.body
  if (!hrn) {
    return res.status(400).json({ error: 'Missing hrn' })
  }

  try {
    const devicesSnap = await db.collection('fcmTokens').doc(hrn).collection('devices').get()
    const tokens = devicesSnap.docs.map(d => d.data().token).filter(Boolean)

    let pushSent = 0
    if (tokens.length > 0) {
      await messaging.sendEachForMulticast({
        tokens,
        notification: { title, body },
        data: { ...data, hrn },
        android: { priority: 'high' },
        apns: { payload: { aps: { sound: 'default' } } }
      })
      pushSent = tokens.length
      console.log(`Push sent to ${tokens.length} device(s) for ${hrn}: ${title}`)
    }

    return res.status(200).json({ ok: true, pushSent, hrn })
  } catch (err) {
    console.error('notify-patient error:', err)
    return res.status(500).json({ error: err.message })
  }
}
