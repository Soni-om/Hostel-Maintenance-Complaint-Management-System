/**
 * HostelCare — Frontend User Profile Management & Header Integration
 * Provides unified profile photo upload, preview, removal, and interactive header profile chip.
 */

(function () {
  let activeProfile = null;
  let selectedFile = null;

  const ProfileModule = {
    /**
     * Initializes header profile chip and registers modal handlers
     */
    init() {
      this.renderHeaderChip();
      this.ensureModalMarkup();
    },

    /**
     * Renders or updates the profile chip in the top navigation bar
     */
    renderHeaderChip() {
      const user = window.Auth?.getUser() || (typeof localStorage !== 'undefined' ? JSON.parse(localStorage.getItem(window.CONFIG?.USER_KEY || 'hostelcare_user') || 'null') : null);
      if (!user) return;
      activeProfile = user;

      const userDisplay = document.getElementById('user-display-name');
      if (!userDisplay) return;

      const parent = userDisplay.parentElement;
      if (!parent) return;

      // Check if chip already exists
      let chip = document.getElementById('header-user-profile');
      if (!chip) {
        chip = document.createElement('div');
        chip.id = 'header-user-profile';
        chip.className = 'header-profile-chip';
        chip.title = 'View Profile & Settings';
        chip.style.cssText = 'cursor: pointer; display: flex; align-items: center; gap: 8px; padding: 4px 12px; border-radius: 20px; background: #FFFFFF; border: 1px solid #E5E7EB; box-shadow: 0 1px 2px rgba(0,0,0,0.04); transition: all 0.2s ease;';
        chip.onmouseover = () => { chip.style.background = '#FCEDEC'; chip.style.borderColor = '#F8D2D0'; };
        chip.onmouseout = () => { chip.style.background = '#FFFFFF'; chip.style.borderColor = '#E5E7EB'; };
        chip.onclick = () => ProfileModule.openModal();

        parent.insertBefore(chip, userDisplay);
        chip.appendChild(userDisplay);
      }

      // Avatar element
      let avatarImg = document.getElementById('header-user-avatar');
      if (!avatarImg) {
        avatarImg = document.createElement('img');
        avatarImg.id = 'header-user-avatar';
        avatarImg.alt = user.name || 'User';
        avatarImg.style.cssText = 'width: 32px; height: 32px; border-radius: 50%; object-fit: cover; border: 2px solid #C92825;';
        chip.insertBefore(avatarImg, userDisplay);
      }

      // Meta subtitle (username or room/role)
      let metaSpan = document.getElementById('header-user-meta');
      if (!metaSpan) {
        metaSpan = document.createElement('span');
        metaSpan.id = 'header-user-meta';
        metaSpan.style.cssText = 'font-size: 0.6875rem; color: #64748B; font-weight: 500; display: block; line-height: 1;';
        userDisplay.parentElement.appendChild(metaSpan);
      }

      const avatarUrl = window.AvatarHelper ? window.AvatarHelper.resolveAvatarUrl(user, 60) : (user.profile_image_url || '');
      avatarImg.src = avatarUrl;
      if (window.AvatarHelper) {
        window.AvatarHelper.attachFallback(avatarImg, user, 60);
      }

      userDisplay.textContent = user.name || 'User';
      metaSpan.textContent = user.username ? `@${user.username}` : (user.role ? user.role.toUpperCase() : '');
    },

    /**
     * Injects the Profile Settings modal markup if missing from the page
     */
    ensureModalMarkup() {
      if (document.getElementById('modal-user-profile')) return;

      const modalHtml = `
      <div class="modal-overlay" id="modal-user-profile" style="display: none; position: fixed; inset: 0; background: rgba(15, 23, 42, 0.6); z-index: 9999; align-items: center; justify-content: center; backdrop-filter: blur(4px);">
        <div class="modal-card" style="background: #ffffff; border-radius: 14px; width: 100%; max-width: 520px; box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.2); overflow: hidden; margin: 1rem;">
          
          <div style="background: #F8FAFC; border-bottom: 1px solid #E2E8F0; padding: 1rem 1.5rem; display: flex; align-items: center; justify-content: space-between;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-size: 1.25rem;">👤</span>
              <h3 style="margin: 0; font-size: 1.125rem; font-weight: 700; color: #1E293B;">User Profile Settings</h3>
            </div>
            <button class="btn btn-secondary btn-sm" onclick="ProfileModule.closeModal()" style="border: none; background: transparent; font-size: 1.25rem; cursor: pointer; color: #64748B;">✕</button>
          </div>

          <div style="padding: 1.5rem;">
            <!-- Profile Overview Header -->
            <div style="display: flex; align-items: center; gap: 1.25rem; margin-bottom: 1.5rem; padding-bottom: 1.25rem; border-bottom: 1px solid #F1F5F9;">
              <div style="position: relative;">
                <img id="profile-modal-avatar" src="" alt="Avatar" style="width: 80px; height: 80px; border-radius: 50%; object-fit: cover; border: 3px solid #C92825; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);">
                <span id="profile-modal-role-badge" style="position: absolute; bottom: -4px; right: -4px; font-size: 0.625rem; font-weight: 700; text-transform: uppercase; padding: 2px 6px; border-radius: 10px; background: #C92825; color: #fff;">ROLE</span>
              </div>
              <div style="flex: 1; min-width: 0;">
                <h4 id="profile-modal-name" style="margin: 0 0 2px; font-size: 1.125rem; font-weight: 700; color: #0F172A; word-break: break-word;">Full Name</h4>
                <div id="profile-modal-username" style="font-size: 0.8125rem; color: #64748B; font-weight: 600; margin-bottom: 4px;">@username</div>
                <div id="profile-modal-email" style="font-size: 0.8125rem; color: #475569; word-break: break-all;">email@hostelcare.edu</div>
              </div>
            </div>

            <!-- Profile Details Grid -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; background: #F8FAFC; padding: 0.875rem; border-radius: 8px; margin-bottom: 1.5rem; border: 1px solid #EDF2F7;">
              <div>
                <span style="font-size: 0.6875rem; color: #64748B; font-weight: 600; text-transform: uppercase;">Hostel Block</span>
                <div id="profile-modal-block" style="font-size: 0.875rem; font-weight: 600; color: #1E293B;">N/A</div>
              </div>
              <div>
                <span id="profile-modal-field2-label" style="font-size: 0.6875rem; color: #64748B; font-weight: 600; text-transform: uppercase;">Room / Designation</span>
                <div id="profile-modal-field2-val" style="font-size: 0.875rem; font-weight: 600; color: #1E293B;">N/A</div>
              </div>
            </div>

            <!-- Photo Management Section -->
            <div style="border: 1px dashed #CBD5E1; border-radius: 10px; padding: 1.25rem; background: #FAFAFA; text-align: center;">
              <h5 style="margin: 0 0 0.5rem; font-size: 0.875rem; font-weight: 600; color: #334155;">Change Profile Photo</h5>
              <p style="margin: 0 0 1rem; font-size: 0.75rem; color: #64748B;">Upload JPG, PNG, or WEBP (Max 2 MB). Photos are securely cropped & optimized in Cloudinary.</p>
              
              <input type="file" id="profile-file-input" accept="image/jpeg,image/png,image/webp" style="display: none;" onchange="ProfileModule.onFileSelected(event)">
              
              <div style="display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap;">
                <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('profile-file-input').click()">
                  📁 Choose Photo
                </button>
                <button type="button" id="btn-save-photo" class="btn btn-primary btn-sm" style="display: none;" onclick="ProfileModule.saveUploadedPhoto()">
                  ⬆️ Upload Photo
                </button>
                <button type="button" id="btn-remove-photo" class="btn btn-danger btn-sm" style="background: #EF4444; color: #fff; border: none;" onclick="ProfileModule.removePhoto()">
                  🗑️ Reset to Default Avatar
                </button>
              </div>

              <div id="profile-upload-status" style="margin-top: 0.75rem; font-size: 0.75rem; font-weight: 500; display: none;"></div>
            </div>
          </div>

          <div style="background: #F8FAFC; border-top: 1px solid #E2E8F0; padding: 0.75rem 1.5rem; display: flex; justify-content: flex-end;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="ProfileModule.closeModal()">Close</button>
          </div>
        </div>
      </div>
      `;

      document.body.insertAdjacentHTML('beforeend', modalHtml);
    },

    /**
     * Opens the profile modal and populates fresh profile details
     */
    async openModal() {
      this.ensureModalMarkup();
      const modal = document.getElementById('modal-user-profile');
      if (!modal) return;
      modal.style.display = 'flex';

      // Load user profile
      let user = activeProfile;
      try {
        if (window.Api) {
          const res = await window.Api.get('/users/profile');
          if (res && res.user) {
            user = res.user;
            activeProfile = user;
            if (window.Auth) window.Auth.setUser(user);
          }
        }
      } catch (err) {
        console.warn('Using cached profile details:', err.message);
      }

      this.populateModal(user);
    },

    /**
     * Populates modal DOM fields from user object
     */
    populateModal(user) {
      if (!user) return;
      const avatarImg = document.getElementById('profile-modal-avatar');
      const nameEl = document.getElementById('profile-modal-name');
      const usernameEl = document.getElementById('profile-modal-username');
      const emailEl = document.getElementById('profile-modal-email');
      const roleBadge = document.getElementById('profile-modal-role-badge');
      const blockEl = document.getElementById('profile-modal-block');
      const field2Label = document.getElementById('profile-modal-field2-label');
      const field2Val = document.getElementById('profile-modal-field2-val');
      const removeBtn = document.getElementById('btn-remove-photo');
      const saveBtn = document.getElementById('btn-save-photo');
      const statusEl = document.getElementById('profile-upload-status');

      if (saveBtn) saveBtn.style.display = 'none';
      if (statusEl) statusEl.style.display = 'none';

      const avatarUrl = window.AvatarHelper ? window.AvatarHelper.resolveAvatarUrl(user, 120) : (user.profile_image_url || '');
      if (avatarImg) {
        avatarImg.src = avatarUrl;
        if (window.AvatarHelper) window.AvatarHelper.attachFallback(avatarImg, user, 120);
      }

      if (nameEl) nameEl.textContent = user.name || 'User';
      if (usernameEl) usernameEl.textContent = user.username ? `@${user.username}` : 'No username';
      if (emailEl) emailEl.textContent = user.email || 'N/A';
      if (roleBadge) {
        roleBadge.textContent = (user.role || 'user').toUpperCase();
        if (user.role === 'staff') roleBadge.style.background = '#065F46';
        else if (user.role === 'admin') roleBadge.style.background = '#3730A3';
        else roleBadge.style.background = '#1E40AF';
      }

      if (blockEl) blockEl.textContent = user.hostel_block || 'N/A';

      if (field2Label && field2Val) {
        if (user.role === 'student') {
          field2Label.textContent = 'Room Number';
          field2Val.textContent = user.room_number || 'Unassigned';
        } else if (user.role === 'staff') {
          field2Label.textContent = 'Staff Designation';
          field2Val.textContent = user.staff_designation || 'Staff Technician';
        } else {
          field2Label.textContent = 'Governance Level';
          field2Val.textContent = 'System Administrator';
        }
      }

      // Hide or show remove photo button if custom photo exists
      if (removeBtn) {
        removeBtn.style.display = user.profile_image_url ? 'inline-block' : 'none';
      }
    },

    /**
     * File input change handler for photo preview
     */
    onFileSelected(e) {
      const file = e.target.files && e.target.files[0];
      if (!file) return;

      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        if (window.Utils) window.Utils.showToast('Please select a valid image file (JPG, PNG, or WEBP).', 'danger');
        return;
      }

      if (file.size > 2 * 1024 * 1024) {
        if (window.Utils) window.Utils.showToast('Image size cannot exceed 2 MB.', 'danger');
        return;
      }

      selectedFile = file;
      const reader = new FileReader();
      reader.onload = (event) => {
        const avatarImg = document.getElementById('profile-modal-avatar');
        if (avatarImg) avatarImg.src = event.target.result;
        const saveBtn = document.getElementById('btn-save-photo');
        if (saveBtn) saveBtn.style.display = 'inline-block';
      };
      reader.readAsDataURL(file);
    },

    /**
     * Uploads the selected photo to Cloudinary via backend API
     */
    async saveUploadedPhoto() {
      if (!selectedFile) return;
      const saveBtn = document.getElementById('btn-save-photo');
      const statusEl = document.getElementById('profile-upload-status');

      try {
        if (saveBtn) {
          saveBtn.disabled = true;
          saveBtn.textContent = 'Uploading...';
        }
        if (statusEl) {
          statusEl.style.display = 'block';
          statusEl.style.color = '#1E40AF';
          statusEl.textContent = 'Uploading to Cloudinary...';
        }

        const formData = new FormData();
        formData.append('photo', selectedFile);

        const token = window.Auth?.getToken() || (window.Api ? window.Api.getToken() : '');
        const origin = window.CONFIG?.API_BASE_URL || '/api/v1';

        const response = await fetch(`${origin}/users/profile/photo`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`
          },
          body: formData
        });

        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to upload profile photo.');
        }

        if (window.Utils) window.Utils.showToast('Profile photo updated successfully!', 'success');
        if (statusEl) {
          statusEl.style.color = '#16A34A';
          statusEl.textContent = '✓ Saved successfully!';
        }

        selectedFile = null;
        if (saveBtn) saveBtn.style.display = 'none';

        if (data.user) {
          activeProfile = data.user;
          if (window.Auth) window.Auth.setUser(data.user);
        }

        this.populateModal(activeProfile);
        this.renderHeaderChip();
      } catch (err) {
        console.error('Profile photo upload error:', err);
        if (statusEl) {
          statusEl.style.color = '#DC2626';
          statusEl.textContent = err.message || 'Upload failed.';
        }
        if (window.Utils) window.Utils.showToast(err.message || 'Upload failed.', 'danger');
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = '⬆️ Upload Photo';
        }
      }
    },

    /**
     * Removes the custom profile photo and restores default SVG avatar
     */
    async removePhoto() {
      if (!confirm('Are you sure you want to remove your custom photo and restore the default avatar?')) return;
      const removeBtn = document.getElementById('btn-remove-photo');
      const statusEl = document.getElementById('profile-upload-status');

      try {
        if (removeBtn) {
          removeBtn.disabled = true;
          removeBtn.textContent = 'Removing...';
        }

        const token = window.Auth?.getToken() || (window.Api ? window.Api.getToken() : '');
        const origin = window.CONFIG?.API_BASE_URL || '/api/v1';

        const response = await fetch(`${origin}/users/profile/photo`, {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        const data = await response.json();
        if (!response.ok || !data.success) {
          throw new Error(data.message || 'Failed to remove profile photo.');
        }

        if (window.Utils) window.Utils.showToast('Profile photo reset to default avatar.', 'success');
        if (data.user) {
          activeProfile = data.user;
          if (window.Auth) window.Auth.setUser(data.user);
        }

        this.populateModal(activeProfile);
        this.renderHeaderChip();
      } catch (err) {
        console.error('Delete photo error:', err);
        if (window.Utils) window.Utils.showToast(err.message || 'Failed to remove photo.', 'danger');
      } finally {
        if (removeBtn) {
          removeBtn.disabled = false;
          removeBtn.textContent = '🗑️ Reset to Default Avatar';
        }
      }
    },

    /**
     * Closes the profile settings modal
     */
    closeModal() {
      const modal = document.getElementById('modal-user-profile');
      if (modal) modal.style.display = 'none';
      selectedFile = null;
      const fileInput = document.getElementById('profile-file-input');
      if (fileInput) fileInput.value = '';
    }
  };

  window.ProfileModule = ProfileModule;
  window.openProfileModal = () => ProfileModule.openModal();
  window.closeProfileModal = () => ProfileModule.closeModal();

  document.addEventListener('DOMContentLoaded', () => {
    ProfileModule.init();
  });
})();
