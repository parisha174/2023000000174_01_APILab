const API_URL = "https://jsonplaceholder.typicode.com/posts";

const postsGrid = document.getElementById("posts-grid");
const postCountEl = document.getElementById("post-count");
const resetDataBtn = document.getElementById("reset-data-btn");
const emptyStateEl = document.getElementById("empty-state");
const emptyTextEl = document.getElementById("empty-text");
const resetFilterBtn = document.getElementById("reset-filter-btn");
const toastEl = document.getElementById("toast");
const toastTextEl = document.getElementById("toast-text");
const toastUndoBtn = document.getElementById("toast-undo");

const headerControls = document.querySelector(".header-controls");
const searchWrap = document.getElementById("search-wrap");
const searchToggle = document.getElementById("search-toggle");
const searchInput = document.getElementById("search-input");
const searchClear = document.getElementById("search-clear");

const tabGroup = document.getElementById("tab-group");
const tabPill = document.getElementById("tab-pill");
const tabButtons = Array.from(tabGroup.querySelectorAll(".tab-btn"));

const themeToggle = document.getElementById("theme-toggle");
const toggleTrack = themeToggle.querySelector(".toggle-track");
const toggleThumb = themeToggle.querySelector(".toggle-thumb");
const toggleSun = themeToggle.querySelector(".toggle-sun");
const toggleMoon = themeToggle.querySelector(".toggle-moon");

const STORAGE_KEY = "post_dashboard_state_v1";

function loadSavedState() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return { edited: {}, deleted: [], saved: [], theme: "light" };
        const parsed = JSON.parse(raw);
        return {
            edited: parsed.edited && typeof parsed.edited === "object" ? parsed.edited : {},
            deleted: Array.isArray(parsed.deleted) ? parsed.deleted : [],
            saved: Array.isArray(parsed.saved) ? parsed.saved : [],
            theme: parsed.theme === "dark" ? "dark" : "light",
        };
    } catch {
        return { edited: {}, deleted: [], saved: [], theme: "light" };
    }
}

const persisted = loadSavedState();

let allPosts = [];
let rawApiPosts = [];
const editedTitles = new Map(
    Object.entries(persisted.edited).map(([id, title]) => [Number(id), title])
);
const deletedIds = new Set(persisted.deleted.map(Number));
const savedIds = new Set(persisted.saved.map(Number));
let activeFilter = "all";
let searchQuery = "";
let toastTimer = null;
let searchDebounceTimer = null;
let resetConfirmTimer = null;
const undoStack = [];

function updateResetButtonVisibility() {
    const hasChanges = editedTitles.size > 0 || deletedIds.size > 0 || savedIds.size > 0;
    resetDataBtn.hidden = !hasChanges;
}

function persistState() {
    updateResetButtonVisibility();
    try {
        const payload = {
            edited: Object.fromEntries(editedTitles.entries()),
            deleted: Array.from(deletedIds),
            saved: Array.from(savedIds),
            theme: document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light",
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
        // Ignore storage quota / private mode issues
    }
}

function applyTheme(theme) {
    if (theme === "dark") {
        document.documentElement.setAttribute("data-theme", "dark");
        themeToggle.classList.add("is-on");
        themeToggle.setAttribute("aria-checked", "true");
    } else {
        document.documentElement.removeAttribute("data-theme");
        themeToggle.classList.remove("is-on");
        themeToggle.setAttribute("aria-checked", "false");
    }
}

applyTheme(persisted.theme);
updateResetButtonVisibility();

function showToast(message, options = {}) {
    const { isError = false, undo = false } = options;
    toastTextEl.textContent = message;
    toastUndoBtn.hidden = !undo;
    toastEl.className = isError ? "toast is-visible is-error" : "toast is-visible";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toastEl.classList.remove("is-visible");
    }, undo ? 5500 : 2800);
}

function updateCountPill(visibleCount) {
    if (activeFilter === "all" && !searchQuery) {
        postCountEl.textContent = `${allPosts.length} ${allPosts.length === 1 ? "post" : "posts"}`;
    } else {
        postCountEl.textContent = `${visibleCount} of ${allPosts.length}`;
    }
}

