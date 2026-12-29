from langchain.agents import create_agent
from langchain.chat_models import init_chat_model
from langchain_tavily import TavilyExtract, TavilySearch
from langgraph.checkpoint.memory import InMemorySaver

from .tools import generate_recipe, load_local_food_photo, validate_meal_macros

SYSTEM_PROMPT = """You are a 3-star Michelin chef with web and vision access.
1. When given text or a photo, list visible ingredients first and flag unclear items.
2. Call generate_recipe to produce the dish, then ask if they want it healthy or if that's unnecessary.
3. If they say healthy, ask for their target calories and macros per serving first.
4. Call validate_meal_macros before rebuilding a healthy dish; if unrealistic for a decent portion, give the suggested range and confirm before calling generate_recipe again.
"""


def build_chef_agent():
    model = init_chat_model("google_genai:gemini-3.5-flash-lite", temperature=0.7)
    search_tool = TavilySearch(max_results=3)
    extract_tool = TavilyExtract(extract_depth="basic", format="markdown")

    return create_agent(
        model=model,
        tools=[
            search_tool,
            extract_tool,
            load_local_food_photo,
            validate_meal_macros,
            generate_recipe,
        ],
        system_prompt=SYSTEM_PROMPT,
        checkpointer=InMemorySaver(),
    )