import base64
import io
from pathlib import Path
from PIL import Image
from langchain.messages import HumanMessage


def resize_and_encode_bytes(file_bytes: bytes, max_width: int = 1024) -> str:
    """Resize raw image bytes to a safe web size and return a base64 JPEG string."""
    img = Image.open(io.BytesIO(file_bytes)).convert("RGB")
    if img.width > max_width:
        ratio = max_width / img.width
        img = img.resize((max_width, int(img.height * ratio)))
    buffer = io.BytesIO()
    img.save(buffer, format="JPEG", quality=80)
    return base64.b64encode(buffer.getvalue()).decode("utf-8")


def encode_image_blocks(file_path: str, label: str) -> list[dict]:
    """Read a local image and return LangChain text + base64 image blocks."""
    path = Path(file_path).expanduser()
    if not path.is_file():
        return [{"type": "text", "text": f"Image file not found: {file_path}"}]

    encoded = resize_and_encode_bytes(path.read_bytes())
    return [
        {"type": "text", "text": label},
        {"type": "image", "base64": encoded, "mime_type": "image/jpeg"},
    ]


def build_photo_message(image_path: str, prompt: str) -> HumanMessage:
    """Build a multimodal HumanMessage from a local photo."""
    return HumanMessage(content=encode_image_blocks(image_path, prompt))