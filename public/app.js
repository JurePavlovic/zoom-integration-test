const notConnectedEl = document.getElementById('not-connected');
const connectedEl = document.getElementById('connected');
const loadingEl = document.getElementById('loading');
const errorEl = document.getElementById('error');
const errorMessageEl = document.getElementById('error-message');

const userAvatarEl = document.getElementById('user-avatar');
const userNameEl = document.getElementById('user-name');
const userEmailEl = document.getElementById('user-email');

const disconnectBtn = document.getElementById('disconnect-btn');
const meetingForm = document.getElementById('meeting-form');
const meetingsListEl = document.getElementById('meetings-list');

let currentUser = null;
const createdMeetings = [];

async function init() {
  const params = new URLSearchParams(window.location.search);
  const error = params.get('error');
  const justConnected = params.get('connected') === 'true';

  if (error) {
    showError(formatError(error));
    window.history.replaceState({}, '', '/');
    return;
  }

  showLoading();

  try {
    const response = await fetch('/api/user');
    const data = await response.json();

    if (data.connected && data.user) {
      currentUser = data.user;
      showConnected();

      if (justConnected) {
        showToast('Successfully connected to Zoom!', 'success');
        window.history.replaceState({}, '', '/');
      }
    } else {
      showNotConnected();
    }
  } catch (err) {
    showNotConnected();
  }
}

function formatError(error) {
  const errorMessages = {
    'access_denied': 'Access was denied. Please try again and authorize the app.',
    'invalid_state': 'Invalid security state. Please try again.',
    'token_exchange_failed': 'Failed to complete authorization. Please try again.',
    'server_error': 'A server error occurred. Please try again later.',
    'missing_parameters': 'Missing required parameters. Please try again.'
  };
  return errorMessages[error] || `An error occurred: ${error}`;
}

function showLoading() {
  notConnectedEl.classList.add('hidden');
  connectedEl.classList.add('hidden');
  errorEl.classList.add('hidden');
  loadingEl.classList.remove('hidden');
}

function showNotConnected() {
  loadingEl.classList.add('hidden');
  connectedEl.classList.add('hidden');
  errorEl.classList.add('hidden');
  notConnectedEl.classList.remove('hidden');
}

function showConnected() {
  loadingEl.classList.add('hidden');
  notConnectedEl.classList.add('hidden');
  errorEl.classList.add('hidden');
  connectedEl.classList.remove('hidden');

  if (currentUser) {
    userNameEl.textContent = `${currentUser.firstName} ${currentUser.lastName}`;
    userEmailEl.textContent = currentUser.email;
    userAvatarEl.src = currentUser.avatar || generateAvatar(currentUser.firstName, currentUser.lastName);
    userAvatarEl.onerror = () => {
      userAvatarEl.src = generateAvatar(currentUser.firstName, currentUser.lastName);
    };
  }

  renderMeetings();
}

function showError(message) {
  loadingEl.classList.add('hidden');
  notConnectedEl.classList.add('hidden');
  connectedEl.classList.add('hidden');
  errorEl.classList.remove('hidden');
  errorMessageEl.textContent = message;
}

function generateAvatar(firstName, lastName) {
  const initials = `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56">
    <rect width="56" height="56" fill="#2D8CFF"/>
    <text x="28" y="35" text-anchor="middle" fill="white" font-family="sans-serif" font-size="20" font-weight="500">${initials}</text>
  </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

disconnectBtn.addEventListener('click', async () => {
  disconnectBtn.disabled = true;
  disconnectBtn.textContent = 'Disconnecting...';

  try {
    await fetch('/api/disconnect', { method: 'POST' });
    currentUser = null;
    createdMeetings.length = 0;
    showNotConnected();
    showToast('Disconnected from Zoom', 'success');
  } catch (err) {
    showToast('Failed to disconnect', 'error');
  } finally {
    disconnectBtn.disabled = false;
    disconnectBtn.textContent = 'Disconnect';
  }
});

meetingForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  const submitBtn = meetingForm.querySelector('button[type="submit"]');
  const originalText = submitBtn.innerHTML;
  submitBtn.disabled = true;
  submitBtn.innerHTML = '<span class="spinner" style="width:16px;height:16px;border-width:2px;margin:0"></span> Creating...';

  const formData = new FormData(meetingForm);
  const data = {
    topic: formData.get('topic'),
    duration: parseInt(formData.get('duration')) || 30
  };

  const startTime = formData.get('startTime');
  if (startTime) {
    data.startTime = new Date(startTime).toISOString();
  }

  try {
    const response = await fetch('/api/meetings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'Failed to create meeting');
    }

    createdMeetings.unshift(result);
    renderMeetings();
    meetingForm.reset();
    document.getElementById('duration').value = '30';
    showToast('Meeting created successfully!', 'success');
  } catch (err) {
    showToast(err.message || 'Failed to create meeting', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerHTML = originalText;
  }
});

function renderMeetings() {
  if (createdMeetings.length === 0) {
    meetingsListEl.innerHTML = `
      <div class="empty-state">
        <p>No meetings created yet</p>
      </div>
    `;
    return;
  }

  meetingsListEl.innerHTML = createdMeetings.map(meeting => `
    <div class="meeting-item">
      <h4>${escapeHtml(meeting.topic)}</h4>
      <div class="meeting-details">
        <span>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M7 3.5V7L9.5 8.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            <circle cx="7" cy="7" r="5.5" stroke="currentColor" stroke-width="1.5"/>
          </svg>
          ${meeting.duration} min
        </span>
        ${meeting.startTime ? `
          <span>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <rect x="1.5" y="2.5" width="11" height="10" rx="1.5" stroke="currentColor" stroke-width="1.5"/>
              <path d="M1.5 5.5H12.5" stroke="currentColor" stroke-width="1.5"/>
              <path d="M4.5 1V3M9.5 1V3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
            </svg>
            ${formatDateTime(meeting.startTime)}
          </span>
        ` : `
          <span>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <circle cx="7" cy="7" r="5.5" stroke="currentColor" stroke-width="1.5"/>
              <path d="M7 4V7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
              <circle cx="7" cy="9.5" r="0.75" fill="currentColor"/>
            </svg>
            Instant meeting
          </span>
        `}
        ${meeting.password ? `
          <span>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <rect x="2" y="6" width="10" height="7" rx="1.5" stroke="currentColor" stroke-width="1.5"/>
              <path d="M4 6V4C4 2.34315 5.34315 1 7 1C8.65685 1 10 2.34315 10 4V6" stroke="currentColor" stroke-width="1.5"/>
            </svg>
            ${meeting.password}
          </span>
        ` : ''}
      </div>
      <a href="${escapeHtml(meeting.joinUrl)}" target="_blank" rel="noopener" class="meeting-link">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <path d="M6 2H3C2.44772 2 2 2.44772 2 3V11C2 11.5523 2.44772 12 3 12H11C11.5523 12 12 11.5523 12 11V8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M8 2H12V6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M12 2L7 7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
        Join Meeting
      </a>
    </div>
  `).join('');
}

function formatDateTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function showToast(message, type = 'info') {
  const existing = document.querySelector('.toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3000);
}

init();
