# Zoom User OAuth Integration Report

## Executive Summary

This report details how to implement Zoom User OAuth to create meetings on individual users' Zoom accounts. This approach distributes the 100 meetings/day limit across all users instead of hitting a single account limit.

**Key Benefits:**
- **Free** - No additional Zoom API costs
- **Scalable** - 50 users = 5,000 meetings/day capacity
- **Simple** - Standard OAuth 2.0 flow

---

## 1. Overview

### Problem: Server-to-Server OAuth Limitations

The current implementation uses Zoom's Server-to-Server OAuth (account credentials), which:
- Creates all meetings under a single Zoom account
- Hits the **100 meetings/day limit** per user
- Creates a scalability bottleneck

### Solution: User OAuth

With User OAuth:
- Each neutral (arbitrator/mediator) connects their own Zoom account
- Meetings are created on their individual Zoom accounts
- The 100/day limit applies to each user separately
- No API costs - Zoom OAuth is free

---

## 2. Zoom App Types Comparison

| Feature | Server-to-Server OAuth (Current) | User OAuth (Proposed) |
|---------|----------------------------------|----------------------|
| Authentication | App credentials only | User authorizes via browser |
| Meeting Owner | Single app account | Individual user account |
| Daily Limit | 100/day shared | 100/day per user |
| Token Refresh | No refresh token | Refresh token (15 years) |
| User Interaction | None | One-time authorization |
| Complexity | Simple | Moderate |

---

## 3. OAuth Flow

### 3.1 Overview

```
┌─────────┐     ┌─────────┐     ┌─────────┐     ┌─────────┐
│  User   │────▶│ Your App│────▶│  Zoom   │────▶│ Your App│
│ Browser │     │ /auth   │     │  Login  │     │/callback│
└─────────┘     └─────────┘     └─────────┘     └─────────┘
     │                              │                 │
     │  1. Click "Connect Zoom"    │                 │
     │──────────────────────────▶  │                 │
     │                              │                 │
     │  2. Redirect to Zoom login  │                 │
     │◀──────────────────────────  │                 │
     │                              │                 │
     │  3. User logs in & grants   │                 │
     │─────────────────────────────▶                 │
     │                              │                 │
     │  4. Redirect with code      │                 │
     │◀─────────────────────────────────────────────│
     │                              │                 │
     │                              │  5. Exchange code for tokens
     │                              │◀────────────────│
     │                              │                 │
     │  6. Success! Connected      │                 │
     │◀─────────────────────────────────────────────│
```

### 3.2 OAuth Endpoints

| Endpoint | URL | Purpose |
|----------|-----|---------|
| Authorization | `https://zoom.us/oauth/authorize` | User login & consent |
| Token | `https://zoom.us/oauth/token` | Exchange code / refresh |
| Revoke | `https://zoom.us/oauth/revoke` | Disconnect account |

### 3.3 Step 1: Authorization Request

Redirect user to Zoom's authorization page:

```
GET https://zoom.us/oauth/authorize?
    response_type=code
    &client_id={CLIENT_ID}
    &redirect_uri={REDIRECT_URI}
    &state={STATE}
```

**Parameters:**

| Parameter | Required | Description |
|-----------|----------|-------------|
| `response_type` | Yes | Must be `code` |
| `client_id` | Yes | Your Zoom app's client ID |
| `redirect_uri` | Yes | URL-encoded callback URL (must match app config) |
| `state` | Recommended | CSRF protection token (e.g., encrypted user ID) |

