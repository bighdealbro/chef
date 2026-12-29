import json
import sqlite3
import sys
from pathlib import Path

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from langchain.messages import HumanMessage
from pydantic import BaseModel, Field

sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))
from chef_app import build_chef_agent, resize_and_encode_bytes
from db import (
    authenticate_user,
    create_session,
    create_user,
    ensure_thread,
    get_thread_messages,
    get_user_by_token,
    init_db,
    list_threads,
    save_message,
)

load_dotenv()
init_db()

app = FastAPI(title="Michelin Chef API", root_path="/api")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

chef = build_chef_agent()


def _extract_text(content) -> str:
    """Guarantee a plain string from LangChain/Gemini message content."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and item.get("type") == "text":
                parts.append(item.get("text", ""))
        return "\n".join(parts).strip()
    return str(content)


def _extract_recipe_markdown(messages: list) -> str | None:
    """Pull recipe_markdown ONLY if generate_recipe ran on the latest turn."""
    for msg in reversed(messages):
        # Stop scanning once we hit the user's latest message
        if msg.__class__.__name__ == "HumanMessage":
            break
        if getattr(msg, "name", None) == "generate_recipe":
            content = msg.content
            if isinstance(content, str):
                try:
                    data = json.loads(content)
                    return data.get("recipe_markdown")
                except json.JSONDecodeError:
                    return None
            if isinstance(content, dict):
                return content.get("recipe_markdown")
    return None


class AuthPayload(BaseModel):
    email: str = Field(min_length=3)
    password: str = Field(min_length=6)


def get_current_user(authorization: str | None = Header(default=None)) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing authentication token.")
    token = authorization.removeprefix("Bearer ").strip()
    user = get_user_by_token(token)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid or expired session.")
    return user


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/auth/signup")
def signup(payload: AuthPayload):
    try:
        user_id = create_user(payload.email, payload.password)
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=409, detail="Email is already registered.")
    token = create_session(user_id)
    return {"token": token, "email": payload.email.strip().lower()}


@app.post("/auth/login")
def login(payload: AuthPayload):
    user_id = authenticate_user(payload.email, payload.password)
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = create_session(user_id)
    return {"token": token, "email": payload.email.strip().lower()}


@app.get("/threads")
def get_threads(user: dict = Depends(get_current_user)):
    return {"threads": list_threads(user["id"])}


@app.get("/threads/{thread_id}")
def get_history(thread_id: str, user: dict = Depends(get_current_user)):
    return {"messages": get_thread_messages(thread_id, user["id"])}


@app.post("/chat")
async def chat(
    thread_id: str = Form(...),
    message: str = Form(""),
    image: UploadFile | None = File(None),
    user: dict = Depends(get_current_user),
):
    content: list[dict] = []
    if message.strip():
        content.append({"type": "text", "text": message.strip()})

    if image is not None:
        raw_bytes = await image.read()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="Uploaded image is empty.")
        encoded = resize_and_encode_bytes(raw_bytes)
        content.append({"type": "image", "base64": encoded, "mime_type": "image/jpeg"})

    if not content:
        raise HTTPException(status_code=400, detail="Provide a message or an image.")

    display_text = message.strip() or "What can I cook with what you see here?"
    ensure_thread(thread_id, user["id"], display_text)
    save_message(thread_id, "user", display_text)

    config = {"configurable": {"thread_id": thread_id}}
    reply = chef.invoke({"messages": [HumanMessage(content=content)]}, config)
    reply_text = _extract_text(reply["messages"][-1].content)

    # Count user turns in this conversation
    user_turns = sum(
        1 for m in reply["messages"] if m.__class__.__name__ == "HumanMessage"
    )
    recipe_md = _extract_recipe_markdown(reply["messages"])

    # Only attach the full recipe card once the user has replied at least once (Turn 2+)
    if user_turns >= 2 and recipe_md and "### Ingredients" not in reply_text:
        reply_text = f"{reply_text}\n\n{recipe_md}"

    save_message(thread_id, "assistant", reply_text)

    return {"reply": reply_text}