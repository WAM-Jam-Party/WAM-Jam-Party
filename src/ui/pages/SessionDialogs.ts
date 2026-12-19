import { ApiClient, ApiError } from '../../auth/ApiClient.ts';

/**
 * Dialogs acting on one of the user's sessions, shared by the pages that list them: the projects
 * page and the session browser. Each fills a modal the page owns and shows.
 */

export interface CollaboratorInfo {
    id: string;
    username: string;
    granted_at: string;
}

/** A shown modal: the element to fill, and how to close it */
export interface DialogTarget {
    content: HTMLElement;
    close: () => void;
}

/** Invite a user, by username, to a session. The outcome is shown in the dialog. */
export function showInviteDialog({ content, close }: DialogTarget, api: ApiClient, sessionId: string): void {
    content.innerHTML = `
        <h2 class="wj-modal-title">Invite Collaborator</h2>
        <div class="wj-form-group">
            <label class="wj-label" for="wj-invite-username">Username</label>
            <input class="wj-input" type="text" id="wj-invite-username" placeholder="Enter username" />
        </div>
        <div class="wj-error" id="wj-invite-error"></div>
        <div class="wj-modal-actions">
            <button class="wj-btn wj-btn-secondary" id="wj-invite-cancel">Cancel</button>
            <button class="wj-btn wj-btn-primary" id="wj-invite-submit">Invite</button>
        </div>
    `;
    const usernameInput = content.querySelector('#wj-invite-username') as HTMLInputElement;
    const errorEl = content.querySelector('#wj-invite-error') as HTMLElement;
    usernameInput.focus();
    content.querySelector('#wj-invite-cancel')?.addEventListener('click', close);
    content.querySelector('#wj-invite-submit')?.addEventListener('click', async () => {
        const username = usernameInput.value.trim();
        if (!username) {
            usernameInput.focus();
            return;
        }
        try {
            await api.request('POST', `/sessions/${sessionId}/invite`, { username });
            content.innerHTML = `
                <h2 class="wj-modal-title">Invite Collaborator</h2>
                <p class="wj-modal-text">Invitation sent to <strong>${escapeHtml(username)}</strong>.</p>
                <div class="wj-modal-actions"><button class="wj-btn wj-btn-secondary" id="wj-invite-close">Close</button></div>
            `;
            content.querySelector('#wj-invite-close')?.addEventListener('click', close);
        } catch (e) {
            errorEl.textContent = e instanceof ApiError ? e.message : 'Failed to send invitation';
            errorEl.classList.add('wj-visible');
        }
    });
}

/** List the collaborators of a session, with a way to remove each */
export async function showCollaboratorsDialog(target: DialogTarget, api: ApiClient, sessionId: string): Promise<void> {
    const { content, close } = target;
    content.innerHTML = `
        <h2 class="wj-modal-title">Collaborators</h2>
        <div id="wj-collaborators-list"><div class="wj-empty-state">Loading...</div></div>
        <div class="wj-modal-actions"><button class="wj-btn wj-btn-secondary" id="wj-collaborators-close">Close</button></div>
    `;
    content.querySelector('#wj-collaborators-close')?.addEventListener('click', close);
    const list = content.querySelector('#wj-collaborators-list') as HTMLElement;

    try {
        const data = await api.request<{ collaborators: CollaboratorInfo[] }>('GET', `/sessions/${sessionId}/collaborators`);
        if (data.collaborators.length === 0) {
            list.innerHTML = '<div class="wj-empty-state">No collaborators yet.</div>';
            return;
        }
        list.innerHTML = data.collaborators.map(collaborator => `
            <div class="wj-collab-item" data-user-id="${escapeHtml(collaborator.id)}">
                <div>
                    <div class="wj-collab-name">${escapeHtml(collaborator.username)}</div>
                    <div class="wj-collab-date">Added ${new Date(collaborator.granted_at).toLocaleString()}</div>
                </div>
                <button class="wj-collab-remove" data-user-id="${escapeHtml(collaborator.id)}">Remove</button>
            </div>
        `).join('');
        list.querySelectorAll('.wj-collab-remove').forEach(button => {
            button.addEventListener('click', async () => {
                const userId = (button as HTMLElement).dataset.userId;
                if (!userId || !confirm('Remove this collaborator?')) return;
                try {
                    await api.request('DELETE', `/sessions/${sessionId}/collaborators`, { userId });
                    await showCollaboratorsDialog(target, api, sessionId);
                } catch (e) {
                    alert(e instanceof ApiError ? e.message : 'Failed to remove collaborator');
                }
            });
        });
    } catch (e) {
        list.innerHTML = `<div class="wj-empty-state">${escapeHtml(e instanceof ApiError ? e.message : 'Failed to load collaborators')}</div>`;
    }
}