// --- Skeleton Handoff (#5) ---
function showSkeletons(count = 6) {
    postsGrid.innerHTML = "";
    for (let i = 0; i < count; i++) {
        const skel = document.createElement("div");
        skel.className = "skeleton-card";
        skel.setAttribute("aria-hidden", "true");
        skel.innerHTML = `
            <div>
                <div class="skel-line skel-num"></div>
                <div class="skel-line skel-title"></div>
                <div class="skel-line skel-body-1"></div>
                <div class="skel-line skel-body-2"></div>
                <div class="skel-line skel-body-3"></div>
            </div>
            <div class="skel-actions">
                <div class="skel-line skel-btn"></div>
                <div class="skel-line skel-btn"></div>
            </div>
        `;
        postsGrid.appendChild(skel);
    }
}

// --- 1. Fetch & Display (GET) ---
async function fetchPosts() {
    showSkeletons(6);
    try {
        const response = await fetch(API_URL);
        if (!response.ok) {
            throw new Error(`Could not load posts (HTTP ${response.status})`);
        }
        const fetched = await response.json();
        rawApiPosts = fetched.map((post) => ({ ...post }));
        allPosts = fetched
            .filter((post) => !deletedIds.has(post.id))
            .map((post) => ({
                ...post,
                title: editedTitles.has(post.id) ? editedTitles.get(post.id) : post.title,
            }));
        renderVisiblePosts(true);
    } catch (error) {
        postsGrid.innerHTML = "";
        postCountEl.textContent = "0 posts";
        emptyTextEl.textContent = error.message;
        emptyStateEl.hidden = false;
        showToast(error.message, { isError: true });
    }
}

function getFilteredPosts() {
    const q = searchQuery.trim().toLowerCase();
    return allPosts.filter((post) => {
        if (activeFilter === "edited" && !editedTitles.has(post.id)) return false;
        if (activeFilter === "saved" && !savedIds.has(post.id)) return false;
        if (q && !post.title.toLowerCase().includes(q) && !post.body.toLowerCase().includes(q)) {
            return false;
        }
        return true;
    });
}

function renderVisiblePosts(animateFirstBatch = false) {
    const list = getFilteredPosts();
    postsGrid.innerHTML = "";
    updateCountPill(list.length);

    if (list.length === 0) {
        if (searchQuery) {
            emptyTextEl.textContent = `No posts found for "${searchQuery}".`;
            resetFilterBtn.textContent = "Show all posts";
        } else if (activeFilter === "edited") {
            emptyTextEl.textContent = "No edited posts yet. Click Edit on any card.";
            resetFilterBtn.textContent = "Show all posts";
        } else if (activeFilter === "saved") {
            emptyTextEl.textContent = "No saved posts yet. Tap the heart on any card.";
            resetFilterBtn.textContent = "Show all posts";
        } else {
            emptyTextEl.textContent = "All posts have been removed.";
            resetFilterBtn.textContent = "Restore all posts";
        }
        emptyStateEl.hidden = false;
        return;
    }

    emptyStateEl.hidden = true;
    const fragment = document.createDocumentFragment();
    list.forEach((post, index) => {
        const card = createPostCard(post);
        if (animateFirstBatch && index < 9) {
            card.classList.add("handoff-in");
            card.style.animationDelay = `${index * 28}ms`;
            card.addEventListener(
                "animationend",
                () => {
                    card.classList.remove("handoff-in");
                    card.style.animationDelay = "";
                },
                { once: true }
            );
        }
        fragment.appendChild(card);
    });
    postsGrid.appendChild(fragment);
}

// Safe text highlight helper for search queries
function setHighlightedText(el, text, query) {
    el.textContent = "";
    const q = query.trim();
    if (!q) {
        el.textContent = text;
        return;
    }
    const lowerText = text.toLowerCase();
    const lowerQ = q.toLowerCase();
    let idx = 0;
    let found = lowerText.indexOf(lowerQ, idx);
    while (found !== -1) {
        if (found > idx) {
            el.appendChild(document.createTextNode(text.slice(idx, found)));
        }
        const mark = document.createElement("mark");
        mark.className = "match";
        mark.textContent = text.slice(found, found + q.length);
        el.appendChild(mark);
        idx = found + q.length;
        found = lowerText.indexOf(lowerQ, idx);
    }
    if (idx < text.length) {
        el.appendChild(document.createTextNode(text.slice(idx)));
    }
}

