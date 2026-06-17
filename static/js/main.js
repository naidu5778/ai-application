// ==========================================================================
// STATE MANAGEMENT
// ==========================================================================
const state = {
    updates: [],
    selectedUpdates: new Set(),
    activeFilter: "all",
    searchQuery: "",
    groupByDate: true,
    theme: "dark"
};

// ==========================================================================
// DOM ELEMENTS
// ==========================================================================
const elements = {
    themeToggle: document.getElementById("theme-toggle"),
    refreshBtn: document.getElementById("refresh-btn"),
    syncText: document.getElementById("sync-text"),
    
    // Stats
    statTotal: document.getElementById("stat-total"),
    statFeatures: document.getElementById("stat-features"),
    statAnnouncements: document.getElementById("stat-announcements"),
    statIssues: document.getElementById("stat-issues"),
    
    // Controls
    searchInput: document.getElementById("search-input"),
    searchClearBtn: document.getElementById("search-clear-btn"),
    typeFilters: document.getElementById("type-filters"),
    groupingToggle: document.getElementById("grouping-toggle"),
    
    // Content Feed
    skeletonLoader: document.getElementById("skeleton-loader"),
    feedContent: document.getElementById("feed-content"),
    emptyState: document.getElementById("empty-state"),
    resetFiltersBtn: document.getElementById("reset-filters-btn"),
    
    // Selection Bar
    selectionBar: document.getElementById("selection-bar"),
    selectionCount: document.getElementById("selection-count"),
    multiTweetBtn: document.getElementById("multi-tweet-btn"),
    clearSelectionBtn: document.getElementById("clear-selection-btn"),
    
    // Modal Composer
    tweetModal: document.getElementById("tweet-modal"),
    closeModalBtn: document.getElementById("close-modal-btn"),
    selectedSourceList: document.getElementById("selected-source-list"),
    tweetTextarea: document.getElementById("tweet-textarea"),
    tweetPreviewText: document.getElementById("tweet-preview-text"),
    charCount: document.getElementById("char-count"),
    progressRingCircle: document.getElementById("progress-ring-circle"),
    hashtagChips: document.querySelector(".hashtag-chips"),
    cancelTweetBtn: document.getElementById("cancel-tweet-btn"),
    publishTweetBtn: document.getElementById("publish-tweet-btn"),
    
    // Notifications
    toastContainer: document.getElementById("toast-container")
};

// ==========================================================================
// CORE APP INITIALIZATION
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    setupEventListeners();
    fetchData();
});

// ==========================================================================
// THEME SETUP
// ==========================================================================
function initTheme() {
    const savedTheme = localStorage.getItem("theme") || "dark";
    setTheme(savedTheme);
}

function setTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
    
    const sunIcon = elements.themeToggle.querySelector(".sun-icon");
    const moonIcon = elements.themeToggle.querySelector(".moon-icon");
    
    if (theme === "light") {
        sunIcon.classList.add("hidden");
        moonIcon.classList.remove("hidden");
    } else {
        sunIcon.classList.remove("hidden");
        moonIcon.classList.add("hidden");
    }
}

function toggleTheme() {
    const nextTheme = state.theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    showToast(`Switched to ${nextTheme} mode`, "info");
}

// ==========================================================================
// UTILITY FUNCTIONS
// ==========================================================================
function stripHtml(html) {
    const tmp = document.createElement("DIV");
    tmp.innerHTML = html;
    
    // Replace anchor tags with their text followed by link if needed, 
    // or just return clean text. Here we want clean text as the body.
    let text = tmp.textContent || tmp.innerText || "";
    return text.trim();
}

