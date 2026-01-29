require('dotenv').config();
const express = require('express');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static('public'));

const tokenStore = {};
const stateStore = {};

const {
  ZOOM_CLIENT_ID,
  ZOOM_CLIENT_SECRET,
  ZOOM_REDIRECT_URI,
  PORT = 3000
} = process.env;

function getSessionId(req) {
  const identifier = `${req.ip}-${req.headers['user-agent']}`;
  return crypto.createHash('md5').update(identifier).digest('hex');
}

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/api/auth/zoom', (req, res) => {
  const sessionId = getSessionId(req);
  const state = crypto.randomBytes(16).toString('hex');

  stateStore[state] = { sessionId, timestamp: Date.now() };

  const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
  for (const key in stateStore) {
    if (stateStore[key].timestamp < tenMinutesAgo) {
      delete stateStore[key];
    }
  }

  const authUrl = new URL('https://zoom.us/oauth/authorize');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', ZOOM_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', ZOOM_REDIRECT_URI);
  authUrl.searchParams.set('state', state);

  res.redirect(authUrl.toString());
});

app.get('/api/auth/zoom/callback', async (req, res) => {
  const { code, state, error } = req.query;

  if (error) {
    return res.redirect(`/?error=${encodeURIComponent(error)}`);
  }

  if (!code || !state) {
    return res.redirect('/?error=missing_parameters');
  }

  const storedState = stateStore[state];
  if (!storedState) {
    return res.redirect('/?error=invalid_state');
  }

  const sessionId = storedState.sessionId;
  delete stateStore[state];

  try {
    const tokenResponse = await fetch('https://zoom.us/oauth/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Authorization': `Basic ${Buffer.from(`${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`).toString('base64')}`
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: ZOOM_REDIRECT_URI
      })
    });

    if (!tokenResponse.ok) {
      return res.redirect('/?error=token_exchange_failed');
    }

    const tokens = await tokenResponse.json();

    tokenStore[sessionId] = {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: Date.now() + (tokens.expires_in * 1000)
    };

    res.redirect('/?connected=true');
  } catch (err) {
    res.redirect('/?error=server_error');
  }
});

async function refreshTokenIfNeeded(sessionId) {
  const tokenData = tokenStore[sessionId];
  if (!tokenData) return null;

  if (tokenData.expiresAt - Date.now() < 5 * 60 * 1000) {
    try {
      const response = await fetch('https://zoom.us/oauth/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': `Basic ${Buffer.from(`${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`).toString('base64')}`
        },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: tokenData.refreshToken
        })
      });

      if (response.ok) {
        const tokens = await response.json();
        tokenStore[sessionId] = {
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          expiresAt: Date.now() + (tokens.expires_in * 1000)
        };
      }
    } catch (err) {
    }
  }

  return tokenStore[sessionId];
}

app.get('/api/user', async (req, res) => {
  const sessionId = getSessionId(req);
  const tokenData = await refreshTokenIfNeeded(sessionId);

  if (!tokenData) {
    return res.json({ connected: false });
  }

  try {
    const response = await fetch('https://api.zoom.us/v2/users/me', {
      headers: {
        'Authorization': `Bearer ${tokenData.accessToken}`
      }
    });

    if (!response.ok) {
      if (response.status === 401) {
        delete tokenStore[sessionId];
        return res.json({ connected: false });
      }
      throw new Error('Failed to fetch user info');
    }

    const user = await response.json();

    res.json({
      connected: true,
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        avatar: user.pic_url,
        timezone: user.timezone
      }
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user info' });
  }
});

app.post('/api/meetings', async (req, res) => {
  const sessionId = getSessionId(req);
  const tokenData = await refreshTokenIfNeeded(sessionId);

  if (!tokenData) {
    return res.status(401).json({ error: 'Not connected to Zoom' });
  }

  const { topic, startTime, duration } = req.body;

  if (!topic) {
    return res.status(400).json({ error: 'Topic is required' });
  }

  try {
    const meetingData = {
      topic,
      type: startTime ? 2 : 1,
      duration: duration || 30,
      timezone: 'UTC',
      settings: {
        host_video: true,
        participant_video: true,
        join_before_host: false,
        mute_upon_entry: true,
        waiting_room: true
      }
    };

    if (startTime) {
      meetingData.start_time = startTime;
    }

    const response = await fetch('https://api.zoom.us/v2/users/me/meetings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${tokenData.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(meetingData)
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.message || 'Failed to create meeting');
    }

    const meeting = await response.json();

    res.json({
      id: meeting.id,
      topic: meeting.topic,
      startTime: meeting.start_time,
      duration: meeting.duration,
      joinUrl: meeting.join_url,
      password: meeting.password
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Failed to create meeting' });
  }
});

app.post('/api/disconnect', (req, res) => {
  const sessionId = getSessionId(req);
  delete tokenStore[sessionId];
  res.json({ success: true });
});

app.listen(PORT);