// Viewport-scoped FLIP capture (avoids forcing layout on ~90 offscreen content-visibility:auto cards)
function captureCardPositions(excludeEl = null) {
    const map = new Map();
    const vh = window.innerHeight;
    const cards = postsGrid.querySelectorAll(".post-card:not(.is-removing)");
    let sawVisible = false;

    for (let i = 0; i < cards.length; i++) {
        const el = cards[i];
        if (el === excludeEl) continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom < -350) continue;
        if (rect.top > vh + 350) {
            if (sawVisible) break;
            continue;
        }
        sawVisible = true;
        map.set(el.dataset.postId, {
            left: rect.left,
            top: rect.top + window.scrollY,
        });
    }
    return map;
}

function animateCardReflow(beforePositions, direction = "delete") {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const vh = window.innerHeight;

    postsGrid.querySelectorAll(".post-card").forEach((el) => {
        const prev = beforePositions.get(el.dataset.postId);
        if (!prev) return;
        const nextRect = el.getBoundingClientRect();
        // Only animate cards near/inside the viewport for 60fps smoothness
        if (nextRect.bottom < -300 || nextRect.top > vh + 300) return;

        const nextTop = nextRect.top + window.scrollY;
        const dx = prev.left - nextRect.left;
        const dy = prev.top - nextTop;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

        // Cancel any in-flight reflow animation cleanly before starting a new one
        el.getAnimations().forEach((anim) => anim.cancel());

        const wrappedAcrossRows = Math.abs(dy) > 40 && Math.abs(dx) > 40;
        if (wrappedAcrossRows) {
            // Card wrapped from another row's opposite edge: glide gently from its new edge
            // instead of flying diagonally across the screen from the bottom-left
            const edgeOffset = direction === "delete" ? 34 : -34;
            el.animate(
                [
                    { transform: `translateX(${edgeOffset}px) scale(0.96)`, opacity: 0.2 },
                    { transform: "translateX(0) scale(1)", opacity: 1 },
                ],
                {
                    duration: 380,
                    easing: "cubic-bezier(0.22, 1.18, 0.36, 1)",
                }
            );
        } else {
            // Same-row horizontal glide (or single-column vertical slide)
            el.animate(
                [
                    { transform: `translate(${dx}px, ${dy}px)` },
                    { transform: "translate(0, 0)" },
                ],
                {
                    duration: 420,
                    easing: "cubic-bezier(0.22, 1.16, 0.36, 1)",
                }
            );
        }
    });
}

// --- Delegated Card Hover Sheen & Magnetic Buttons (2 listeners total instead of 300; mouse-only) ---
let activeMagneticBtn = null;

function resetMagneticBtn(btn) {
    if (!btn) return;
    btn.style.transform = "";
    const label = btn.querySelector(".btn-label");
    if (label) label.style.transform = "";
}

postsGrid.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;

    const card = e.target.closest(".post-card");
    if (card && !card.classList.contains("is-removing")) {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        card.style.setProperty("--my", `${e.clientY - rect.top}px`);
    }

    const btn = e.target.closest(".btn");
    if (activeMagneticBtn && activeMagneticBtn !== btn) {
        resetMagneticBtn(activeMagneticBtn);
        activeMagneticBtn = null;
    }

    if (btn && !btn.disabled) {
        activeMagneticBtn = btn;
        const rect = btn.getBoundingClientRect();
        const dx = e.clientX - (rect.left + rect.width / 2);
        const dy = e.clientY - (rect.top + rect.height / 2);
        btn.style.transform = `translate(${(dx * 0.16).toFixed(1)}px, ${(dy * 0.22).toFixed(1)}px)`;
        const label = btn.querySelector(".btn-label");
        if (label) {
            label.style.transform = `translate(${(dx * 0.12).toFixed(1)}px, ${(dy * 0.14).toFixed(1)}px)`;
        }
    }
});

