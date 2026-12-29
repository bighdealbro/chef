import sys
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from langchain.messages import HumanMessage

# Make src/chef_app importable
sys.path.insert(0, str(Path(__file__).resolve().parent / "src"))
from chef_app import build_chef_agent, resize_and_encode_bytes

load_dotenv()

app = FastAPI(title="Michelin Chef API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, replace with your deployed React URL
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

chef = build_chef_agent()


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/chat")
async def chat(
    thread_id: str = Form(...),
    message: str = Form(""),
    image: UploadFile | None = File(None),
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

    config = {"configurable": {"thread_id": thread_id}}
    reply = chef.invoke({"messages": [HumanMessage(content=content)]}, config)
    return {"reply": reply["messages"][-1].content}