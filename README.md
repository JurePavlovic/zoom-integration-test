# Zoom OAuth Prototype

A simple prototype app demonstrating Zoom OAuth integration. Users can connect their Zoom account, view profile info, and create meetings.

## Features

- OAuth 2.0 authentication with Zoom
- View connected user profile
- Create instant or scheduled meetings
- Clean, modern UI

## Prerequisites

- Node.js 18 or higher
- A Zoom OAuth app (see Setup)
- **ngrok** for public HTTPS tunnel (required for OAuth callbacks)

## Setup

### 1. Set Up ngrok (Required)

Zoom OAuth requires a publicly accessible callback URL. Use ngrok to create an HTTPS tunnel to your local server.

1. Install ngrok:
   ```bash
   brew install ngrok
   # Or download from https://ngrok.com/download
   ```

2. Start the tunnel:
   ```bash
   ngrok http 3000
   ```

3. Copy the HTTPS forwarding URL (e.g., `https://abc123.ngrok-free.app`)

> **Note:** The ngrok URL changes each time you restart ngrok (unless you have a paid plan with a reserved domain). You'll need to update both your `.env` file and Zoom app settings whenever it changes.

### 2. Create a Zoom OAuth App

1. Go to the [Zoom App Marketplace](https://marketplace.zoom.us/develop/create)
2. Click "Build App" and select "General App"
3. Fill in the required information
4. On the **Basic Info** page, scroll to the **OAuth Information** section:
   - In **"OAuth redirect URL"**, enter your ngrok URL:
     `https://YOUR_NGROK_URL.ngrok-free.app/api/auth/zoom/callback`
   - In **"OAuth allow lists"**, add the same URL
5. Under "Scopes", add:
   - `user:read` - View user information
   - `meeting:write` - Create meetings
6. Copy your Client ID and Client Secret from the **App Credentials** section

### 3. Configure Environment

```bash
cp .env.example .env
```

Edit `.env` with your Zoom app credentials and ngrok URL:

```
ZOOM_CLIENT_ID=your_client_id
ZOOM_CLIENT_SECRET=your_client_secret
ZOOM_REDIRECT_URI=https://YOUR_NGROK_URL.ngrok-free.app/api/auth/zoom/callback
SESSION_SECRET=any_random_string
PORT=3000
```

> **Important:** The `ZOOM_REDIRECT_URI` in your `.env` must **exactly match** the redirect URL configured in your Zoom app settings.

### 4. Install and Run

```bash
npm install
npm start
```

Open your ngrok URL in the browser (e.g., `https://abc123.ngrok-free.app`).

## Usage

1. Click "Connect Zoom Account"
2. Authorize the app on Zoom
3. View your profile info
4. Create meetings using the form
5. Click "Disconnect" to remove the connection

## Project Structure

```
zoom-oauth-prototype/
├── server.js           # Express server with OAuth endpoints
├── public/
│   ├── index.html      # Main UI
│   ├── styles.css      # Styling
│   └── app.js          # Frontend JavaScript
├── .env.example        # Environment template
├── package.json
└── README.md
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Serve the frontend |
| `/api/auth/zoom` | GET | Start OAuth flow |
| `/api/auth/zoom/callback` | GET | OAuth callback |
| `/api/user` | GET | Get connected user info |
| `/api/meetings` | POST | Create a meeting |
| `/api/disconnect` | POST | Disconnect Zoom account |

## Notes

- Tokens are stored in memory and will be lost on server restart
- This is a prototype for demonstration purposes
- For production, implement proper session management and token persistence