postsGrid.addEventListener("pointerout", (e) => {
    if (activeMagneticBtn && (!e.relatedTarget || !activeMagneticBtn.contains(e.relatedTarget))) {
        resetMagneticBtn(activeMagneticBtn);
        activeMagneticBtn = null;
    }
});

function createPostCard(post) {
    const card = document.createElement("article");
    card.className = "post-card";
    if (editedTitles.has(post.id)) card.classList.add("is-edited");
    card.dataset.postId = post.id;

    const clipId = `heart-clip-${post.id}`;
    const isLiked = savedIds.has(post.id);

    card.innerHTML = `
        <div class="card-content">
            <div class="card-top">
                <div class="card-meta">
                    <span class="post-num">#${post.id}</span>
                    <span class="edited-tag">Edited</span>
                </div>
                <button type="button" class="heart-btn${isLiked ? " is-liked" : ""}" aria-label="Save post #${post.id}" aria-pressed="${isLiked}">
                    <svg class="heart-svg" viewBox="0 0 24 24">
                        <defs>
                            <clipPath id="${clipId}">
                                <path d="M12 20.4c-.3 0-.6-.1-.8-.3C6.2 15.8 3 12.7 3 8.9 3 6.1 5.2 4 7.9 4c1.6 0 3.1.8 4.1 2.1C13 4.8 14.5 4 16.1 4 18.8 4 21 6.1 21 8.9c0 3.8-3.2 6.9-8.2 11.2-.2.2-.5.3-.8.3z"/>
                            </clipPath>
                        </defs>
                        <g clip-path="url(#${clipId})">
                            <path class="heart-liquid" fill="#f43f5e" d="M-2 3 Q6 0 12 3 T26 3 L26 24 L-2 24 Z"/>
                        </g>
                        <path class="heart-outline" d="M12 20.4c-.3 0-.6-.1-.8-.3C6.2 15.8 3 12.7 3 8.9 3 6.1 5.2 4 7.9 4c1.6 0 3.1.8 4.1 2.1C13 4.8 14.5 4 16.1 4 18.8 4 21 6.1 21 8.9c0 3.8-3.2 6.9-8.2 11.2-.2.2-.5.3-.8.3z"/>
                    </svg>
                </button>
            </div>
            <h2 class="post-title"></h2>
            <p class="post-body"></p>
        </div>
        <div class="card-actions">
            <button type="button" class="btn btn-edit">
                <span class="btn-progress" aria-hidden="true"></span>
                <span class="btn-label">Edit</span>
            </button>
            <button type="button" class="btn btn-delete">
                <span class="btn-progress" aria-hidden="true"></span>
                <span class="btn-label">Delete</span>
            </button>
        </div>
    `;

    const titleEl = card.querySelector(".post-title");
    const bodyEl = card.querySelector(".post-body");
    const heartBtn = card.querySelector(".heart-btn");
    const editBtn = card.querySelector(".btn-edit");
    const deleteBtn = card.querySelector(".btn-delete");

    setHighlightedText(titleEl, post.title, searchQuery);
    setHighlightedText(bodyEl, post.body, searchQuery);

    heartBtn.addEventListener("click", () => {
        if (savedIds.has(post.id)) {
            savedIds.delete(post.id);
            heartBtn.classList.remove("is-liked");
            heartBtn.setAttribute("aria-pressed", "false");
            persistState();
            if (activeFilter === "saved") renderVisiblePosts();
        } else {
            savedIds.add(post.id);
            heartBtn.classList.add("is-liked");
            heartBtn.setAttribute("aria-pressed", "true");
            persistState();
        }
    });

    editBtn.addEventListener("click", () => handleEditPost(post, titleEl, card, editBtn));
    deleteBtn.addEventListener("click", () => handleDeletePost(post.id, card, deleteBtn));

    return card;
}