**Example:**
```typescript
function getZoomAuthUrl(userId: string): string {
    const state = encryptState({ userId, timestamp: Date.now() });
    const params = new URLSearchParams({
        response_type: 'code',
        client_id: ZOOM_CLIENT_ID,
        redirect_uri: ZOOM_REDIRECT_URI,
        state,
    });
    return `https://zoom.us/oauth/authorize?${params}`;
}
```

### 3.4 Step 2: User Authorization

User sees Zoom's consent screen:
- Logs in with their Zoom credentials
- Reviews requested permissions
- Clicks "Allow" to grant access

Zoom redirects to your callback URL:
```
GET https://your-app.com/zoom/callback?code=ABC123&state={STATE}
```

### 3.5 Step 3: Exchange Code for Tokens

**Request:**
```http
POST https://zoom.us/oauth/token
Authorization: Basic {Base64(CLIENT_ID:CLIENT_SECRET)}
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code
&code={AUTHORIZATION_CODE}
&redirect_uri={REDIRECT_URI}
```

**TypeScript Example:**
```typescript
async function exchangeCodeForTokens(code: string): Promise<ZoomTokens> {
    const credentials = btoa(`${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`);

    const response = await fetch('https://zoom.us/oauth/token', {
        method: 'POST',
        headers: {
            'Authorization': `Basic ${credentials}`,
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: ZOOM_REDIRECT_URI,
        }),
    });

    if (!response.ok) {
        const error = await response.text();
        throw new Error(`Token exchange failed: ${error}`);
    }

    return response.json();
}
```

**Response:**
```json
{
    "access_token": "eyJzd...",
    "token_type": "bearer",
    "expires_in": 3600,
    "refresh_token": "eyJzd...",
    "scope": "meeting:write user:read"
}
```

**Response Fields:**

| Field | Type | Description |
|-------|------|-------------|
| `access_token` | string | Bearer token for API calls |
| `token_type` | string | Always "bearer" |
| `expires_in` | number | Seconds until expiry (3600 = 1 hour) |
| `refresh_token` | string | Token to get new access tokens |
| `scope` | string | Granted permission scopes |

---

## 4. Token Management

### 4.1 Token Lifecycle

| Token | Expiration | Notes |
|-------|-----------|-------|
| Access Token | **1 hour** (3600 seconds) | Must refresh before expiry |
| Refresh Token | **~15 years** | Expires after 90 days of inactivity |

### 4.2 Refreshing Access Tokens

Access tokens expire every hour. Before making API calls, check expiry and refresh if needed.

**Request:**
```http
POST https://zoom.us/oauth/token
Authorization: Basic {Base64(CLIENT_ID:CLIENT_SECRET)}
Content-Type: application/x-www-form-urlencoded