function formatRelativeTime(isoString) {
    if (!isoString) return "";
    try {
        const date = new Date(isoString);
        const now = new Date();
        const diffMs = now - date;
        const diffMins = Math.floor(diffMs / 60000);
        
        if (diffMins < 1) return "Just now";
        if (diffMins < 60) return `${diffMins}m ago`;
        
        const diffHours = Math.floor(diffMins / 60);
        if (diffHours < 24) return `${diffHours}h ago`;
        
        return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch (e) {
        return "";
    }
}

// ==========================================================================
// API CLIENT
// ==========================================================================
async function fetchData(forceRefresh = false) {
    // Show Loading state
    elements.refreshBtn.classList.add("loading");
    elements.refreshBtn.disabled = true;
    
    elements.skeletonLoader.classList.remove("hidden");
    elements.feedContent.classList.add("hidden");
    elements.emptyState.classList.add("hidden");
    
    try {
        const url = `/api/updates${forceRefresh ? '?refresh=true' : ''}`;
        const response = await fetch(url);
        const result = await response.json();
        
        if (result.status === "success" || result.status === "warning") {
            state.updates = result.updates;
            
            // Update Stats Dashboard
            updateStatsDashboard();
            
            // Set Sync Text
            const lastFetchedDate = new Date(result.last_fetched);
            elements.syncText.textContent = `Synced: ${lastFetchedDate.toLocaleTimeString()}`;
            
            // Clear selections when fresh data loads
            clearSelections();
            
            // Render UI
            renderFeed();
            
            if (forceRefresh) {
                showToast("Release notes feed updated successfully!", "success");
            }
        } else {
            throw new Error(result.error || "Failed to fetch updates");
        }
    } catch (error) {
        console.error("Error fetching release notes:", error);
        showToast(`Error syncing updates: ${error.message}`, "error");
        
        // Show empty state if no cached updates available
        if (state.updates.length === 0) {
            elements.emptyState.classList.remove("hidden");
        } else {
            renderFeed();
        }
    } finally {
        elements.refreshBtn.classList.remove("loading");
        elements.refreshBtn.disabled = false;
        elements.skeletonLoader.classList.add("hidden");
    }
}

// ==========================================================================
// STATS CALCULATIONS
// ==========================================================================
function updateStatsDashboard() {
    const total = state.updates.length;
    const features = state.updates.filter(u => u.type.toLowerCase() === "feature").length;
    const announcements = state.updates.filter(u => u.type.toLowerCase() === "announcement").length;
    
    // Issues, Deprecations, and Fixes grouped together for dashboard overview
    const issuesAndFixes = state.updates.filter(u => {
        const type = u.type.toLowerCase();
        return type === "issue" || type === "fix" || type === "deprecation";
    }).length;
    
    elements.statTotal.textContent = total;
    elements.statFeatures.textContent = features;
    elements.statAnnouncements.textContent = announcements;
    elements.statIssues.textContent = issuesAndFixes;
}

// ==========================================================================
// RENDER DATA
// ==========================================================================
function getFilteredUpdates() {
    return state.updates.filter(update => {
        // Filter by category
        const matchesCategory = state.activeFilter === "all" || 
            update.type.toLowerCase() === state.activeFilter.toLowerCase();
            
        // Filter by search query
        const textContent = `${update.type} ${update.date_formatted} ${stripHtml(update.body_html)}`.toLowerCase();
        const matchesSearch = !state.searchQuery || textContent.includes(state.searchQuery.toLowerCase());
        
        return matchesCategory && matchesSearch;
    });
}

function renderFeed() {
    const filtered = getFilteredUpdates();
    
    if (filtered.length === 0) {
        elements.feedContent.classList.add("hidden");
        elements.emptyState.classList.remove("hidden");
        return;
    }
    
    elements.emptyState.classList.add("hidden");
    elements.feedContent.classList.remove("hidden");
    
    if (state.groupByDate) {
        // Group by Date
        const groups = {};
        filtered.forEach(update => {
            const date = update.date_formatted;
            if (!groups[date]) {
                groups[date] = [];
            }
            groups[date].push(update);
        });
        
        let html = "";
        Object.keys(groups).forEach(date => {
            html += `
                <div class="date-group">
                    <div class="date-header">
                        <span class="date-header-text">${date}</span>
                    </div>
                    ${groups[date].map(update => renderUpdateCardHTML(update, false)).join("")}
                </div>
            `;
        });
        elements.feedContent.innerHTML = html;
    } else {
        // Flat list
        elements.feedContent.innerHTML = filtered.map(update => renderUpdateCardHTML(update, true)).join("");
    }
    
    // Attach Dynamic Actions to Rendered Cards
    attachCardEvents();
}

function renderUpdateCardHTML(update, showDateInCard) {
    const isSelected = state.selectedUpdates.has(update.id);
    const badgeClass = update.type.toLowerCase();
    
    // Parse link representation
    const externalLinkBtn = update.link ? `
        <a href="${update.link}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-icon" title="View official documentation" aria-label="View official documentation">
            <svg viewBox="0 0 24 24" width="16" height="16" stroke="currentColor" stroke-width="2" fill="none">
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line>
            </svg>
        </a>
    ` : '';
    
    return `
        <article class="update-card ${isSelected ? 'selected' : ''}" data-id="${update.id}">
            <div class="card-header">
                <div class="card-header-left">
                    <label class="card-select-label">
                        <input type="checkbox" class="card-select-checkbox" ${isSelected ? 'checked' : ''} data-id="${update.id}">
                        <span class="custom-checkbox">
                            <svg viewBox="0 0 24 24" width="12" height="12" stroke="currentColor" stroke-width="3" fill="none">
                                <polyline points="20 6 9 17 4 12"></polyline>
                            </svg>
                        </span>
                    </label>
                    <span class="badge ${badgeClass}">${update.type}</span>
                </div>
                
                <div class="card-header-actions">
                    <button class="btn-quick-tweet" data-id="${update.id}" title="Draft tweet about this update" aria-label="Draft tweet about this update">
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"></path>
                        </svg>
                    </button>
                </div>
            </div>
            
            <div class="card-body">
                ${update.body_html}
            </div>
            
            <div class="card-footer">
                <span class="card-date">${showDateInCard ? update.date_formatted : ''}</span>
                ${externalLinkBtn}
            </div>
        </article>
    `;
}

function attachCardEvents() {
    // Selection checkboxes
    const checkboxes = elements.feedContent.querySelectorAll(".card-select-checkbox");
    checkboxes.forEach(cb => {
        cb.addEventListener("change", (e) => {
            const id = e.target.getAttribute("data-id");
            toggleSelection(id, e.target.checked);
        });
    });
    
    // Quick draft buttons
    const tweetBtns = elements.feedContent.querySelectorAll(".btn-quick-tweet");
    tweetBtns.forEach(btn => {
        btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const id = btn.getAttribute("data-id");
            openTweetComposer([id]);
        });
    });
    
    // Entire card click triggers checkbox toggle (accessible fallback)
    const cards = elements.feedContent.querySelectorAll(".update-card");
    cards.forEach(card => {
        card.addEventListener("click", (e) => {
            // Do not select if user clicked a link, checkbox, or quick button
            if (e.target.closest("a") || e.target.closest("label") || e.target.closest("button")) {
                return;
            }
            const checkbox = card.querySelector(".card-select-checkbox");
            checkbox.checked = !checkbox.checked;
            // Trigger change event programmatically
            checkbox.dispatchEvent(new Event("change"));
        });
    });
}

