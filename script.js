const API_URL = "https://jsonplaceholder.typicode.com/posts";
const postsGrid = document.getElementById("posts-grid");

async function fetchPosts() {
    const res = await fetch(API_URL);
    if (!res.ok) throw new Error("Failed to load posts");
    const posts = await res.json();
    postsGrid.innerHTML = "";
    posts.forEach((post) => {
        const card = document.createElement("article");
        card.className = "post-card";
        card.innerHTML = `
            <div>
                <h2 class="post-title"></h2>
                <p class="post-body"></p>
            </div>
            <div class="card-actions">
                <button type="button" class="btn btn-edit">Edit</button>
                <button type="button" class="btn btn-delete">Delete</button>
            </div>
        `;
        const titleEl = card.querySelector(".post-title");
        titleEl.textContent = post.title;
        card.querySelector(".post-body").textContent = post.body;
        card.querySelector(".btn-edit").addEventListener("click", () => handleEdit(post, titleEl));
        postsGrid.appendChild(card);
    });
}

async function handleEdit(post, titleEl) {
    const next = prompt("Enter a new title for this post:", titleEl.textContent);
    if (next === null || !next.trim()) return;
    const res = await fetch(`${API_URL}/${post.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({ id: post.id, title: next.trim(), body: post.body, userId: post.userId }),
    });
    if (res.ok) {
        const updated = await res.json();
        titleEl.textContent = updated.title;
        post.title = updated.title;
    }
}
fetchPosts();