grant_type=refresh_token
&refresh_token={REFRESH_TOKEN}
```

**TypeScript Example:**
```typescript
async function refreshAccessToken(refreshToken: string): Promise<ZoomTokens> {
    const credentials = btoa(`${ZOOM_CLIENT_ID}:${ZOOM_CLIENT_SECRET}`);

    const response = await fetch('https://zoom.us/oauth/token', {
        method: 'POST',
        headers: {
            'Authorization': `Basic ${credentials}`,
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: refreshToken,
        }),
    });

    if (!response.ok) {
        throw new Error('Token refresh failed');
    }

    return response.json();
}
```

**Response:**
```json
{
    "access_token": "eyJzd...(NEW)",
    "token_type": "bearer",
    "expires_in": 3600,
    "refresh_token": "eyJzd...(NEW)",
    "scope": "meeting:write user:read"
}
```

**CRITICAL:** The response includes a **new refresh token**. You MUST store this new refresh token and use it for the next refresh. Using an old refresh token will fail.

### 4.3 Token Refresh Strategy

**Recommended: On-Demand Refresh**

```typescript
async function getValidAccessToken(profileId: string): Promise<string> {
    const tokens = await db.getZoomTokens(profileId);

    if (!tokens) {
        throw new Error('User has not connected Zoom');
    }

    // Check if token expires within 5 minutes
    const expiresAt = new Date(tokens.tokenExpiresAt);
    const bufferMs = 5 * 60 * 1000; // 5 minutes

    if (Date.now() + bufferMs >= expiresAt.getTime()) {
        // Token expired or expiring soon - refresh it
        const newTokens = await refreshAccessToken(tokens.refreshToken);

        // Store new tokens
        await db.updateZoomTokens(profileId, {
            accessToken: newTokens.access_token,
            refreshToken: newTokens.refresh_token,
            tokenExpiresAt: new Date(Date.now() + newTokens.expires_in * 1000),
        });

        return newTokens.access_token;
    }

    return tokens.accessToken;
}
```

---

## 5. Required OAuth Scopes

### 5.1 Minimum Required Scopes

| Scope | Description | Required For |
|-------|-------------|--------------|
| `meeting:write` | Create, update, delete meetings | Creating Zoom meetings |
| `user:read` | Read user profile info | Getting user's Zoom email/ID |

### 5.2 Scope Configuration

Scopes are configured in your Zoom app settings and cannot be changed per-request. Users will see these scopes on the consent screen.

---

## 6. Meeting Creation API

### 6.1 Create Meeting Endpoint

```http
POST https://api.zoom.us/v2/users/me/meetings
Authorization: Bearer {ACCESS_TOKEN}
Content-Type: application/json
```

Using `me` as the user ID creates the meeting for the authenticated user (token owner).

### 6.2 Request Body

```json
{
    "topic": "Arbitration Session - Case #123",
    "type": 2,
    "start_time": "2024-02-15T14:30:00",
    "duration": 60,
    "timezone": "America/New_York",
    "password": "ABC123",
    "agenda": "Dispute resolution hearing",
    "settings": {
        "host_video": true,
        "participant_video": true,
        "join_before_host": false,
        "mute_upon_entry": false,
        "waiting_room": true,
        "audio": "both",
        "auto_recording": "none"
    }
}
```

**Required Fields:**

| Field | Type | Description |
|-------|------|-------------|
| `topic` | string | Meeting subject/title |
| `type` | integer | 1=instant, 2=scheduled, 3=recurring no end, 8=recurring fixed |

**Optional Fields:**

| Field | Type | Description |
|-------|------|-------------|
| `start_time` | string | ISO 8601 format (required for type 2) |
| `duration` | integer | Duration in minutes |
| `timezone` | string | IANA timezone (e.g., "America/New_York") |
| `password` | string | Meeting password (auto-generated if omitted) |
| `agenda` | string | Meeting description |

**Settings Object:**

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `host_video` | boolean | true | Host video on at start |
| `participant_video` | boolean | true | Participant video on at start |
| `join_before_host` | boolean | false | Allow join before host |
| `mute_upon_entry` | boolean | false | Mute participants on entry |
| `waiting_room` | boolean | false | Enable waiting room |
| `audio` | string | "both" | "voip", "telephony", or "both" |
| `auto_recording` | string | "none" | "none", "local", or "cloud" |

### 6.3 Response

```json
{
    "uuid": "d52HDH8sRQOKJTjJmuC1Nw==",
    "id": 91571234567,
    "host_id": "f8s7UH7sJQOKJTjJmuC1Nw==",
    "host_email": "arbitrator@example.com",
    "topic": "Arbitration Session - Case #123",
    "type": 2,
    "status": "waiting",
    "start_time": "2024-02-15T14:30:00Z",
    "duration": 60,
    "timezone": "America/New_York",
    "created_at": "2024-02-14T10:45:30Z",
    "start_url": "https://zoom.us/s/91571234567?zak=eyJz...",
    "join_url": "https://zoom.us/j/91571234567?pwd=ABC123",
    "password": "ABC123",
    "h323_password": "123456",
    "pstn_password": "123456",
    "encrypted_password": "ABC123xyz",
    "settings": { /* ... */ }
}
```

**Key Response Fields:**

| Field | Description |
|-------|-------------|
| `id` | Numeric meeting ID (use for API calls) |
| `uuid` | Unique meeting identifier |
| `join_url` | URL for participants to join |
| `start_url` | URL for host to start meeting (includes host key) |
| `password` | Meeting password |
| `host_email` | Email of meeting creator |

### 6.4 Complete TypeScript Example

```typescript
interface CreateMeetingParams {
    topic: string;
    startTime?: Date;
    duration?: number;
    timezone?: string;
    password?: string;
}