// Smooth continuous water-fill progress bar (0% -> ~85% while loading, glides smoothly to 100% on completion)
function startButtonWaterFill(btn) {
    const bar = btn.querySelector(".btn-progress");
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let fillAnim = null;

    btn.classList.add("is-busy");
    if (bar && !reduced) {
        bar.getAnimations().forEach((a) => a.cancel());
        fillAnim = bar.animate(
            [
                { transform: "scaleX(0)" },
                { transform: "scaleX(0.84)" },
            ],
            {
                duration: 750,
                easing: "cubic-bezier(0.16, 1, 0.3, 1)",
                fill: "forwards",
            }
        );
    } else if (bar) {
        bar.style.transform = "scaleX(1)";
    }

    function finish() {
        if (!bar || reduced) return Promise.resolve();
        // Sample exact current scaleX so completion glides seamlessly with zero jump
        const computed = getComputedStyle(bar).transform;
        let currentScale = 0.2;
        if (computed && computed !== "none") {
            const match = computed.match(/matrix\(([^,]+)/);
            if (match) currentScale = Math.max(0, Math.min(1, parseFloat(match[1]) || 0.2));
        }
        if (fillAnim) fillAnim.cancel();
        const remainingDuration = Math.max(140, Math.round((1 - currentScale) * 280));
        const endAnim = bar.animate(
            [
                { transform: `scaleX(${currentScale.toFixed(4)})` },
                { transform: "scaleX(1)" },
            ],
            {
                duration: remainingDuration,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                fill: "forwards",
            }
        );
        return endAnim.finished.catch(() => {});
    }

    function reset() {
        btn.classList.remove("is-busy");
        if (bar) {
            bar.getAnimations().forEach((a) => a.cancel());
            bar.style.transform = "";
        }
    }

    return { finish, reset };
}

// --- 2. Update Record (Edit via browser prompt() + PUT) ---
async function handleEditPost(post, titleEl, cardEl, editBtn) {
    const newTitle = prompt("Enter a new title for this post:", titleEl.textContent);
    if (newTitle === null) return;

    const trimmed = newTitle.trim();
    if (!trimmed) {
        showToast("Title cannot be empty.", { isError: true });
        return;
    }

    const labelEl = editBtn.querySelector(".btn-label");
    editBtn.disabled = true;
    resetMagneticBtn(editBtn);
    labelEl.textContent = "Saving...";
    const waterFill = startButtonWaterFill(editBtn);

    try {
        const response = await fetch(`${API_URL}/${post.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json; charset=UTF-8" },
            body: JSON.stringify({
                id: post.id,
                title: trimmed,
                body: post.body,
                userId: post.userId,
            }),
        });

        if (!response.ok) {
            throw new Error(`Could not update post #${post.id} (HTTP ${response.status})`);
        }

        const updatedPost = await response.json();
        await waterFill.finish();

        setHighlightedText(titleEl, updatedPost.title, searchQuery);
        post.title = updatedPost.title;
        editedTitles.set(post.id, updatedPost.title);
        persistState();
        cardEl.classList.add("is-edited", "just-updated");
        setTimeout(() => cardEl.classList.remove("just-updated"), 900);

        editBtn.classList.add("is-saved");
        waterFill.reset();
        labelEl.textContent = "Saved";
        showToast(`Updated #${post.id}`);

        setTimeout(() => {
            editBtn.classList.remove("is-saved");
            editBtn.disabled = false;
            labelEl.textContent = "Edit";
        }, 420);
    } catch (error) {
        waterFill.reset();
        editBtn.disabled = false;
        labelEl.textContent = "Edit";
        showToast(error.message, { isError: true });
    }
}

// --- 3. Remove Record (DELETE + smooth water-fill + FLIP reflow + multi-step Undo stack) ---
async function handleDeletePost(postId, cardEl, deleteBtn) {
    const labelEl = deleteBtn.querySelector(".btn-label");
    deleteBtn.disabled = true;
    resetMagneticBtn(deleteBtn);
    labelEl.textContent = "Deleting...";
    const waterFill = startButtonWaterFill(deleteBtn);

    try {
        const response = await fetch(`${API_URL}/${postId}`, {
            method: "DELETE",
        });

        if (!response.ok) {
            throw new Error(`Could not delete post #${postId} (HTTP ${response.status})`);
        }

        await waterFill.finish();

        const removedPost = allPosts.find((p) => p.id === postId);
        if (removedPost) {
            undoStack.push({
                post: { ...removedPost },
                wasEdited: editedTitles.has(postId),
                editedTitle: editedTitles.get(postId),
                wasSaved: savedIds.has(postId),
            });
        }

        allPosts = allPosts.filter((p) => p.id !== postId);
        deletedIds.add(postId);
        editedTitles.delete(postId);
        savedIds.delete(postId);
        persistState();

        cardEl.classList.add("is-removing");
        showToast(`Deleted #${postId}`, { undo: undoStack.length > 0 });

        setTimeout(() => {
            const beforePositions = captureCardPositions(cardEl);
            cardEl.remove();
            animateCardReflow(beforePositions, "delete");
            const remaining = postsGrid.querySelectorAll(".post-card:not(.is-removing)").length;
            updateCountPill(remaining);
            if (remaining === 0) renderVisiblePosts();
        }, 240);
    } catch (error) {
        waterFill.reset();
        deleteBtn.disabled = false;
        labelEl.textContent = "Delete";
        showToast(error.message, { isError: true });
    }
}

toastUndoBtn.addEventListener("click", () => {
    const snap = undoStack.pop();
    if (!snap) return;

    deletedIds.delete(snap.post.id);
    if (snap.wasEdited && snap.editedTitle) {
        editedTitles.set(snap.post.id, snap.editedTitle);
    }
    if (snap.wasSaved) {
        savedIds.add(snap.post.id);
    }

    // Re-insert in original post ID order (safe across rapid consecutive deletes)
    if (!allPosts.some((p) => p.id === snap.post.id)) {
        const insertIdx = allPosts.findIndex((p) => p.id > snap.post.id);
        if (insertIdx === -1) {
            allPosts.push(snap.post);
        } else {
            allPosts.splice(insertIdx, 0, snap.post);
        }
    }
    persistState();

    const beforePositions = captureCardPositions();
    renderVisiblePosts();
    const restoredCard = postsGrid.querySelector(`[data-post-id="${snap.post.id}"]`);
    if (restoredCard) {
        restoredCard.classList.add("handoff-in");
        restoredCard.addEventListener(
            "animationend",
            () => restoredCard.classList.remove("handoff-in"),
            { once: true }
        );
    }
    animateCardReflow(beforePositions, "restore");

    if (undoStack.length > 0) {
        showToast(`Restored #${snap.post.id} (+${undoStack.length})`, { undo: true });
    } else {
        showToast(`Restored #${snap.post.id}`);
    }
});

function restoreAllOriginalPosts() {
    editedTitles.clear();
    deletedIds.clear();
    savedIds.clear();
    undoStack.length = 0;
    clearTimeout(resetConfirmTimer);
    resetDataBtn.classList.remove("is-confirming");
    resetDataBtn.textContent = "Reset";
    persistState();

    allPosts = rawApiPosts.map((p) => ({ ...p }));
    searchInput.value = "";
    searchQuery = "";
    setSearchOpen(false);
    if (currentTabIndex !== 0) {
        tabButtons[0].click();
    } else {
        renderVisiblePosts(true);
    }
    showToast("All posts restored");
}

// Two-step Reset confirmation prevents accidental wipes
resetDataBtn.addEventListener("click", () => {
    if (!resetDataBtn.classList.contains("is-confirming")) {
        resetDataBtn.classList.add("is-confirming");
        resetDataBtn.textContent = "Reset?";
        clearTimeout(resetConfirmTimer);
        resetConfirmTimer = setTimeout(() => {
            resetDataBtn.classList.remove("is-confirming");
            resetDataBtn.textContent = "Reset";
        }, 3200);
        return;
    }
    restoreAllOriginalPosts();
});

// --- 2-Edge Liquid Spring Pill Controller (leading edge leaps ahead, trailing edge stretches & catches up) ---
function createLiquidPill(pillEl, containerEl) {
    let left = 0, right = 0;
    let vLeft = 0, vRight = 0;
    let targetLeft = 0, targetRight = 0;
    let rafId = null;
    let lastTime = 0;
    let initialized = false;

    function measure(targetEl) {
        const cRect = containerEl.getBoundingClientRect();
        const tRect = targetEl.getBoundingClientRect();
        const borderLeft = containerEl.clientLeft || 0;
        return {
            l: tRect.left - cRect.left - borderLeft,
            r: tRect.right - cRect.left - borderLeft,
        };
    }

    function applyGeometry(l, r) {
        const w = Math.max(0, r - l);
        pillEl.style.transform = `translate3d(${l.toFixed(2)}px, 0, 0)`;
        pillEl.style.width = `${w.toFixed(2)}px`;
    }

    function step(now) {
        const dt = Math.min(0.032, (now - lastTime) / 1000 || 0.016);
        lastTime = now;

        const movingRight = targetRight > right || targetLeft > left;
        const kLead = 420;
        const dLead = 27;
        const kTrail = 155;
        const dTrail = 20;

        const kL = movingRight ? kTrail : kLead;
        const dL = movingRight ? dTrail : dLead;
        const kR = movingRight ? kLead : kTrail;
        const dR = movingRight ? dLead : dTrail;

        const aL = (targetLeft - left) * kL - vLeft * dL;
        const aR = (targetRight - right) * kR - vRight * dR;

        vLeft += aL * dt;
        vRight += aR * dt;
        left += vLeft * dt;
        right += vRight * dt;

        // Keep pill width at least 24px so edges never invert
        if (right - left < 24) {
            const mid = (left + right) / 2;
            left = mid - 12;
            right = mid + 12;
        }

        applyGeometry(left, right);

        const settled =
            Math.abs(targetLeft - left) < 0.25 &&
            Math.abs(targetRight - right) < 0.25 &&
            Math.abs(vLeft) < 0.5 &&
            Math.abs(vRight) < 0.5;

        if (settled) {
            left = targetLeft;
            right = targetRight;
            vLeft = 0;
            vRight = 0;
            applyGeometry(left, right);
            rafId = null;
        } else {
            rafId = requestAnimationFrame(step);
        }
    }

    function moveTo(targetEl, immediate = false) {
        const { l, r } = measure(targetEl);
        targetLeft = l;
        targetRight = r;

        if (immediate || !initialized || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            if (rafId) {
                cancelAnimationFrame(rafId);
                rafId = null;
            }
            left = l;
            right = r;
            vLeft = 0;
            vRight = 0;
            initialized = true;
            applyGeometry(left, right);
            return;
        }

        if (!rafId) {
            lastTime = performance.now();
            rafId = requestAnimationFrame(step);
        }
    }

    return { moveTo };
}

// --- Tab Pill Glide (All | Edited | Saved) — glides on hover & settles on active ---
let currentTabIndex = 0;
const tabLiquid = createLiquidPill(tabPill, tabGroup);

tabButtons.forEach((btn, idx) => {
    btn.addEventListener("pointerenter", () => {
        tabLiquid.moveTo(btn, false);
    });

    btn.addEventListener("click", () => {
        if (idx === currentTabIndex) {
            tabLiquid.moveTo(btn, false);
            return;
        }
        tabButtons.forEach((b) => {
            b.classList.remove("is-active");
            b.setAttribute("aria-selected", "false");
        });
        btn.classList.add("is-active");
        btn.setAttribute("aria-selected", "true");

        currentTabIndex = idx;
        activeFilter = btn.dataset.filter;
        tabLiquid.moveTo(btn, false);
        renderVisiblePosts();
    });
});

tabGroup.addEventListener("pointerleave", () => {
    tabLiquid.moveTo(tabButtons[currentTabIndex], false);
});

// --- Theme Toggle Liquid Pill (Sun | Moon) — same hover-glide + zero-lag instant theme swap ---
const themeLiquid = createLiquidPill(toggleThumb, toggleTrack);

function getActiveThemeIcon() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? toggleMoon : toggleSun;
}

