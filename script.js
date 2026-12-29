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

const searchWrap = document.getElementById("search-wrap");
const searchToggle = document.getElementById("search-toggle");
const searchInput = document.getElementById("search-input");
const searchClear = document.getElementById("search-clear");

const tabGroup = document.getElementById("tab-group");
const tabPill = document.getElementById("tab-pill");
const tabButtons = Array.from(tabGroup.querySelectorAll(".tab-btn"));

const themeToggle = document.getElementById("theme-toggle");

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
let lastDeletedSnapshot = null;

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

function applyTheme(theme, animate = false) {
    if (animate) {
        themeToggle.classList.remove("moving-right", "moving-left");
        themeToggle.classList.add(theme === "dark" ? "moving-right" : "moving-left");
    }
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

applyTheme(persisted.theme, false);
updateResetButtonVisibility();

function showToast(message, options = {}) {
    const { isError = false, undo = false } = options;
    toastTextEl.textContent = message;
    toastUndoBtn.hidden = !undo;
    toastEl.className = isError ? "toast is-visible is-error" : "toast is-visible";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toastEl.classList.remove("is-visible");
        lastDeletedSnapshot = null;
    }, undo ? 4800 : 2800);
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
        rawApiPosts = fetched;
        allPosts = fetched
            .filter((post) => !deletedIds.has(post.id))
            .map((post) =>
                editedTitles.has(post.id)
                    ? { ...post, title: editedTitles.get(post.id) }
                    : post
            );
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
        emptyTextEl.textContent = searchQuery
            ? `No posts found for "${searchQuery}".`
            : activeFilter === "edited"
                ? "No edited posts yet. Click Edit on any card."
                : activeFilter === "saved"
                    ? "No saved posts yet. Tap the heart on any card."
                    : "All posts have been removed.";
        emptyStateEl.hidden = false;
        return;
    }

    emptyStateEl.hidden = true;
    const fragment = document.createDocumentFragment();
    list.forEach((post, index) => {
        const card = createPostCard(post);
        if (animateFirstBatch && index < 9) {
            card.classList.add("handoff-in");
            card.style.animationDelay = `${index * 32}ms`;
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

// Row-aware FLIP grid reflow via Web Animations API (prevents diagonal bottom-left fly-ins)
function captureCardPositions(excludeEl = null) {
    const map = new Map();
    postsGrid.querySelectorAll(".post-card").forEach((el) => {
        if (el !== excludeEl) {
            const rect = el.getBoundingClientRect();
            // Store viewport-relative + scrollY for exact document coordinates
            map.set(el.dataset.postId, {
                left: rect.left,
                top: rect.top + window.scrollY,
            });
        }
    });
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

function attachCardHoverSheen(card) {
    card.addEventListener("pointermove", (e) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        card.style.setProperty("--my", `${e.clientY - rect.top}px`);
    });
}

// --- Magnetic Button (#3) ---
function attachMagnetic(btn) {
    const label = btn.querySelector(".btn-label");
    btn.addEventListener("pointermove", (e) => {
        if (btn.disabled) return;
        const rect = btn.getBoundingClientRect();
        const dx = e.clientX - (rect.left + rect.width / 2);
        const dy = e.clientY - (rect.top + rect.height / 2);
        btn.style.transform = `translate(${(dx * 0.16).toFixed(1)}px, ${(dy * 0.22).toFixed(1)}px)`;
        if (label) {
            label.style.transform = `translate(${(dx * 0.12).toFixed(1)}px, ${(dy * 0.14).toFixed(1)}px)`;
        }
    });
    btn.addEventListener("pointerleave", () => {
        btn.style.transform = "";
        if (label) label.style.transform = "";
    });
}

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

    attachCardHoverSheen(card);
    attachMagnetic(editBtn);
    attachMagnetic(deleteBtn);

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
    editBtn.style.transform = "";
    editBtn.classList.add("is-busy");
    labelEl.textContent = "Saving...";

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
        setHighlightedText(titleEl, updatedPost.title, searchQuery);
        post.title = updatedPost.title;
        editedTitles.set(post.id, updatedPost.title);
        persistState();
        cardEl.classList.add("is-edited", "just-updated");
        setTimeout(() => cardEl.classList.remove("just-updated"), 900);

        labelEl.textContent = "Saved";
        showToast(`Post #${post.id} title updated`);

        setTimeout(() => {
            editBtn.classList.remove("is-busy");
            editBtn.disabled = false;
            labelEl.textContent = "Edit";
        }, 420);
    } catch (error) {
        editBtn.classList.remove("is-busy");
        editBtn.disabled = false;
        labelEl.textContent = "Edit";
        showToast(error.message, { isError: true });
    }
}

// --- 3. Remove Record (DELETE + smooth FLIP reflow + Undo) ---
async function handleDeletePost(postId, cardEl, deleteBtn) {
    const labelEl = deleteBtn.querySelector(".btn-label");
    deleteBtn.disabled = true;
    deleteBtn.style.transform = "";
    deleteBtn.classList.add("is-busy");
    labelEl.textContent = "Deleting...";

    try {
        const response = await fetch(`${API_URL}/${postId}`, {
            method: "DELETE",
        });

        if (!response.ok) {
            throw new Error(`Could not delete post #${postId} (HTTP ${response.status})`);
        }

        const postIndex = allPosts.findIndex((p) => p.id === postId);
        const removedPost = postIndex !== -1 ? allPosts[postIndex] : null;
        lastDeletedSnapshot = removedPost
            ? {
                post: { ...removedPost },
                index: postIndex,
                wasEdited: editedTitles.has(postId),
                editedTitle: editedTitles.get(postId),
                wasSaved: savedIds.has(postId),
            }
            : null;

        allPosts = allPosts.filter((p) => p.id !== postId);
        deletedIds.add(postId);
        editedTitles.delete(postId);
        savedIds.delete(postId);
        persistState();

        cardEl.classList.add("is-removing");
        showToast(`Post #${postId} deleted`, { undo: Boolean(lastDeletedSnapshot) });

        setTimeout(() => {
            const beforePositions = captureCardPositions(cardEl);
            cardEl.remove();
            animateCardReflow(beforePositions, "delete");
            const remaining = postsGrid.querySelectorAll(".post-card").length;
            updateCountPill(remaining);
            if (remaining === 0) renderVisiblePosts();
        }, 240);
    } catch (error) {
        deleteBtn.classList.remove("is-busy");
        deleteBtn.disabled = false;
        labelEl.textContent = "Delete";
        showToast(error.message, { isError: true });
    }
}

toastUndoBtn.addEventListener("click", () => {
    if (!lastDeletedSnapshot) return;
    const snap = lastDeletedSnapshot;
    lastDeletedSnapshot = null;

    deletedIds.delete(snap.post.id);
    if (snap.wasEdited && snap.editedTitle) {
        editedTitles.set(snap.post.id, snap.editedTitle);
    }
    if (snap.wasSaved) {
        savedIds.add(snap.post.id);
    }

    const insertAt = Math.min(snap.index, allPosts.length);
    allPosts.splice(insertAt, 0, snap.post);
    persistState();

    const beforePositions = captureCardPositions();
    renderVisiblePosts();
    const restoredCard = postsGrid.querySelector(`[data-post-id="${snap.post.id}"]`);
    if (restoredCard) {
        restoredCard.classList.add("handoff-in");
    }
    animateCardReflow(beforePositions, "restore");
    showToast(`Restored post #${snap.post.id}`);
});

resetDataBtn.addEventListener("click", () => {
    editedTitles.clear();
    deletedIds.clear();
    savedIds.clear();
    lastDeletedSnapshot = null;
    persistState();

    allPosts = rawApiPosts.map((p) => ({ ...p }));
    searchInput.value = "";
    searchQuery = "";
    searchWrap.classList.remove("is-open");
    if (currentTabIndex !== 0) {
        tabButtons[0].click();
    } else {
        renderVisiblePosts(true);
    }
    showToast("All 100 original posts restored");
});

// --- Tab Pill Glide (#4) ---
let currentTabIndex = 0;

function positionTabPill(targetBtn, animate = true) {
    const groupRect = tabGroup.getBoundingClientRect();
    const btnRect = targetBtn.getBoundingClientRect();
    const left = btnRect.left - groupRect.left;
    const right = groupRect.right - btnRect.right;

    if (!animate) {
        tabPill.style.transition = "none";
        tabPill.style.left = `${left}px`;
        tabPill.style.right = `${right}px`;
        tabPill.offsetHeight; // force reflow
        tabPill.style.transition = "";
        return;
    }

    tabPill.style.left = `${left}px`;
    tabPill.style.right = `${right}px`;
}

tabButtons.forEach((btn, idx) => {
    btn.addEventListener("click", () => {
        if (idx === currentTabIndex) return;
        const dir = idx > currentTabIndex ? "moving-right" : "moving-left";
        tabPill.classList.remove("moving-right", "moving-left");
        tabPill.classList.add(dir);

        tabButtons.forEach((b) => {
            b.classList.remove("is-active");
            b.setAttribute("aria-selected", "false");
        });
        btn.classList.add("is-active");
        btn.setAttribute("aria-selected", "true");

        currentTabIndex = idx;
        activeFilter = btn.dataset.filter;
        positionTabPill(btn, true);
        renderVisiblePosts();
    });
});

window.addEventListener("resize", () => {
    positionTabPill(tabButtons[currentTabIndex], false);
});

// --- Search Expand (#8) ---
function collapseSearchIfEmpty() {
    if (!searchInput.value.trim()) {
        searchInput.value = "";
        searchQuery = "";
        searchWrap.classList.remove("is-open");
    }
}

searchToggle.addEventListener("click", () => {
    if (!searchWrap.classList.contains("is-open")) {
        searchWrap.classList.add("is-open");
        setTimeout(() => searchInput.focus(), 140);
    } else if (!searchInput.value.trim()) {
        searchWrap.classList.remove("is-open");
    } else {
        searchInput.focus();
    }
});

searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    renderVisiblePosts();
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
        searchInput.value = "";
        searchQuery = "";
        searchWrap.classList.remove("is-open");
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
        searchWrap.classList.add("is-open");
        setTimeout(() => searchInput.focus(), 140);
    }
});

searchClear.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    searchWrap.classList.remove("is-open");
    renderVisiblePosts();
});

resetFilterBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchQuery = "";
    searchWrap.classList.remove("is-open");
    tabButtons[0].click();
});

// --- Light / Dark Theme Switch with smooth circular View Transition ripple ---
themeToggle.addEventListener("click", () => {
    const nextTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!document.startViewTransition || reduced) {
        applyTheme(nextTheme, true);
        persistState();
        return;
    }

    const rect = themeToggle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
    );

    const transition = document.startViewTransition(() => {
        applyTheme(nextTheme, true);
        persistState();
    });

    transition.ready.then(() => {
        document.documentElement.animate(
            {
                clipPath: [
                    `circle(0px at ${x}px ${y}px)`,
                    `circle(${endRadius}px at ${x}px ${y}px)`,
                ],
            },
            {
                duration: 460,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                pseudoElement: "::view-transition-new(root)",
            }
        );
    });
});

// Initialize pill position & fetch posts
requestAnimationFrame(() => positionTabPill(tabButtons[0], false));
fetchPosts();