interface ZoomMeetingResponse {
    id: number;
    uuid: string;
    join_url: string;
    start_url: string;
    password: string;
    host_email: string;
}

async function createMeetingForUser(
    profileId: string,
    params: CreateMeetingParams
): Promise<ZoomMeetingResponse> {
    const accessToken = await getValidAccessToken(profileId);

    const body: Record<string, unknown> = {
        topic: params.topic,
        type: 2, // Scheduled meeting
        settings: {
            host_video: true,
            participant_video: true,
            waiting_room: true,
            join_before_host: false,
        },
    };

    if (params.startTime) {
        body.start_time = params.startTime.toISOString();
        body.timezone = params.timezone || 'UTC';
    }
    if (params.duration) body.duration = params.duration;
    if (params.password) body.password = params.password;

    const response = await fetch('https://api.zoom.us/v2/users/me/meetings', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        const error = await response.text();
        throw new Error(`Create meeting failed: ${error}`);
    }

    return response.json();
}
```

---

## 7. Other Useful APIs

### 7.1 Get Meeting Details

```http
GET https://api.zoom.us/v2/meetings/{meetingId}
Authorization: Bearer {ACCESS_TOKEN}
```

Returns full meeting details including `start_url` for the host.

### 7.2 Update Meeting

```http
PATCH https://api.zoom.us/v2/meetings/{meetingId}
Authorization: Bearer {ACCESS_TOKEN}
Content-Type: application/json

{
    "topic": "Updated Topic",
    "start_time": "2024-02-16T15:00:00",
    "duration": 90
}
```

### 7.3 Delete Meeting

```http
DELETE https://api.zoom.us/v2/meetings/{meetingId}
Authorization: Bearer {ACCESS_TOKEN}
```

### 7.4 Get User Info

```http
GET https://api.zoom.us/v2/users/me
Authorization: Bearer {ACCESS_TOKEN}
```

Returns the authenticated user's profile including `id` and `email`.

---

## 8. Rate Limits

### 8.1 Rate Limit Categories

| Category | Limit | Applies To |
|----------|-------|------------|
| Light | 30 requests/second | Most read endpoints |
| Medium | 30 requests/second | Standard endpoints |
| Heavy | 10 requests/second | Resource-intensive endpoints |
| Daily | 100 meetings/day | Meeting creation per user |

### 8.2 Meeting Creation Limit

- **100 meetings per day per Zoom user**
- With User OAuth, this limit applies to each connected user separately
- Example: 50 connected neutrals = 5,000 meetings/day capacity

### 8.3 Rate Limit Headers

Zoom returns rate limit info in response headers:

| Header | Description |
|--------|-------------|
| `X-RateLimit-Limit` | Max requests in time window |
| `X-RateLimit-Remaining` | Remaining requests |
| `X-RateLimit-Reset` | Unix timestamp when limit resets |

### 8.4 Handling Rate Limits

```typescript
async function callZoomApi(url: string, options: RequestInit): Promise<Response> {
    const response = await fetch(url, options);

    if (response.status === 429) {
        // Rate limited - wait and retry
        const resetTime = response.headers.get('X-RateLimit-Reset');
        const waitMs = resetTime
            ? (parseInt(resetTime) * 1000) - Date.now()
            : 1000;

        await new Promise(resolve => setTimeout(resolve, Math.max(waitMs, 1000)));
        return callZoomApi(url, options); // Retry
    }

    return response;
}
```

---

## 9. Webhooks (Optional)

### 9.1 Available Meeting Events

| Event | Trigger |
|-------|---------|
| `meeting.created` | Meeting scheduled |
| `meeting.updated` | Meeting details changed |
| `meeting.deleted` | Meeting cancelled |
| `meeting.started` | Meeting began |
| `meeting.ended` | Meeting concluded |
| `meeting.participant_joined` | Participant entered |
| `meeting.participant_left` | Participant exited |

### 9.2 Webhook Setup

1. In Zoom App settings, go to **Feature** → **Event Subscriptions**
2. Add your endpoint URL (must be HTTPS)
3. Select events to subscribe to
4. Complete validation challenge

### 9.3 Webhook Validation

Zoom sends a challenge on initial setup:

```json
{
    "event": "endpoint.url_validation",
    "payload": {
        "plainToken": "abc123..."
    }
}
```

Your endpoint must respond within 3 seconds:

```json
{
    "plainToken": "abc123...",
    "encryptedToken": "HMAC_SHA256_HASH"
}
```

Calculate `encryptedToken`:
```typescript
import { createHmac } from 'crypto';

