(() => {
  const page = document.body.dataset.authRole;
  if (!page) return;

  const api = async (url, options = {}) => {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error || 'Request failed');
    return data;
  };

  const card = document.querySelector('.form-card, .profile-card');
  if (!card) return;

  const avatar = card.querySelector('[data-profile-avatar]');
  const form = card.querySelector('form');
  const msg = card.querySelector('[data-profile-message]');
  if (!form) return;

  const username = form.elements.username;
  const name = form.elements.name;
  const pass = form.elements.password;
  const image = form.elements.profile_image;
  let originalName = '';
  let originalUsername = '';

  const setMsg = (text, ok = true) => {
    if (!msg) return;
    msg.textContent = text;
    msg.className = `msg ${ok ? 'success' : 'error'}`;
    msg.style.display = 'block';
    clearTimeout(setMsg.timer);
    setMsg.timer = setTimeout(() => { msg.style.display = 'none'; }, 3000);
  };

  const renderAvatar = (user) => {
    if (!avatar) return;
    if (user?.profile_image) {
      avatar.innerHTML = '';
      const img = document.createElement('img');
      img.src = user.profile_image;
      img.alt = 'Profile picture';
      img.onerror = () => { avatar.textContent = (user?.name || 'U').charAt(0).toUpperCase(); };
      avatar.appendChild(img);
    } else {
      avatar.textContent = (user?.name || 'U').charAt(0).toUpperCase();
    }
  };

  const load = async () => {
    try {
      const data = await api('/api/profile');
      const user = data.user;
      originalName = user.name || '';
      originalUsername = user.username || '';
      if (username) username.value = originalUsername;
      if (name) name.value = originalName;
      renderAvatar(user);

      // Keep the current display name visible in the heading if the page has a
      // dedicated element for it, without changing the existing page design.
      card.querySelectorAll('[data-profile-name]').forEach(el => { el.textContent = user.name || ''; });
      card.querySelectorAll('[data-profile-username]').forEach(el => { el.textContent = user.username || ''; });
      card.querySelectorAll('[data-profile-role]').forEach(el => { el.textContent = user.role || ''; });
    } catch (error) {
      setMsg(error.message, false);
    }
  };

  const changePhoto = card.querySelector('[data-change-photo]');
  const photoModal = document.querySelector('[data-photo-modal]');
  const photoCancel = photoModal?.querySelector('[data-photo-cancel]');
  const photoConfirm = photoModal?.querySelector('[data-photo-confirm]');

  const closePhotoModal = () => {
    if (!photoModal) return;
    photoModal.classList.remove('visible');
    photoModal.setAttribute('aria-hidden', 'true');
  };
  changePhoto?.addEventListener('click', () => {
    photoModal?.classList.add('visible');
    photoModal?.setAttribute('aria-hidden', 'false');
  });
  photoCancel?.addEventListener('click', closePhotoModal);
  photoModal?.addEventListener('click', e => { if (e.target === photoModal) closePhotoModal(); });
  photoConfirm?.addEventListener('click', () => { closePhotoModal(); image?.click(); });

  image?.addEventListener('change', () => {
    const file = image.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      image.value = '';
      setMsg('Please select an image file', false);
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      image.value = '';
      setMsg('Profile picture must be smaller than 4 MB', false);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => renderAvatar({ profile_image: reader.result, name: name?.value || originalName });
    reader.readAsDataURL(file);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const body = {};
      const currentUsername = username?.value.trim() || '';
      const currentName = name?.value.trim() || '';

      // Only send fields that actually changed. This allows username-only,
      // password-only, image-only, or name-only updates.
      if (currentUsername && currentUsername !== originalUsername) body.username = currentUsername;
      if (currentName && currentName !== originalName) body.name = currentName;

      if (pass?.value) body.password = pass.value;

      if (image?.files?.[0]) {
        body.profile_image = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(Error('Unable to read image'));
          reader.readAsDataURL(image.files[0]);
        });
      }

      if (!Object.keys(body).length) {
        setMsg('No changes to save', false);
        return;
      }

      const data = await api('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(body)
      });

      originalName = data.user.name || '';
      originalUsername = data.user.username || '';
      if (username) username.value = originalUsername;
      if (name) name.value = originalName;
      if (pass) pass.value = '';
      if (image) image.value = '';
      window.TridentAuth?.updateCurrentUser?.(data.user);
      renderAvatar(data.user);
      setMsg('Profile updated successfully');
    } catch (error) {
      setMsg(error.message, false);
    }
  });

  document.querySelectorAll('.password-toggle').forEach(button => {
    button.addEventListener('click', () => {
      const input = button.parentElement?.querySelector('input');
      if (!input) return;
      input.type = input.type === 'password' ? 'text' : 'password';
      button.textContent = input.type === 'password' ? '👁' : '🙈';
      button.setAttribute('aria-label', input.type === 'password' ? 'Show password' : 'Hide password');
    });
  });

  if (window.TridentSocket) {
    TridentSocket.on('profile:updated', payload => {
      const current = window.TridentAuth?.getCurrentUser?.();
      if (current && String(payload.userId) === String(current.id)) load();
    });
  }

  load();
})();