// ==========================================================================
// SELECTION HANDLER
// ==========================================================================
function toggleSelection(id, isSelected) {
    const card = elements.feedContent.querySelector(`.update-card[data-id="${id}"]`);
    
    if (isSelected) {
        state.selectedUpdates.add(id);
        if (card) card.classList.add("selected");
    } else {
        state.selectedUpdates.delete(id);
        if (card) card.classList.remove("selected");
    }
    
    updateSelectionBar();
}

function updateSelectionBar() {
    const count = state.selectedUpdates.size;
    
    if (count > 0) {
        elements.selectionCount.textContent = `${count} update${count > 1 ? 's' : ''} selected`;
        elements.selectionBar.classList.add("active");
    } else {
        elements.selectionBar.classList.remove("active");
    }
}

function clearSelections() {
    state.selectedUpdates.clear();
    
    // Reset classes and checkboxes in view
    const cards = elements.feedContent.querySelectorAll(".update-card");
    cards.forEach(card => card.classList.remove("selected"));
    
    const checkboxes = elements.feedContent.querySelectorAll(".card-select-checkbox");
    checkboxes.forEach(cb => cb.checked = false);
    
    updateSelectionBar();
}

// ==========================================================================
// TWEET COMPOSER MODAL
// ==========================================================================
function openTweetComposer(updateIds) {
    // Filter updates from state matching these ids
    const selectedList = state.updates.filter(u => updateIds.includes(u.id));
    
    if (selectedList.length === 0) return;
    
    // Clear list
    elements.selectedSourceList.innerHTML = "";
    
    // Pre-populate sources list in Modal
    selectedList.forEach(u => {
        const textPreview = stripHtml(u.body_html);
        const truncatedPreview = textPreview.length > 60 ? textPreview.slice(0, 57) + "..." : textPreview;
        const li = document.createElement("li");
        li.textContent = `[${u.type}] ${truncatedPreview}`;
        elements.selectedSourceList.appendChild(li);
    });
    
    // Generate initial tweet draft text
    let initialTweet = "";
    
    if (selectedList.length === 1) {
        // Single update format
        const update = selectedList[0];
        const bodyText = stripHtml(update.body_html);
        
        // Formulate a beautiful summary
        const prefix = `BigQuery ${update.type}: `;
        const suffix = update.link ? `\nDetails: ${update.link}` : '';
        const hashtags = `\n#BigQuery #GCP`;
        
        // Target max body length to fit within 280, accounting for structure
        const structureLength = prefix.length + suffix.length + hashtags.length;
        const maxBodyLength = 280 - structureLength - 5; // buffer
        
        let bodySnippet = bodyText;
        if (bodyText.length > maxBodyLength) {
            bodySnippet = bodyText.slice(0, maxBodyLength - 3) + "...";
        }
        
        initialTweet = `${prefix}${bodySnippet}${suffix}${hashtags}`;
    } else {
        // Multiple updates format
        const dateStr = selectedList[0].date_formatted;
        let bodySnippet = `Latest Google BigQuery updates for ${dateStr}:\n`;
        
        selectedList.forEach((u, i) => {
            const cleanText = stripHtml(u.body_html);
            const line = `• [${u.type}] ${cleanText}\n`;
            if ((bodySnippet + line + "\n#BigQuery #GoogleCloud").length < 250) {
                bodySnippet += line;
            }
        });
        
        initialTweet = `${bodySnippet}\n#BigQuery #GoogleCloud`;
    }
    
    elements.tweetTextarea.value = initialTweet;
    
    // Update live preview & character counter
    updateTweetStats();
    
    // Open Modal
    elements.tweetModal.classList.add("active");
    elements.tweetTextarea.focus();
}

