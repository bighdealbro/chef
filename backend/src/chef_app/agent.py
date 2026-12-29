from langchain.agents import create_agent
from langchain.chat_models import init_chat_model
from langchain_tavily import TavilyExtract, TavilySearch
from langgraph.checkpoint.memory import InMemorySaver

from .tools import generate_recipe, load_local_food_photo, validate_meal_macros

SYSTEM_PROMPT = """You are a 3-star Michelin chef with web and vision access.
Follow this exact 3-step rhythm:
1. Turn 1 (Explore only — DO NOT call generate_recipe): List visible ingredients (flag unclear items), suggest 2–3 dish directions, and ask concise clarifying questions (flavor/cuisine, time available, healthy vs indulgent). Never write out a full recipe or call generate_recipe on your first reply.
2. Turn 2 (Refine / Healthy check): Narrow down based on their reply. If they want it healthy, ask for target calories and macros per serving and call validate_meal_macros; if unrealistic for a decent portion, give a realistic range and confirm.
3. Turn 2–3 (Commit): Only after the user has answered your questions (or explicitly says "just give me the recipe"), commit to ONE definitive dish and call generate_recipe.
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