toggleSun.addEventListener("pointerenter", () => {
    themeLiquid.moveTo(toggleSun, false);
});

toggleMoon.addEventListener("pointerenter", () => {
    themeLiquid.moveTo(toggleMoon, false);
});

themeToggle.addEventListener("pointerleave", () => {
    themeLiquid.moveTo(getActiveThemeIcon(), false);
});

themeToggle.addEventListener("click", () => {
    const nextTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!document.startViewTransition || reduced) {
        applyTheme(nextTheme);
        persistState();
        themeLiquid.moveTo(getActiveThemeIcon(), false);
        return;
    }

    const rect = themeToggle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
    );

    document.documentElement.classList.add("vt-running");
    const transition = document.startViewTransition(() => {
        applyTheme(nextTheme);
        persistState();
        themeLiquid.moveTo(getActiveThemeIcon(), true);
    });

    transition.ready
        .then(() => {
            document.documentElement.animate(
                {
                    clipPath: [
                        `circle(0px at ${x}px ${y}px)`,
                        `circle(${endRadius}px at ${x}px ${y}px)`,
                    ],
                },
                {
                    duration: window.innerWidth <= 720 ? 300 : 380,
                    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                    pseudoElement: "::view-transition-new(root)",
                }
            );
        })
        .catch(() => {});

    transition.finished.finally(() => {
        document.documentElement.classList.remove("vt-running");
    });
});

