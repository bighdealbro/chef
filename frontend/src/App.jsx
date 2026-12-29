import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "/api";

function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "thread-" + Math.random().toString(36).slice(2) + "-" + Date.now();
}

function parseRecipeFromMarkdown(text) {
  if (typeof text !== "string") return null;

  // Match Ingredients heading at any level (##, ###, ####)
  const ingHeadingRe = /^#{2,4}\s*Ingredients\b.*$/im;
  // Match Method / Instructions / Directions / Preparation / Steps heading at any level
  const methodHeadingRe = /^#{2,4}\s*(?:Method|Instructions|Directions|Preparation|Steps)\b.*$/im;

  if (!ingHeadingRe.test(text) && !methodHeadingRe.test(text)) return null;

  // Match dish title (first ## or ### heading that isn't Ingredients/Method/Instructions)
  const titleMatch = text.match(
    /^#{2,3}\s+(?!Ingredients\b|Method\b|Instructions\b|Directions\b|Preparation\b|Steps\b)(.+)$/im
  );
  const macrosMatch = text.match(/\*{1,2}Per serving:\*{1,2}\s*(.+)$/im);
  const platingMatch = text.match(/\*{1,2}Plating(?:\s+Note)?:\*{1,2}\s*(.+)$/im);

  const ingMatch = text.match(ingHeadingRe);
  const methMatch = text.match(methodHeadingRe);
  const platIdx = text.search(/\*{1,2}Plating(?:\s+Note)?:\*{1,2}/i);

  let ingredientsBlock = "";
  let methodBlock = "";

  if (ingMatch) {
    const start = ingMatch.index + ingMatch[0].length;
    const end = methMatch ? methMatch.index : platIdx !== -1 ? platIdx : text.length;
    ingredientsBlock = text.slice(start, end);
  }

  if (methMatch) {
    const start = methMatch.index + methMatch[0].length;
    const end = platIdx !== -1 && platIdx > methMatch.index ? platIdx : text.length;
    methodBlock = text.slice(start, end);
  }

  const ingredients = ingredientsBlock
    .split("\n")
    .map((line) => line.replace(/^[-*•]\s*/, "").trim())
    .filter((line) => line && !line.startsWith("#"));

  const steps = methodBlock
    .split("\n")
    .map((line) => line.replace(/^\d+\.\s*/, "").trim())
    .filter((line) => line && !line.startsWith("#"));

  if (!ingredients.length && !steps.length) return null;

  return {
    title: titleMatch ? titleMatch[1].replace(/\*+/g, "").trim() : "Chef's Creation",
    macros: macrosMatch ? macrosMatch[1].trim() : "",
    ingredients,
    steps,
    plating: platingMatch ? platingMatch[1].replace(/^\*+|\*+$/g, "").trim() : "",
  };
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem("chef_token") || "");
  const [email, setEmail] = useState(() => localStorage.getItem("chef_email") || "");
  const [view, setView] = useState("landing"); // "landing" | "auth" | "chat" | "recipe"

  // Auth form state
  const [authMode, setAuthMode] = useState("login"); // "login" | "signup"
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");

  // Chat & history state
  const [threads, setThreads] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [threadId, setThreadId] = useState(() => generateId());
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content:
        "Show me your fridge or list your ingredients. I'll suggest a few directions and narrow down to your perfect dish.",
    },
  ]);

  // Recipe tab view state
  const [activeRecipe, setActiveRecipe] = useState(null);
  const [activeTab, setActiveTab] = useState("ingredients");
  const [checkedIngredients, setCheckedIngredients] = useState({});

  // Composer state
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [loading, setLoading] = useState(false);

  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    if (view === "chat") {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, view]);

  useEffect(() => {
    if (token) fetchThreads(token);
  }, [token]);

  const fetchThreads = async (activeToken) => {
    try {
      const res = await fetch(`${API_URL}/threads`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      const data = await res.json();
      setThreads(data.threads || []);
    } catch {
      // silent retry on next action
    }
  };

  const loadThread = async (id) => {
    try {
      const res = await fetch(`${API_URL}/threads/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setThreadId(id);
      setMessages(
        (data.messages || []).map((m) => ({
          role: m.role,
          content: typeof m.content === "string" ? m.content : String(m.content),
        }))
      );
      setSidebarOpen(false);
      setView("chat");
    } catch {
      // ignore
    }
  };

  const enterApp = () => {
    if (token) {
      setView("chat");
    } else {
      setView("auth");
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError("");
    const endpoint = authMode === "signup" ? "/auth/signup" : "/auth/login";
    try {
      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: authEmail, password: authPassword }),
      });

      const raw = await res.text();
      let data = {};
      try {
        data = JSON.parse(raw);
      } catch {
        setAuthError(`Server returned ${res.status}: ${raw.slice(0, 120)}`);
        return;
      }

      if (!res.ok) {
        setAuthError(data.detail || `Request failed (${res.status}).`);
        return;
      }

      localStorage.setItem("chef_token", data.token);
      localStorage.setItem("chef_email", data.email);
      setToken(data.token);
      setEmail(data.email);
      setView("chat");
    } catch (err) {
      setAuthError(`Network error: ${err.message}`);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("chef_token");
    localStorage.removeItem("chef_email");
    setToken("");
    setEmail("");
    setThreads([]);
    setSidebarOpen(false);
    setView("auth");
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhoto(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearPhoto = () => {
    setPhoto(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleNewChat = () => {
    setThreadId(generateId());
    setMessages([
      {
        role: "assistant",
        content: "New kitchen session ready. Send a photo or list your ingredients.",
      },
    ]);
    setActiveRecipe(null);
    setCheckedIngredients({});
    clearPhoto();
    setSidebarOpen(false);
  };

  const openRecipePage = (recipeObj) => {
    if (!recipeObj) return;
    setActiveRecipe(recipeObj);
    setActiveTab("ingredients");
    setCheckedIngredients({});
    setView("recipe");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if ((!text.trim() && !photo) || loading) return;

    const userText = text.trim() || "What can I cook with what you see here?";
    setMessages((prev) => [
      ...prev,
      { role: "user", content: userText, imageUrl: previewUrl },
    ]);

    const formData = new FormData();
    formData.append("thread_id", threadId);
    formData.append("message", userText);
    if (photo) formData.append("image", photo);

    setText("");
    setPhoto(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setLoading(true);

    try {
      const res = await fetch(`${API_URL}/chat`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) throw new Error(`Server error (${res.status})`);
      const data = await res.json();
      const replyText =
        typeof data.reply === "string"
          ? data.reply
          : JSON.stringify(data.reply ?? "No reply received.");

      setMessages((prev) => [...prev, { role: "assistant", content: replyText }]);
      fetchThreads(token);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Could not reach the chef server at \`${API_URL}\`.`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // ---------------- VIEW 1: LANDING PAGE ----------------
  if (view === "landing") {
    return (
      <div className="landing">
        <button
          type="button"
          className="landing-close"
          onClick={enterApp}
          aria-label="Enter chef app"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        <div className="collage">
          <div className="collage-item tri-top">
            <img
              src="https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=600&q=80"
              alt="Fresh salad bowl"
            />
          </div>
          <div className="collage-row">
            <div className="collage-item tri-left">
              <img
                src="https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=600&q=80"
                alt="Artisan pizza"
              />
            </div>
            <div className="collage-item tri-right">
              <img
                src="https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?auto=format&fit=crop&w=600&q=80"
                alt="Stack of pancakes"
              />
            </div>
          </div>
        </div>

        <div className="landing-copy">
          <h1 className="brand-title">chef</h1>
          <p className="brand-subtitle">
            Snap your fridge, narrow down the vibe in 2–3 quick replies, and get a definitive Michelin-level recipe.
          </p>
          <button type="button" className="start-btn" onClick={enterApp}>
            Start cooking
          </button>
        </div>
      </div>
    );
  }

  // ---------------- VIEW 2: AUTH SCREEN ----------------
  if (view === "auth") {
    return (
      <div className="auth-shell">
        <div className="auth-card">
          <h1 className="brand-title" style={{ fontSize: "2.2rem" }}>chef</h1>
          <p className="auth-sub">
            {authMode === "login"
              ? "Sign in to access your saved recipes and chat history."
              : "Create an account to save your kitchen sessions."}
          </p>

          <form onSubmit={handleAuthSubmit} className="auth-form">
            <input
              type="email"
              required
              placeholder="Email"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password (min 6 chars)"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
            />
            {authError && <div className="auth-error">{authError}</div>}
            <button type="submit" className="auth-submit-btn">
              {authMode === "login" ? "Log in" : "Create account"}
            </button>
          </form>

          <button
            type="button"
            className="auth-switch"
            onClick={() => {
              setAuthMode(authMode === "login" ? "signup" : "login");
              setAuthError("");
            }}
          >
            {authMode === "login"
              ? "Need an account? Sign up"
              : "Already have an account? Log in"}
          </button>
        </div>
      </div>
    );
  }

  // ---------------- VIEW 3: BUZZFEED RECIPE PAGE ----------------
  if (view === "recipe" && activeRecipe) {
    return (
      <div className="recipe-page">
        <div className="recipe-hero">
          <img
            src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1000&q=80"
            alt={activeRecipe.title}
            className="recipe-hero-img"
          />
          <div className="recipe-hero-overlay">
            <button type="button" className="back-pill" onClick={() => setView("chat")}>
              ← Back to chat
            </button>
            <h1 className="recipe-title">{activeRecipe.title}</h1>
            {activeRecipe.macros && (
              <div className="macro-strip">{activeRecipe.macros}</div>
            )}
          </div>
        </div>

        <div className="recipe-tabs">
          <button
            type="button"
            className={activeTab === "ingredients" ? "tab active" : "tab"}
            onClick={() => setActiveTab("ingredients")}
          >
            Ingredients ({activeRecipe.ingredients.length})
          </button>
          <button
            type="button"
            className={activeTab === "method" ? "tab active" : "tab"}
            onClick={() => setActiveTab("method")}
          >
            Method ({activeRecipe.steps.length})
          </button>
          <button
            type="button"
            className={activeTab === "plating" ? "tab active" : "tab"}
            onClick={() => setActiveTab("plating")}
          >
            Plating
          </button>
        </div>

        <div className="recipe-body">
          {activeTab === "ingredients" && (
            <ul className="ingredient-list">
              {activeRecipe.ingredients.map((item, idx) => (
                <li
                  key={idx}
                  className={checkedIngredients[idx] ? "ingredient checked" : "ingredient"}
                  onClick={() =>
                    setCheckedIngredients((prev) => ({ ...prev, [idx]: !prev[idx] }))
                  }
                >
                  <span className="checkbox">{checkedIngredients[idx] ? "✓" : ""}</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}

          {activeTab === "method" && (
            <ol className="method-list">
              {activeRecipe.steps.map((step, idx) => (
                <li key={idx} className="method-step">
                  <span className="step-num">{idx + 1}</span>
                  <p>{step}</p>
                </li>
              ))}
            </ol>
          )}

          {activeTab === "plating" && (
            <div className="plating-card">
              <h3>Chef&apos;s Finishing Note</h3>
              <p>
                {activeRecipe.plating ||
                  "Serve warm on a pre-heated plate and finish with fresh herbs or a drizzle of olive oil."}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------- VIEW 4: CLEAN DARK CHATBOT + HISTORY SIDEBAR ----------------
  return (
    <div className="chat-shell">
      {sidebarOpen && (
        <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)}>
          <aside className="sidebar" onClick={(e) => e.stopPropagation()}>
            <div className="sidebar-head">
              <span>History</span>
              <button type="button" className="plus-btn" onClick={handleNewChat} title="New chat">
                +
              </button>
            </div>
            <div className="thread-list">
              {threads.length === 0 ? (
                <p className="empty-history">No saved chats yet.</p>
              ) : (
                threads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={t.id === threadId ? "thread-item active" : "thread-item"}
                    onClick={() => loadThread(t.id)}
                  >
                    {t.title}
                  </button>
                ))
              )}
            </div>
            <div className="sidebar-foot">
              <span className="user-email">{email}</span>
              <button type="button" className="logout-btn" onClick={handleLogout}>
                Log out
              </button>
            </div>
          </aside>
        </div>
      )}

      <header className="header">
        <div className="header-left">
          <button
            type="button"
            className="plus-btn"
            onClick={() => setSidebarOpen(true)}
            title="Chat history"
            aria-label="Chat history"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <button type="button" className="brand-btn" onClick={() => setView("landing")}>
            chef
          </button>
        </div>

        <button
          type="button"
          className="plus-btn"
          onClick={handleNewChat}
          title="New chat"
          aria-label="New chat"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      </header>

      <main className="chat-window">
        {messages.map((m, i) => {
          const parsedRecipe =
            m.role === "assistant" ? parseRecipeFromMarkdown(m.content) : null;
          return (
            <div key={i} className={`msg-row ${m.role}`}>
              <div className={`bubble ${m.role}`}>
                {m.imageUrl && (
                  <img src={m.imageUrl} alt="Uploaded ingredients" className="chat-img" />
                )}
                <ReactMarkdown>{m.content}</ReactMarkdown>
                {parsedRecipe && (
                  <button
                    type="button"
                    className="open-recipe-btn"
                    onClick={() => openRecipePage(parsedRecipe)}
                  >
                    Open tabbed recipe view →
                  </button>
                )}
              </div>
            </div>
          );
        })}
        {loading && (
          <div className="msg-row assistant">
            <div className="bubble assistant typing">Thinking…</div>
          </div>
        )}
        <div ref={bottomRef} />
      </main>

      <form className="composer-wrap" onSubmit={handleSubmit}>
        {previewUrl && (
          <div className="preview-bar">
            <img src={previewUrl} alt="Preview" />
            <button type="button" onClick={clearPhoto}>
              Remove
            </button>
          </div>
        )}

        <div className="composer-pill">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            id="photo-input"
            hidden
            onChange={handlePhotoChange}
          />
          <label
            htmlFor="photo-input"
            className="camera-icon-btn"
            title="Take or upload photo"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
          </label>

          <input
            type="text"
            className="composer-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Message chef..."
          />

          <button
            type="submit"
            className="send-circle-btn"
            disabled={loading || (!text.trim() && !photo)}
            aria-label="Send message"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="19" x2="12" y2="5" />
              <polyline points="5 12 12 5 19 12" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  );
}