const encryptedToken = createHmac('sha256', WEBHOOK_SECRET_TOKEN)
    .update(plainToken)
    .digest('hex');
```

### 9.4 Verifying Webhook Events

For each event, verify the signature:

```typescript
function verifyWebhookSignature(
    body: string,
    timestamp: string,
    signature: string
): boolean {
    const message = `v0:${timestamp}:${body}`;
    const expectedSig = 'v0=' + createHmac('sha256', WEBHOOK_SECRET_TOKEN)
        .update(message)
        .digest('hex');

    return signature === expectedSig;
}

// In your webhook handler
app.post('/zoom/webhook', async (c) => {
    const timestamp = c.req.header('x-zm-request-timestamp');
    const signature = c.req.header('x-zm-signature');
    const body = await c.req.text();

    if (!verifyWebhookSignature(body, timestamp!, signature!)) {
        return c.json({ error: 'Invalid signature' }, 401);
    }

    const event = JSON.parse(body);
    // Process event...
});
```

---

## 10. Security Best Practices

### 10.1 Token Storage

- **Encrypt at rest** - Use encrypted database columns or application-level encryption
- **Never log tokens** - Exclude from application logs
- **Never expose to frontend** - Tokens stay server-side only

### 10.2 State Parameter (CSRF Protection)

```typescript
// Generate state with encrypted user info
function generateState(userId: string): string {
    const payload = {
        userId,
        timestamp: Date.now(),
        nonce: crypto.randomUUID(),
    };
    return encryptAES(JSON.stringify(payload), STATE_SECRET);
}

// Verify state on callback
function verifyState(state: string): { userId: string } | null {
    try {
        const payload = JSON.parse(decryptAES(state, STATE_SECRET));

        // Check timestamp (5 minute max)
        if (Date.now() - payload.timestamp > 5 * 60 * 1000) {
            return null;
        }

        return { userId: payload.userId };
    } catch {
        return null;
    }
}
```

### 10.3 Refresh Token Rotation

Always replace the stored refresh token after each refresh:

```typescript
const newTokens = await refreshAccessToken(oldRefreshToken);

// IMPORTANT: Store the NEW refresh token
await db.updateTokens(profileId, {
    accessToken: newTokens.access_token,
    refreshToken: newTokens.refresh_token, // Always save the new one
    expiresAt: new Date(Date.now() + newTokens.expires_in * 1000),
});
```

---

## 11. Zoom App Configuration

### 11.1 Creating Your OAuth App

1. Go to [marketplace.zoom.us](https://marketplace.zoom.us)
2. Click **Develop** → **Build App**
3. Select **OAuth** as the app type
4. Choose **User-managed app**
5. Fill in app details:
   - **App Name**: Your application name
   - **Company Name**: Your company
   - **Developer Contact**: Your email

### 11.2 Configure OAuth Settings

1. **Redirect URL for OAuth**: Add your callback URL
   - Development: `http://localhost:54321/functions/v1/level-app/zoom/callback`
   - Production: `https://your-domain.com/level-app/zoom/callback`

2. **Scopes**: Add required scopes
   - `meeting:write`
   - `user:read`

3. **Note your credentials**:
   - Client ID
   - Client Secret

### 11.3 Development vs Production