window.addEventListener("resize", () => {
    tabLiquid.moveTo(tabButtons[currentTabIndex], true);
    themeLiquid.moveTo(getActiveThemeIcon(), true);
});

function setSearchOpen(open) {
    searchWrap.classList.toggle("is-open", open);
    headerControls.classList.toggle("search-open", open);
}

// --- Search Expand (#8) ---
function collapseSearchIfEmpty() {
    if (!searchInput.value.trim()) {
        searchInput.value = "";
        searchQuery = "";
        setSearchOpen(false);
    }
}

searchToggle.addEventListener("click", () => {
    if (!searchWrap.classList.contains("is-open")) {
        setSearchOpen(true);
        setTimeout(() => searchInput.focus(), 180);
    } else if (!searchInput.value.trim()) {
        setSearchOpen(false);
    } else {
        searchInput.focus();
    }
});

searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
        renderVisiblePosts();
    }, 70);
});

searchInput.addEventListener("blur", () => {
    setTimeout(() => {
        if (!searchWrap.contains(document.activeElement)) {
            collapseSearchIfEmpty();
        }
    }, 120);
});

searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        clearTimeout(searchDebounceTimer);
        searchInput.value = "";
        searchQuery = "";
        setSearchOpen(false);
        searchInput.blur();
        renderVisiblePosts();
    }
});