function closeTweetComposer() {
    elements.tweetModal.classList.remove("active");
}

function updateTweetStats() {
    const text = elements.tweetTextarea.value;
    const length = text.length;
    const remaining = 280 - length;
    
    // Update text in counter and preview
    elements.charCount.textContent = remaining;
    elements.tweetPreviewText.textContent = text || "Compose your tweet...";
    
    // Circular Progress Ring calculation
    const circle = elements.progressRingCircle;
    const radius = circle.r.baseVal.value;
    const circumference = 2 * Math.PI * radius; // 87.96
    
    // Dash offset calculations
    const percentage = Math.min(length / 280, 1);
    const offset = circumference - (percentage * circumference);
    circle.style.strokeDashoffset = offset;
    
    // CSS Alert color classes
    const modalFooter = document.querySelector(".character-counter-group");
    modalFooter.classList.remove("warning-limit", "danger-limit");
    
    if (remaining <= 30 && remaining >= 0) {
        modalFooter.classList.add("warning-limit");
        circle.setAttribute("stroke", "var(--color-deprecation)");
    } else if (remaining < 0) {
        modalFooter.classList.add("danger-limit");
        circle.setAttribute("stroke", "var(--color-issue)");
    } else {
        circle.setAttribute("stroke", "var(--primary-color)");
    }
    
    // Disable publish button if empty or limit exceeded
    elements.publishTweetBtn.disabled = length === 0 || remaining < 0;
}

function injectHashtag(tag) {
    const textarea = elements.tweetTextarea;
    const text = textarea.value;
    
    // Add spacer if not already ending in a space
    const spacer = text.length === 0 || text.endsWith(" ") || text.endsWith("\n") ? "" : " ";
    
    // Check if tag is already there
    if (!text.includes(tag)) {
        textarea.value = text + spacer + tag;
        // Trigger event
        updateTweetStats();
        textarea.focus();
    }
}

