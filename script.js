// DOM Elements
const chatBody = document.getElementById("chat-body");
const messageInput = document.getElementById("message-input");
const chatForm = document.getElementById("chat-form");
const welcomeScreen = document.getElementById("welcome-screen");
const chatContainer = document.getElementById("chat-container");
const loginOverlay = document.getElementById("login-overlay");
const demoLoginBtn = document.getElementById("demo-login-btn");
const logoutBtn = document.getElementById("logout-btn");

// State
let chatHistory = [];
let isFirstMessage = true;

// Configure marked.js to use highlight.js
marked.setOptions({
    highlight: function(code, lang) {
        if (lang && hljs.getLanguage(lang)) {
            return hljs.highlight(code, { language: lang }).value;
        } else {
            return hljs.highlightAuto(code).value;
        }
    }
});

// Check auth status
fetch('/api/user')
    .then(res => res.json())
    .then(data => {
        if (data.user) {
            loginOverlay.classList.add("hidden");
            logoutBtn.classList.remove("hidden");
        } else {
            loginOverlay.classList.remove("hidden");
        }
    })
    .catch(err => console.error("Error fetching user:", err));

if (demoLoginBtn) {
    demoLoginBtn.addEventListener("click", () => {
        loginOverlay.classList.add("hidden");
    });
}

logoutBtn.addEventListener("click", () => {
    fetch('/api/logout', { method: 'POST' }).then(() => {
        window.location.reload();
    });
});

// Auto-resize textarea
messageInput.addEventListener("input", function() {
    this.style.height = "auto";
    this.style.height = (this.scrollHeight) + "px";
});
messageInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        chatForm.dispatchEvent(new Event("submit"));
    }
});

// Scroll to bottom
const scrollToBottom = () => {
    chatContainer.scrollTo({ top: chatContainer.scrollHeight, behavior: "smooth" });
    const mainContent = document.getElementById('main-content');
    mainContent.scrollTo({ top: mainContent.scrollHeight, behavior: "smooth" });
};

// Create a message element
const createMessageElement = (role, contentHTML, isImage = false) => {
    const div = document.createElement("div");
    div.classList.add("message");
    
    if (role === "user") {
        div.classList.add("user-message");
        div.innerHTML = `
            <div class="user-avatar-msg material-symbols-rounded">person</div>
            <div class="message-content">${contentHTML}</div>
        `;
    } else {
        div.classList.add("bot-message");
        const avatarSVG = `
            <svg class="bot-avatar" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
                <path d="M738.3 287.6H285.7c-59 0-106.8 47.8-106.8 106.8v303.1c0 59 47.8 106.8 106.8 106.8h81.5v111.1c0 .7.8 1.1 1.4.7l166.9-110.6 41.8-.8h117.4l43.6-.4c59 0 106.8-47.8 106.8-106.8V394.5c0-59-47.8-106.9-106.8-106.9zM351.7 448.2c0-29.5 23.9-53.5 53.5-53.5s53.5 23.9 53.5 53.5-23.9 53.5-53.5 53.5-53.5-23.9-53.5-53.5zm157.9 267.1c-67.8 0-123.8-47.5-132.3-109h264.6c-8.6 61.5-64.5 109-132.3 109zm110-213.7c-29.5 0-53.5-23.9-53.5-53.5s23.9-53.5 53.5-53.5 53.5 23.9 53.5 53.5-23.9 53.5-53.5 53.5z"></path>
            </svg>
        `;
        div.innerHTML = `
            ${avatarSVG}
            <div class="message-content">${contentHTML}</div>
        `;
    }
    
    return div;
};

// Copy button functionality for code blocks
const addCopyButtons = (messageElement) => {
    const preBlocks = messageElement.querySelectorAll("pre");
    preBlocks.forEach((pre) => {
        const btn = document.createElement("button");
        btn.innerText = "Copy";
        btn.className = "copy-btn";
        btn.onclick = () => {
            const code = pre.querySelector("code").innerText;
            navigator.clipboard.writeText(code);
            btn.innerText = "Copied!";
            setTimeout(() => btn.innerText = "Copy", 2000);
        };
        pre.appendChild(btn);
    });
};

const handleOutgoingMessage = async (e) => {
    e.preventDefault();
    const userMessage = messageInput.value.trim();
    if (!userMessage) return;

    if (isFirstMessage) {
        welcomeScreen.classList.add("hidden");
        chatContainer.classList.remove("hidden");
        isFirstMessage = false;
    }

    // Display user message
    const escapedUserMessage = DOMPurify.sanitize(userMessage);
    const outgoingMsgDiv = createMessageElement("user", escapedUserMessage);
    chatBody.appendChild(outgoingMsgDiv);
    
    // Reset input
    messageInput.value = "";
    messageInput.style.height = "auto";
    scrollToBottom();

    // Show thinking indicator
    const thinkingHTML = `
        <div class="thinking-indicator">
            <div class="dot"></div><div class="dot"></div><div class="dot"></div>
        </div>
    `;
    const incomingMsgDiv = createMessageElement("model", thinkingHTML);
    chatBody.appendChild(incomingMsgDiv);
    scrollToBottom();

    // Prepare payload
    const payload = {
        message: userMessage,
        history: chatHistory
    };

    try {
        const response = await fetch("/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });
        
        const data = await response.json();
        
        if (!response.ok) {
            throw new Error(data.error || "Failed to fetch response");
        }

        const messageContentEl = incomingMsgDiv.querySelector(".message-content");

        if (data.isImage && data.imageBytes) {
            // It's an image
            messageContentEl.innerHTML = `
                <p>${DOMPurify.sanitize(marked.parse(data.response))}</p>
                <img src="data:image/jpeg;base64,${data.imageBytes}" alt="Generated Image" class="generated-image" onload="window.scrollToBottom()">
            `;
            // Image doesn't go to text history since we can't easily pass it back in the next prompt, 
            // but we can pass the prompt
            chatHistory.push({ role: 'user', text: userMessage });
            chatHistory.push({ role: 'model', text: data.response });
        } else {
            // It's text
            const parsedHTML = DOMPurify.sanitize(marked.parse(data.response));
            messageContentEl.innerHTML = parsedHTML;
            addCopyButtons(incomingMsgDiv);
            
            // Add to history
            chatHistory.push({ role: 'user', text: userMessage });
            chatHistory.push({ role: 'model', text: data.response });
        }

    } catch (error) {
        console.error("Error:", error);
        incomingMsgDiv.querySelector(".message-content").innerHTML = `<p style="color: #d93025;">Error: ${error.message}</p>`;
    } finally {
        scrollToBottom();
    }
};

chatForm.addEventListener("submit", handleOutgoingMessage);
window.scrollToBottom = scrollToBottom;