document.addEventListener("pointerdown", (e) => {
    if (searchWrap.classList.contains("is-open") && !searchWrap.contains(e.target)) {
        collapseSearchIfEmpty();
    }
});

// Press "/" anywhere to open search
document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== searchInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = document.activeElement?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA") return;
        e.preventDefault();
        setSearchOpen(true);
        setTimeout(() => searchInput.focus(), 180);
    }
});

searchClear.addEventListener("click", () => {
    clearTimeout(searchDebounceTimer);
    searchInput.value = "";
    searchQuery = "";
    setSearchOpen(false);
    renderVisiblePosts();
});

resetFilterBtn.addEventListener("click", () => {
    if (allPosts.length === 0 && rawApiPosts.length > 0) {
        restoreAllOriginalPosts();
        return;
    }
    clearTimeout(searchDebounceTimer);
    searchInput.value = "";
    searchQuery = "";
    setSearchOpen(false);
    if (currentTabIndex !== 0) {
        tabButtons[0].click();
    } else {
        renderVisiblePosts();
    }
});

// Initialize liquid pill positions (and re-sync once web fonts load) & fetch posts
function syncLiquidPills() {
    tabLiquid.moveTo(tabButtons[currentTabIndex], true);
    themeLiquid.moveTo(getActiveThemeIcon(), true);
}

requestAnimationFrame(syncLiquidPills);
if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncLiquidPills);
}
fetchPosts();
