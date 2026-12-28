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
        card.querySelector(".post-title").textContent = post.title;
        card.querySelector(".post-body").textContent = post.body;
        postsGrid.appendChild(card);
    });
}
fetchPosts();