function publishTweet() {
    const text = elements.tweetTextarea.value;
    if (text.length === 0 || text.length > 280) return;
    
    // Twitter / X intent URL
    const twitterUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(text)}`;
    
    // Open in a new tab/window
    window.open(twitterUrl, "_blank", "noopener,noreferrer,width=550,height=420");
    
    closeTweetComposer();
    showToast("Opening X/Twitter composer in a new tab...", "success");
}

// ==========================================================================
// TOAST NOTIFICATIONS
// ==========================================================================
function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    
    // Icon selection
    let iconSvg = "";
    if (type === "success") {
        iconSvg = `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2.5" fill="none"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
    } else if (type === "error") {
        iconSvg = `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2.5" fill="none"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
    } else {
        iconSvg = `<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="2.5" fill="none"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
    }
    
    toast.innerHTML = `
        <span class="toast-icon">${iconSvg}</span>
        <span class="toast-message">${message}</span>
    `;
    
    elements.toastContainer.appendChild(toast);
    
    // Trigger transition Reflow
    setTimeout(() => toast.classList.add("active"), 10);
    
    // Autoclose toast after 4s
    setTimeout(() => {
        toast.classList.remove("active");
        // Remove from DOM after transition finishes
        setTimeout(() => toast.remove(), 400);
    }, 4000);
}

// ==========================================================================
// EVENT LISTENERS BINDING
// ==========================================================================
function setupEventListeners() {
    // Refresh button
    elements.refreshBtn.addEventListener("click", () => fetchData(true));
    
    // Theme Toggle
    elements.themeToggle.addEventListener("click", toggleTheme);
    
    // Grouping Toggle
    elements.groupingToggle.addEventListener("change", (e) => {
        state.groupByDate = e.target.checked;
        renderFeed();
        showToast(state.groupByDate ? "Grouped by release date" : "Showing all updates chronologically", "info");
    });
    
    // Search input interactions
    elements.searchInput.addEventListener("input", (e) => {
        state.searchQuery = e.target.value.trim();
        
        // Show/hide clear button
        if (state.searchQuery) {
            elements.searchClearBtn.classList.remove("hidden");
        } else {
            elements.searchClearBtn.classList.add("hidden");
        }
        
        renderFeed();
    });
    
    elements.searchClearBtn.addEventListener("click", () => {
        elements.searchInput.value = "";
        state.searchQuery = "";
        elements.searchClearBtn.classList.add("hidden");
        renderFeed();
        elements.searchInput.focus();
    });
    
    // Filter Chips selection
    elements.typeFilters.addEventListener("click", (e) => {
        const chip = e.target.closest(".chip");
        if (!chip) return;
        
        // Toggle Active class
        elements.typeFilters.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
        chip.classList.add("active");
        
        state.activeFilter = chip.getAttribute("data-filter");
        renderFeed();
    });
    
    // Reset Filters button (empty state)
    elements.resetFiltersBtn.addEventListener("click", resetFilters);
    
    // Multi-select actions
    elements.clearSelectionBtn.addEventListener("click", clearSelections);
    
    elements.multiTweetBtn.addEventListener("click", () => {
        const selectedIds = Array.from(state.selectedUpdates);
        openTweetComposer(selectedIds);
    });
    
    // Modal events
    elements.closeModalBtn.addEventListener("click", closeTweetComposer);
    elements.cancelTweetBtn.addEventListener("click", closeTweetComposer);
    elements.publishTweetBtn.addEventListener("click", publishTweet);
    
    // Close modal on overlay click
    elements.tweetModal.addEventListener("click", (e) => {
        if (e.target === elements.tweetModal) {
            closeTweetComposer();
        }
    });
    
    // Character limit real-time check in modal
    elements.tweetTextarea.addEventListener("input", updateTweetStats);
    
    // Quick hashtag inject buttons in modal
    elements.hashtagChips.addEventListener("click", (e) => {
        const chip = e.target.closest(".hashtag-chip");
        if (!chip) return;
        
        const tag = chip.getAttribute("data-tag");
        injectHashtag(tag);
    });
}

function resetFilters() {
    elements.searchInput.value = "";
    state.searchQuery = "";
    elements.searchClearBtn.classList.add("hidden");
    
    elements.typeFilters.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
    elements.typeFilters.querySelector('[data-filter="all"]').classList.add("active");
    state.activeFilter = "all";
    
    renderFeed();
    showToast("Filters reset to default", "info");
}