/**
 * Show who directs the cameras of a session, and let the owner designate another user or nobody.
 * The director is picked from a list: the owner, the collaborators they invited and the signed-in
 * users connected to the session now (the server decides who is in it, see directorCandidates in
 * server-config/routes/sessions.js). The director keeps what a musician may do and also controls the
 * cameras (see server-config/roles.js).
 */
export async function showDirectorDialog(target: DialogTarget, api: ApiClient, sessionId: string, onChange?: () => void): Promise<void> {
    const { content, close } = target;
    content.innerHTML = `
        <h2 class="wj-modal-title">Director</h2>
        <p class="wj-modal-text" id="wj-director-current">Loading...</p>
        <div class="wj-form-group">
            <label class="wj-label" for="wj-director-choice">Designate a director</label>
            <select class="wj-input" id="wj-director-choice" disabled></select>
        </div>
        <div class="wj-error" id="wj-director-error"></div>
        <div class="wj-modal-actions">
            <button class="wj-btn wj-btn-secondary" id="wj-director-close">Close</button>
            <button class="wj-btn wj-btn-secondary" id="wj-director-remove">Remove director</button>
            <button class="wj-btn wj-btn-primary" id="wj-director-submit" disabled>Designate</button>
        </div>
    `;
    const current = content.querySelector('#wj-director-current') as HTMLElement;
    const choice = content.querySelector('#wj-director-choice') as HTMLSelectElement;
    const errorEl = content.querySelector('#wj-director-error') as HTMLElement;
    const removeButton = content.querySelector('#wj-director-remove') as HTMLButtonElement;
    const submitButton = content.querySelector('#wj-director-submit') as HTMLButtonElement;
    let director: DirectorInfo | null = null;

    const show = (state: DirectorState) => {
        director = state.director;
        current.innerHTML = director
            ? `Current director: <strong>${escapeHtml(director.username)}</strong>`
            : 'No director: nobody controls the cameras.';
        removeButton.disabled = !director;
        choice.replaceChildren(
            new Option('Choose a participant', ''),
            ...state.candidates.map(candidate => new Option(candidateLabel(candidate), candidate.username)),
        );
        choice.value = director?.username ?? '';
        choice.disabled = state.candidates.length === 0;
        updateSubmit();
    };
    const updateSubmit = () => {
        submitButton.disabled = !choice.value || choice.value === director?.username;
    };
    const load = () => api.request<DirectorState>('GET', `/sessions/${sessionId}/director`);
    const fail = (e: unknown, fallback: string) => {
        errorEl.textContent = e instanceof ApiError ? e.message : fallback;
        errorEl.classList.add('wj-visible');
    };
    const change = async (request: Promise<unknown>, fallback: string) => {
        errorEl.classList.remove('wj-visible');
        try {
            await request;
            show(await load());
            onChange?.();
        } catch (e) {
            fail(e, fallback);
        }
    };

    choice.addEventListener('change', updateSubmit);
    content.querySelector('#wj-director-close')?.addEventListener('click', close);
    removeButton.addEventListener('click', () => {
        void change(api.request('DELETE', `/sessions/${sessionId}/director`), 'Failed to remove the director');
    });
    submitButton.addEventListener('click', () => {
        const username = choice.value;
        if (!username) return;
        void change(api.request('PUT', `/sessions/${sessionId}/director`, { username }), 'Failed to designate the director');
    });

    try {
        show(await load());
        choice.focus();
    } catch (e) {
        current.textContent = '';
        fail(e, 'Failed to load the director');
    }
}

/** How a candidate is named in the list: their username and why they are in it */
function candidateLabel({ username, owner, collaborator, connected }: DirectorCandidate): string {
    const why = [owner && 'owner', collaborator && 'collaborator', connected && 'in the session'].filter(Boolean);
    return why.length ? `${username} (${why.join(', ')})` : username;
}

export interface DirectorInfo {
    id: string;
    username: string;
}

/** A user the owner can designate as director, and why they can */
export interface DirectorCandidate extends DirectorInfo {
    owner: boolean;
    collaborator: boolean;
    connected: boolean;
}

interface DirectorState {
    director: DirectorInfo | null;
    candidates: DirectorCandidate[];
}

function escapeHtml(str: string): string {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}
