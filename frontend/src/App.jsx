import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

function getThreadId() {
  let id = localStorage.getItem("chef_thread_id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("chef_thread_id", id);
  }
  return id;
}

export default function App() {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content:
        "Show me a photo of your fridge or list your ingredients, and I will craft a dish for you.",
    },
  ]);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [loading, setLoading] = useState(false);

  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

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
    localStorage.setItem("chef_thread_id", crypto.randomUUID());
    setMessages([
      {
        role: "assistant",
        content: "Fresh kitchen! Send a photo or list your ingredients.",
      },
    ]);
    clearPhoto();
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
    formData.append("thread_id", getThreadId());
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
        body: formData,
      });
      if (!res.ok) throw new Error(`Server error (${res.status})`);
      const data = await res.json();
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: data.reply },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Could not reach the chef server. Check that FastAPI is running.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="app">
      <header className="header">
        <h1>Michelin Chef AI</h1>
        <button type="button" className="reset-btn" onClick={handleNewChat}>
          New
        </button>
      </header>

      <main className="chat-window">
        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.imageUrl && (
              <img src={m.imageUrl} alt="Uploaded ingredients" className="chat-img" />
            )}
            <ReactMarkdown>{m.content}</ReactMarkdown>
          </div>
        ))}
        {loading && <div className="bubble assistant typing">Chef is thinking…</div>}
        <div ref={bottomRef} />
      </main>

      <form className="composer" onSubmit={handleSubmit}>
        {previewUrl && (
          <div className="preview-bar">
            <img src={previewUrl} alt="Preview" />
            <button type="button" onClick={clearPhoto}>
              Remove
            </button>
          </div>
        )}

        <div className="input-row">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            id="photo-input"
            hidden
            onChange={handlePhotoChange}
          />
          <label htmlFor="photo-input" className="camera-btn" title="Take or pick photo">
            📷
          </label>
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="List ingredients or reply..."
          />
          <button type="submit" disabled={loading || (!text.trim() && !photo)}>
            Send
          </button>
        </div>
      </form>
    </div>
  );
}