| Mode | Purpose | Limitations |
|------|---------|-------------|
| Development | Testing | Only works for accounts you specify |
| Production | Live users | Requires Zoom app review (for public apps) |

**Note:** For internal/private apps, you can keep it in development mode and add user accounts manually, or submit for production without publishing to the marketplace.

---

## 12. Error Handling

### 12.1 Common Error Codes

| Code | Description | Resolution |
|------|-------------|------------|
| 124 | Invalid access token | Token expired - refresh it |
| 200 | Invalid token | Token revoked - re-authenticate user |
| 300 | Invalid request | Check request format |
| 429 | Rate limit exceeded | Wait and retry |
| 3001 | Meeting does not exist | Meeting was deleted |
| 4700 | Invalid JWT | Token malformed |

### 12.2 Error Response Format

```json
{
    "code": 124,
    "message": "Invalid access token."
}
```

### 12.3 Handling Token Expiration

```typescript
async function callZoomApiWithRetry(
    profileId: string,
    url: string,
    options: RequestInit
): Promise<Response> {
    let accessToken = await getValidAccessToken(profileId);

    const makeRequest = async () => {
        return fetch(url, {
            ...options,
            headers: {
                ...options.headers,
                'Authorization': `Bearer ${accessToken}`,
            },
        });
    };

    let response = await makeRequest();

    // If token error, force refresh and retry once
    if (response.status === 401) {
        accessToken = await forceRefreshToken(profileId);
        response = await makeRequest();
    }

    return response;
}
```

---

## 13. Environment Variables

```env
# Zoom OAuth Configuration
ZOOM_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxx
ZOOM_CLIENT_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxx
ZOOM_REDIRECT_URI=https://your-domain.com/level-app/zoom/callback

# For state encryption
ZOOM_STATE_SECRET=your-32-byte-secret-key

# Optional: Webhook secret (if using webhooks)
ZOOM_WEBHOOK_SECRET=your-webhook-secret

# Keep existing (for fallback to system account)
ZOOM_ACCOUNT_ID=your-account-id
```

---

## 14. Quick Reference

### API Endpoints

| Action | Method | Endpoint |
|--------|--------|----------|
| Get auth URL | - | `https://zoom.us/oauth/authorize?...` |
| Exchange code | POST | `https://zoom.us/oauth/token` |
| Refresh token | POST | `https://zoom.us/oauth/token` |
| Revoke token | POST | `https://zoom.us/oauth/revoke` |
| Create meeting | POST | `https://api.zoom.us/v2/users/me/meetings` |
| Get meeting | GET | `https://api.zoom.us/v2/meetings/{id}` |
| Update meeting | PATCH | `https://api.zoom.us/v2/meetings/{id}` |
| Delete meeting | DELETE | `https://api.zoom.us/v2/meetings/{id}` |
| Get user | GET | `https://api.zoom.us/v2/users/me` |

### Token Expiration

| Token | Expiry | Action |
|-------|--------|--------|
| Access Token | 1 hour | Refresh 5 min before expiry |
| Refresh Token | 15 years | Store securely, always use latest |
| Authorization Code | 10 minutes | Exchange immediately |

### Meeting Types

| Type | Value | Description |
|------|-------|-------------|
| Instant | 1 | Start immediately |
| Scheduled | 2 | Future meeting with set time |
| Recurring (no end) | 3 | Recurring, no fixed end |
| Recurring (fixed) | 8 | Recurring with end date |

---

## 15. Resources

- [Zoom OAuth Documentation](https://developers.zoom.us/docs/integrations/oauth/)
- [Create Meeting API](https://developers.zoom.us/docs/api/rest/reference/zoom-api/methods/#operation/meetingCreate)
- [Zoom API Reference](https://developers.zoom.us/docs/api/)
- [Rate Limits](https://developers.zoom.us/docs/api/rest/rate-limits/)
- [Webhooks Guide](https://developers.zoom.us/docs/api/rest/webhook-reference/)
- [Zoom Developer Forum](https://devforum.zoom.us/)
